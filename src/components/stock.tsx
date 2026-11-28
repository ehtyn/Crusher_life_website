export function Stock({ quantity, unit }: { quantity: number; unit?: string | null }) {
  if (quantity <= 0) {
    return (
      <span className="tag inline-flex items-center gap-2 text-ice-dim">
        <span className="dot dot-off" aria-hidden="true" />
        Out of stock
      </span>
    );
  }
  return (
    <span className="tag inline-flex items-center gap-2 text-ice-dim">
      <span className="dot dot-ok" aria-hidden="true" />
      In stock: <span className="tabular-nums text-ice">{quantity}</span>
      {unit && unit !== "each" ? <span className="normal-case tracking-normal">{unit}</span> : null}
    </span>
  );
}
