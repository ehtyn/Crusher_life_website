import { formatCents } from "@/lib/money";

/** List price, or list struck through + the viewer's price when discounted. */
export function Price({ listCents, yourCents, size = "md" }: { listCents: number; yourCents: number | null; size?: "md" | "lg" }) {
  const big = size === "lg" ? "text-3xl md:text-4xl" : "text-lg";
  if (yourCents === null) {
    return (
      <span className={`mono font-semibold tabular-nums text-ice ${big}`} data-testid="price-list">
        {formatCents(listCents)}
      </span>
    );
  }
  return (
    <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span className={`mono font-semibold tabular-nums text-ice ${big}`} data-testid="price-yours">
        {formatCents(yourCents)}
      </span>
      <s className="mono text-sm tabular-nums text-ice-faint" data-testid="price-list">
        {formatCents(listCents)}
      </s>
      <span className="tag text-cobalt-bright">Your price</span>
    </span>
  );
}
