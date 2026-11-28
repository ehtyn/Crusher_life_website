import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { q, withUser } from "@/lib/db";
import { Flash, H1, H2, Scroll } from "@/lib/admin/ui";
import { first } from "@/lib/admin/util";
import { createGroup } from "./actions";

export const metadata = { title: "Discounts" };

export default async function DiscountsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin("/admin/discounts");
  const sp = await searchParams;
  const rows = await withUser(admin.id, (db) =>
    q<{ id: string; name: string; active: boolean; rules: string; members: string }>(
      db,
      `select g.id, g.name, g.active,
              (select count(*) from public.discount_rules r where r.group_id = g.id) as rules,
              (select count(*) from public.discount_group_members m where m.group_id = g.id) as members
       from public.discount_groups g order by g.name`,
    ),
  );
  return (
    <>
      <H1>Discounts</H1>
      <Flash error={first(sp.error)} ok={first(sp.ok)} />
      <Scroll>
        <table className="table">
          <thead><tr><th>Group</th><th>Active</th><th>Rules</th><th>Members</th></tr></thead>
          <tbody>
            {rows.map((g) => (
              <tr key={g.id}>
                <td><Link className="text-cobalt-bright" href={`/admin/discounts/${g.id}`}>{g.name}</Link></td>
                <td className={g.active ? "text-ok" : "text-ice-faint"}>{g.active ? "yes" : "no"}</td>
                <td>{g.rules}</td>
                <td>{g.members}</td>
              </tr>
            ))}
            {rows.length === 0 ? <tr><td colSpan={4} className="text-ice-dim">None.</td></tr> : null}
          </tbody>
        </table>
      </Scroll>
      <H2>New group</H2>
      <form action={createGroup} className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-72"><label className="label" htmlFor="name">Name</label><input id="name" name="name" className="input" required maxLength={120} /></div>
        <button className="btn btn-primary">Create</button>
      </form>
    </>
  );
}
