import { describe, expect, it } from "vitest";
import { parseAliasCsv, parseCsv } from "@/lib/admin/csv";

describe("parseCsv", () => {
  it("handles quotes, embedded commas, doubled quotes and blank lines", () => {
    const rows = parseCsv('a,"b,c",d\n\n"he said ""hi""",x,\n');
    expect(rows.map((r) => r.cells)).toEqual([
      ["a", "b,c", "d"],
      ['he said "hi"', "x", ""],
    ]);
    expect(rows[1].line).toBe(3);
  });
  it("handles CRLF", () => {
    const rows = parseCsv("a,b\r\nc,d\r\n");
    expect(rows.map((r) => r.cells)).toEqual([["a", "b"], ["c", "d"]]);
  });
  it("keeps newlines inside quotes", () => {
    const rows = parseCsv('a,"x\ny"\nb,c');
    expect(rows[0].cells).toEqual(["a", "x\ny"]);
    expect(rows[1].line).toBe(3);
  });
});

describe("parseAliasCsv", () => {
  it("works with a header", () => {
    const r = parseAliasCsv("sku,alias_sku,alias_name\nCL-1,GRQ-1,Plant mantle\nCL-2,GRQ-2,\n");
    expect(r.errors).toEqual([]);
    expect(r.rows).toEqual([
      { line: 2, sku: "CL-1", aliasSku: "GRQ-1", aliasName: "Plant mantle" },
      { line: 3, sku: "CL-2", aliasSku: "GRQ-2", aliasName: null },
    ]);
  });
  it("works without a header and with quoted names containing commas", () => {
    const r = parseAliasCsv('CL-1,GRQ-1,"Liner, left"\r\nCL-2,GRQ-2\r\n');
    expect(r.rows[0].aliasName).toBe("Liner, left");
    expect(r.rows[1]).toMatchObject({ sku: "CL-2", aliasSku: "GRQ-2", aliasName: null });
  });
  it("reports missing alias_sku and sku with line numbers, skipping blank lines", () => {
    const r = parseAliasCsv("sku,alias_sku\n\nCL-1,\n,X\nCL-3,Y\n");
    expect(r.errors).toEqual([
      { line: 3, reason: "alias_sku is required" },
      { line: 4, reason: "sku is required" },
    ]);
    expect(r.rows).toHaveLength(1);
  });
  it("only treats the first row as a header", () => {
    const r = parseAliasCsv("CL-1,A\nsku,B\n");
    expect(r.rows).toHaveLength(2);
  });
});
