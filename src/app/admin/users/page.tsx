import { requireAdmin } from "@/lib/auth";
import { q, withUser } from "@/lib/db";
import { Flash, H1, Scroll } from "@/lib/admin/ui";
import { first } from "@/lib/admin/util";
import { setAdmin } from "./actions";

export const metadata = { title: "Users" };

export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin("/admin/users");
  const sp = await searchParams;
  const rows = await withUser(admin.id, (db) =>
    q<{ id: string; email: string; full_name: string | null; is_admin: boolean; workspace: string | null }>(
      db,
      `select p.id, p.email, p.full_name, p.is_admin,
              (select w.name from public.workspace_members m join public.workspaces w on w.id = m.workspace_id where m.user_id = p.id limit 1) as workspace
       from public.profiles p order by lower(p.email) limit 500`,
    ),
  );
  return (
    <>
      <H1>Users</H1>
      <Flash error={first(sp.error)} ok={first(sp.ok)} />
      <Scroll>
        <table className="table">
          <thead><tr><th>Email</th><th>Name</th><th>Workspace</th><th>Admin</th></tr></thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id}>
                <td>{u.email}</td>
                <td>{u.full_name ?? ""}</td>
                <td>{u.workspace ?? ""}</td>
                <td>
                  <form action={setAdmin} className="flex items-center gap-3">
                    <input type="hidden" name="id" value={u.id} />
                    <input type="hidden" name="value" value={u.is_admin ? "false" : "true"} />
                    <span className={u.is_admin ? "text-ok" : "text-ice-faint"}>{u.is_admin ? "yes" : "no"}</span>
                    {u.id === admin.id && u.is_admin ? null : <button className="btn btn-sm">{u.is_admin ? "Remove" : "Make admin"}</button>}
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Scroll>
    </>
  );
}
