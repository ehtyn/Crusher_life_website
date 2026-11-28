import type { Metadata } from "next";
import Link from "next/link";
import { PageHead } from "@/components/page-head";
import { PartCard } from "@/components/product-card";
import { relativeTime } from "@/components/relative-time";
import { getCurrentUser } from "@/lib/auth";
import { categoryLabel } from "@/lib/catalog";
import { Pager } from "@/components/pager";
import { parsePage, partsHref } from "@/lib/pagination";
import { latestSync, listCategories, listPartsPage } from "@/lib/storefront/queries";

export const metadata: Metadata = { title: "Parts" };

type Search = Promise<{ q?: string | string[]; category?: string | string[]; page?: string | string[] }>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.slice(0, 120) ?? "";

export default async function PartsPage({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const q = one(sp.q).trim();
  const category = one(sp.category).trim();
  const user = await getCurrentUser();
  const [result, categories, synced] = await Promise.all([
    listPartsPage({ q, category: category || null }, parsePage(one(sp.page)), user),
    listCategories(user),
    latestSync(user),
  ]);
  const { items: parts, total, page, pageCount } = result;
  // Changing the category resets to page 1 (no page param).
  const hrefFor = (c: string | null) => partsHref({ q, category: c });

  return (
    <main className="shell py-10 md:py-16">
      <PageHead index="02" tag="Parts" title="On the shelf." />

      <div className="grid gap-8 lg:grid-cols-[15rem_1fr] lg:gap-12">
        <aside className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-24 lg:self-start">
          <form role="search" action="/parts" method="get" className="flex flex-col gap-2">
            <label htmlFor="parts-q" className="label">
              Search
            </label>
            <div className="flex gap-2">
              <input
                id="parts-q"
                name="q"
                type="search"
                defaultValue={q}
                placeholder="SKU, your part no., name"
                data-testid="search-input"
                className="input"
                autoComplete="off"
              />
              {category && <input type="hidden" name="category" value={category} />}
              <button type="submit" className="btn shrink-0 px-3" aria-label="Search">
                <span className="mono" aria-hidden="true">↵</span>
              </button>
            </div>
          </form>

          <nav aria-label="Categories">
            <p className="label">Category</p>
            <ul className="-mx-1 flex gap-1 overflow-x-auto pb-1 lg:mx-0 lg:flex-col lg:overflow-visible">
              {[null, ...categories].map((c) => {
                const active = (c ?? "") === category;
                return (
                  <li key={c ?? "all"} className="shrink-0">
                    <Link
                      href={hrefFor(c)}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center justify-between gap-3 border px-3 py-2 text-sm transition-colors ${
                        active
                          ? "border-cobalt bg-cobalt/10 text-ice"
                          : "border-transparent text-ice-dim hover:border-line hover:text-ice"
                      }`}
                    >
                      {c ? categoryLabel(c) : "All parts"}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          {synced && (
            <p className="tag" data-testid="stock-updated">
              Stock updated {relativeTime(synced)}
            </p>
          )}
        </aside>

        <section aria-label="Results" className="min-w-0">
          <div className="mb-4 flex items-center justify-between">
            <p className="tag">
              <span className="tabular-nums text-ice">{total}</span> {total === 1 ? "part" : "parts"}
              {q && (
                <>
                  {" "}
                  for <span className="text-ice normal-case tracking-normal">&ldquo;{q}&rdquo;</span>
                </>
              )}
            </p>
            {(q || category) && (
              <Link href="/parts" className="tag hover:text-ice">
                Clear
              </Link>
            )}
          </div>
          {parts.length === 0 ? (
            <div className="grid-bg border border-line px-6 py-16 text-center">
              <p className="text-ice-dim">No parts match.</p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {parts.map((p, i) => (
                <PartCard key={p.sku} product={p} priority={i < 3} />
              ))}
            </div>
          )}
          {total > 0 && (
            <Pager
              page={page}
              pageCount={pageCount}
              total={total}
              prevHref={page > 1 ? partsHref({ q, category, page: page - 1 }) : null}
              nextHref={page < pageCount ? partsHref({ q, category, page: page + 1 }) : null}
            />
          )}
        </section>
      </div>
    </main>
  );
}
