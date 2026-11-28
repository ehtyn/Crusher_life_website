import { formatBps, formatCents } from "@/lib/money";

export interface TotalsInput {
  listSubtotalCents: number;
  discountCents: number;
  freightCents: number;
  freightQuoteRequired: boolean;
  taxRateBps: number;
  taxCents: number;
  totalCents: number;
}

function Row({ label, children, big, testId }: { label: string; children: React.ReactNode; big?: boolean; testId?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-2 ${big ? "border-t border-line-strong pt-4" : ""}`}>
      <dt className={big ? "tag text-ice" : "tag"}>{label}</dt>
      <dd className={`mono tabular-nums text-right ${big ? "text-xl font-semibold text-ice" : "text-ice"}`} data-testid={testId}>
        {children}
      </dd>
    </div>
  );
}

export function Totals({ t, taxExempt = false, testIds = true }: { t: TotalsInput; taxExempt?: boolean; testIds?: boolean }) {
  const id = (name: string) => (testIds ? name : undefined);
  let freight: string;
  if (t.freightQuoteRequired && t.freightCents === 0) freight = "Quoted after order";
  else if (t.freightQuoteRequired) freight = `${formatCents(t.freightCents)} + quote`;
  else freight = formatCents(t.freightCents);
  return (
    <dl>
      <Row label="Subtotal" testId={id("cart-subtotal")}>{formatCents(t.listSubtotalCents)}</Row>
      {t.discountCents > 0 && (
        <Row label="Discount" testId={id("cart-discount")}>{`−${formatCents(t.discountCents)}`}</Row>
      )}
      <Row label="Freight" testId={id("cart-freight")}>{freight}</Row>
      {t.freightQuoteRequired && <p className="tag pb-2 text-ice-faint">Freight for some items is quoted after the order</p>}
      <Row label={taxExempt ? "Tax (exempt)" : `Tax (${formatBps(t.taxRateBps)})`} testId={id("cart-tax")}>
        {taxExempt && t.taxCents === 0 ? "Exempt" : formatCents(t.taxCents)}
      </Row>
      <Row label="Total" big testId={id("cart-total")}>{formatCents(t.totalCents)}</Row>
    </dl>
  );
}
