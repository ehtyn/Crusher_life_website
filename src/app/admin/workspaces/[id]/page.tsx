import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { q, q1, withUser } from "@/lib/db";
import { REGIONS } from "@/lib/catalog";
import { Flash, H1, H2, Scroll } from "@/lib/admin/ui";
import { first } from "@/lib/admin/util";
import { addWorkspaceMember, removeWorkspaceMember, updateWorkspace } from "../actions";

const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

export default async function WorkspaceDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const admin = await requireAdmin(`/admin/workspaces/${id}`);
  if (!isUuid(id)) notFound();
  const sp = await searchParams;
  const data = await withUser(admin.id, async (db) => {
    const w = await q1<{ id: string; name: string; tax_exempt: boolean; default_region: string | null }>(
      db,
      "select id, name, tax_exempt, default_region from public.workspaces where id = $1",
      [id],
    );
    if (!w) return null;
    const members = await q<{ id: string; email: string | null; role: string; pending: boolean }>(
      db,
      `select m.id, coalesce(p.email, m.invited_email) as email, m.role, (m.accepted_at is null) as pending
       from public.workspace_members m left join public.profiles p on p.id = m.user_id
       where m.workspace_id = $1 order by m.role desc, m.created_at`,
      [id],
    );
    return { w, members };
  });
  if (!data) notFound();
  const { w, members } = data;
  return (
    <>
      <H1 right={<Link href="/admin/workspaces" className="text-sm text-ice-dim">All workspaces</Link>}>{w.name}</H1>
      <Flash error={first(sp.error)} ok={first(sp.ok)} />
      <form action={updateWorkspace} className="card grid gap-3 p-4 sm:grid-cols-2">
        <input type="hidden" name="id" value={w.id} />
        <div><label className="label" htmlFor="name">Name</label><input id="name" name="name" className="input" defaultValue={w.name} required maxLength={120} /></div>
        <div>
          <label className="label" htmlFor="default_region">Default region</label>
          <select id="default_region" name="default_region" className="select" defaultValue={w.default_region ?? ""}>
            <option value="">None</option>
            {REGIONS.map((r) => <option key={r.code} value={r.code}>{r.label} ({r.code})</option>)}
          </select>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="tax_exempt" defaultChecked={w.tax_exempt} /> Tax exempt</label>
        <div><button className="btn btn-primary">Save</button></div>
      </form>
      <H2>Members</H2>
      <Scroll>
        <table className="table">
          <thead><tr><th>Email</th><th>Role</th><th></th></tr></thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id}>
                <td>{m.email}{m.pending ? <span className="ml-2 text-warn">pending</span> : null}</td>
                <td>{m.role}</td>
                <td>
                  {m.role === "member" ? (
                    <form action={removeWorkspaceMember}>
                      <input type="hidden" name="id" value={w.id} />
                      <input type="hidden" name="member_id" value={m.id} />
                      <button className="btn btn-sm btn-danger">Remove</button>
                    </form>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Scroll>
      <form action={addWorkspaceMember} className="mt-3 flex flex-wrap items-end gap-3">
        <input type="hidden" name="id" value={w.id} />
        <div className="w-full sm:w-72"><label className="label" htmlFor="email">Add existing user</label><input id="email" name="email" type="email" className="input" required placeholder="email" /></div>
        <button className="btn">Add</button>
      </form>
    </>
  );
}
