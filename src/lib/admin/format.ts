import { formatBps, formatCents } from "../money";

/** "Part: Liners - 10%" / "All items - $15.00 per unit" */
export function describeRule(r: { target_category: string | null; type: string; value: number }): string {
  const target = r.target_category ?? "All items";
  return r.type === "percent" ? `${target} - ${formatBps(r.value)}` : `${target} - ${formatCents(r.value)} per unit`;
}
