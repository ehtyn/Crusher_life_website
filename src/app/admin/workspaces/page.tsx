import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { q, withUser } from "@/lib/db";
import { Flash, H1, H2, Scroll } from "@/lib/admin/ui";
import { first } from "@/lib/admin/util";
import { createWorkspace } from "./actions";

export const metadata = { title: "Workspaces" };

export default async function WorkspacesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin("/admin/workspaces");
  const sp = await searchParams;
  const rows = await withUser(admin.id, (db) =>
    q<{ id: string; name: string; owner_email: string | null; members: string; tax_exempt: boolean; default_region: string | null }>(
      db,
      `select w.id, w.name, o.email as owner_email, w.tax_exempt, w.default_region,
              (select count(*) from public.workspace_members m where m.workspace_id = w.id and m.accepted_at is not null) as members
       from public.workspaces w left join public.profiles o on o.id = w.owner_id
       order by w.name`,
    ),
  );
  return (
    <>
      <H1>Workspaces</H1>
      <Flash error={first(sp.error)} ok={first(sp.ok)} />
      <Scroll>
        <table className="table">
          <thead><tr><th>Name</th><th>Owner</th><th>Members</th><th>Tax exempt</th><th>Region</th></tr></thead>
          <tbody>
            {rows.map((w) => (
              <tr key={w.id}>
                <td><Link className="text-cobalt-bright" href={`/admin/workspaces/${w.id}`}>{w.name}</Link></td>
                <td>{w.owner_email ?? ""}</td>
                <td>{w.members}</td>
                <td>{w.tax_exempt ? "yes" : ""}</td>
                <td className="mono">{w.default_region ?? ""}</td>
              </tr>
            ))}
            {rows.length === 0 ? <tr><td colSpan={5} className="text-ice-dim">None.</td></tr> : null}
          </tbody>
        </table>
      </Scroll>
      <H2>Create workspace</H2>
      <form action={createWorkspace} className="card grid gap-3 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div><label className="label" htmlFor="name">Name</label><input id="name" name="name" className="input" required maxLength={120} /></div>
        <div><label className="label" htmlFor="owner_email">Owner email</label><input id="owner_email" name="owner_email" type="email" className="input" required /></div>
        <button className="btn btn-primary">Create</button>
      </form>
    </>
  );
}
