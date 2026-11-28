import Link from "next/link";

const base =
  "inline-flex min-h-11 min-w-[7.5rem] items-center justify-center gap-2 border px-4 font-mono text-xs uppercase tracking-[0.14em] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-bright";
const enabled = `${base} border-line-strong bg-carbon-2 text-ice hover:border-ice-faint hover:bg-carbon-3`;
const disabled = `${base} cursor-not-allowed border-line text-ice-faint opacity-50`;

export function Pager({
  page,
  pageCount,
  total,
  prevHref,
  nextHref,
}: {
  page: number;
  pageCount: number;
  total: number;
  prevHref: string | null;
  nextHref: string | null;
}) {
  return (
    <nav aria-label="Pagination" data-testid="pager" className="mt-8 flex flex-col items-center gap-4 border-t border-line pt-6 sm:flex-row sm:justify-between">
      <p className="tag" data-testid="pager-status">
        Page <span className="tabular-nums text-ice">{page}</span> of <span className="tabular-nums text-ice">{pageCount}</span>
        <span className="mx-2 text-line-strong" aria-hidden="true">/</span>
        <span className="tabular-nums text-ice">{total}</span> {total === 1 ? "part" : "parts"}
      </p>
      <div className="flex w-full gap-3 sm:w-auto">
        {prevHref ? (
          <Link href={prevHref} rel="prev" data-testid="pager-prev" className={`${enabled} flex-1 sm:flex-none`}>
            <span aria-hidden="true">←</span> Previous
          </Link>
        ) : (
          <span aria-disabled="true" data-testid="pager-prev" className={`${disabled} flex-1 sm:flex-none`}>
            <span aria-hidden="true">←</span> Previous
          </span>
        )}
        {nextHref ? (
          <Link href={nextHref} rel="next" data-testid="pager-next" className={`${enabled} flex-1 sm:flex-none`}>
            Next <span aria-hidden="true">→</span>
          </Link>
        ) : (
          <span aria-disabled="true" data-testid="pager-next" className={`${disabled} flex-1 sm:flex-none`}>
            Next <span aria-hidden="true">→</span>
          </span>
        )}
      </div>
    </nav>
  );
}
