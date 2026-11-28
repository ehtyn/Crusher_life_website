import { requireAdmin } from "@/lib/auth";
import { q, withUser } from "@/lib/db";
import { Flash, H1, H2, Scroll } from "@/lib/admin/ui";
import { first } from "@/lib/admin/util";
import { addAlias, deleteAlias } from "./actions";
import { ImportForm } from "./import-form";

export const metadata = { title: "Aliases" };
const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

export default async function AliasesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin("/admin/aliases");
  const sp = await searchParams;
  const wsParam = first(sp.ws) ?? "";
  const data = await withUser(admin.id, async (db) => {
    const workspaces = await q<{ id: string; name: string }>(db, "select id, name from public.workspaces order by name");
    const ws = isUuid(wsParam) ? workspaces.find((w) => w.id === wsParam) : undefined;
    const aliases = ws
      ? await q<{ id: string; sku: string; name: string | null; alias_sku: string; alias_name: string | null }>(
          db,
          `select a.id, a.sku, p.name, a.alias_sku, a.alias_name from public.sku_aliases a
           left join public.products p on p.sku = a.sku where a.workspace_id = $1 order by a.sku`,
          [ws.id],
        )
      : [];
    return { workspaces, ws, aliases };
  });
  const { workspaces, ws, aliases } = data;
  return (
    <>
      <H1>Aliases</H1>
      <Flash error={first(sp.error)} ok={first(sp.ok)} />
      <form method="get" className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-72">
          <label className="label" htmlFor="ws">Workspace</label>
          <select id="ws" name="ws" className="select" defaultValue={ws?.id ?? ""}>
            <option value="">Choose</option>
            {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </div>
        <button className="btn">Open</button>
      </form>
      {ws ? (
        <>
          <Scroll>
            <table className="table">
              <thead><tr><th>SKU</th><th>Product</th><th>Alias SKU</th><th>Alias name</th><th></th></tr></thead>
              <tbody>
                {aliases.map((a) => (
                  <tr key={a.id}>
                    <td className="mono">{a.sku}</td>
                    <td>{a.name ?? ""}</td>
                    <td className="mono">{a.alias_sku}</td>
                    <td>{a.alias_name ?? ""}</td>
                    <td className="text-right">
                      <form action={deleteAlias}>
                        <input type="hidden" name="ws" value={ws.id} />
                        <input type="hidden" name="id" value={a.id} />
                        <button className="btn btn-sm btn-danger">Delete</button>
                      </form>
                    </td>
                  </tr>
                ))}
                {aliases.length === 0 ? <tr><td colSpan={5} className="text-ice-dim">None.</td></tr> : null}
              </tbody>
            </table>
          </Scroll>
          <H2>Add alias</H2>
          <form action={addAlias} className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
            <input type="hidden" name="ws" value={ws.id} />
            <div><label className="label" htmlFor="sku">SKU</label><input id="sku" name="sku" className="input mono" required maxLength={120} /></div>
            <div><label className="label" htmlFor="alias_sku">Alias SKU</label><input id="alias_sku" name="alias_sku" className="input mono" required maxLength={120} /></div>
            <div><label className="label" htmlFor="alias_name">Alias name</label><input id="alias_name" name="alias_name" className="input" maxLength={200} /></div>
            <button className="btn btn-primary">Save</button>
          </form>
          <H2>Import CSV</H2>
          <ImportForm ws={ws.id} />
        </>
      ) : null}
    </>
  );
}
