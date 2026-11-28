// Minimal CSV parsing for admin imports. Pure. Handles quoted fields, embedded commas,
// doubled quotes, embedded newlines inside quotes, CRLF and blank lines.

export interface CsvRow {
  line: number; // 1-based line where the row starts
  cells: string[];
}

export function parseCsv(text: string): CsvRow[] {
  const rows: CsvRow[] = [];
  const src = text.replace(/^﻿/, "");
  let cells: string[] = [];
  let cell = "";
  let inQuotes = false;
  let line = 1;
  let rowLine = 1;
  let touched = false; // anything seen on this row (including an empty quoted field)

  const endCell = () => {
    cells.push(cell);
    cell = "";
  };
  const endRow = () => {
    endCell();
    if (touched && !(cells.length === 1 && cells[0].trim() === "")) rows.push({ line: rowLine, cells });
    cells = [];
    touched = false;
  };

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === "\n") line++;
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      if (!touched) rowLine = line;
      inQuotes = true;
      touched = true;
    } else if (ch === ",") {
      if (!touched) rowLine = line;
      touched = true;
      endCell();
    } else if (ch === "\r") {
      // swallowed; the following \n (or end of text) ends the row
      if (src[i + 1] !== "\n") {
        endRow();
        line++;
      }
    } else if (ch === "\n") {
      endRow();
      line++;
    } else {
      if (!touched) rowLine = line;
      touched = true;
      cell += ch;
    }
  }
  if (touched || cell !== "") endRow();
  return rows;
}

export interface AliasCsvRow {
  line: number;
  sku: string;
  aliasSku: string;
  aliasName: string | null;
}
export interface AliasCsvResult {
  rows: AliasCsvRow[];
  errors: { line: number; reason: string }[];
}

/** sku,alias_sku,alias_name with an optional header row. */
export function parseAliasCsv(text: string): AliasCsvResult {
  const parsed = parseCsv(text);
  const rows: AliasCsvRow[] = [];
  const errors: { line: number; reason: string }[] = [];
  parsed.forEach((r, idx) => {
    const [sku = "", aliasSku = "", aliasName = ""] = r.cells.map((c) => c.trim());
    if (idx === 0 && sku.toLowerCase() === "sku" && (aliasSku.toLowerCase() === "alias_sku" || aliasSku === "")) return;
    if (!sku) return void errors.push({ line: r.line, reason: "sku is required" });
    if (!aliasSku) return void errors.push({ line: r.line, reason: "alias_sku is required" });
    if (r.cells.length > 3) return void errors.push({ line: r.line, reason: "too many columns" });
    rows.push({ line: r.line, sku, aliasSku, aliasName: aliasName || null });
  });
  return { rows, errors };
}
