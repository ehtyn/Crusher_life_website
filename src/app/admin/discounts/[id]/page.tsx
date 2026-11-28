import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { q, q1, withUser } from "@/lib/db";
import { describeRule } from "@/lib/admin/format";
import { Flash, H1, H2, Scroll } from "@/lib/admin/ui";
import { first } from "@/lib/admin/util";
import { addGroupMember, addRule, deleteGroup, deleteRule, removeGroupMember, renameGroup, toggleGroup } from "../actions";

const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

export default async function DiscountDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const admin = await requireAdmin(`/admin/discounts/${id}`);
  if (!isUuid(id)) notFound();
  const sp = await searchParams;
  const data = await withUser(admin.id, async (db) => {
    const g = await q1<{ id: string; name: string; active: boolean }>(db, "select id, name, active from public.discount_groups where id = $1", [id]);
    if (!g) return null;
    return {
      g,
      rules: await q<{ id: string; target_category: string | null; type: string; value: number }>(
        db,
        "select id, target_category, type, value from public.discount_rules where group_id = $1 order by created_at",
        [id],
      ),
      members: await q<{ id: string; label: string; kind: string }>(
        db,
        `select m.id, coalesce(w.name, p.email) as label, case when m.workspace_id is not null then 'workspace' else 'user' end as kind
         from public.discount_group_members m
         left join public.workspaces w on w.id = m.workspace_id
         left join public.profiles p on p.id = m.user_id
         where m.group_id = $1 order by 2`,
        [id],
      ),
      categories: await q<{ category: string }>(db, "select distinct category from public.products where category is not null order by 1"),
      workspaces: await q<{ id: string; name: string }>(db, "select id, name from public.workspaces order by name"),
    };
  });
  if (!data) notFound();
  const { g, rules, members, categories, workspaces } = data;
  return (
    <>
      <H1 right={<Link href="/admin/discounts" className="text-sm text-ice-dim">All groups</Link>}>{g.name}</H1>
      <Flash error={first(sp.error)} ok={first(sp.ok)} />
      <div className="card flex flex-wrap items-end gap-3 p-4">
        <form action={renameGroup} className="flex flex-1 flex-wrap items-end gap-3">
          <input type="hidden" name="id" value={g.id} />
          <div className="w-full sm:w-72"><label className="label" htmlFor="name">Name</label><input id="name" name="name" className="input" defaultValue={g.name} required maxLength={120} /></div>
          <button className="btn">Rename</button>
        </form>
        <form action={toggleGroup}>
          <input type="hidden" name="id" value={g.id} />
          <input type="hidden" name="active" value={g.active ? "false" : "true"} />
          <button className="btn">{g.active ? "Deactivate" : "Activate"}</button>
        </form>
        <form action={deleteGroup}>
          <input type="hidden" name="id" value={g.id} />
          <button className="btn btn-danger">Delete group</button>
        </form>
      </div>

      <H2>Rules</H2>
      <Scroll>
        <table className="table">
          <thead><tr><th>Rule</th><th></th></tr></thead>
          <tbody>
            {rules.map((r) => (
              <tr key={r.id}>
                <td>{describeRule(r)}</td>
                <td className="text-right">
                  <form action={deleteRule}>
                    <input type="hidden" name="id" value={g.id} />
                    <input type="hidden" name="rule_id" value={r.id} />
                    <button className="btn btn-sm btn-danger">Delete</button>
                  </form>
                </td>
              </tr>
            ))}
            {rules.length === 0 ? <tr><td colSpan={2} className="text-ice-dim">None.</td></tr> : null}
          </tbody>
        </table>
      </Scroll>
      <form action={addRule} className="mt-3 grid gap-3 sm:grid-cols-[1.5fr_1fr_1fr_auto] sm:items-end">
        <input type="hidden" name="id" value={g.id} />
        <div>
          <label className="label" htmlFor="target">Target</label>
          <select id="target" name="target" className="select">
            <option value="">All items</option>
            {categories.map((c) => <option key={c.category} value={c.category}>{c.category}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="type">Type</label>
          <select id="type" name="type" className="select">
            <option value="percent">Percent off</option>
            <option value="amount_per_unit">$ off per unit</option>
          </select>
        </div>
        <div><label className="label" htmlFor="value">Value</label><input id="value" name="value" className="input" inputMode="decimal" required placeholder="10 or 15.00" /></div>
        <button className="btn btn-primary">Add rule</button>
      </form>

      <H2>Members</H2>
      <Scroll>
        <table className="table">
          <thead><tr><th>Member</th><th>Type</th><th></th></tr></thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id}>
                <td>{m.label}</td>
                <td>{m.kind}</td>
                <td className="text-right">
                  <form action={removeGroupMember}>
                    <input type="hidden" name="id" value={g.id} />
                    <input type="hidden" name="member_id" value={m.id} />
                    <button className="btn btn-sm btn-danger">Remove</button>
                  </form>
                </td>
              </tr>
            ))}
            {members.length === 0 ? <tr><td colSpan={3} className="text-ice-dim">None.</td></tr> : null}
          </tbody>
        </table>
      </Scroll>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <form action={addGroupMember} className="flex items-end gap-3">
          <input type="hidden" name="id" value={g.id} />
          <input type="hidden" name="kind" value="workspace" />
          <div className="flex-1">
            <label className="label" htmlFor="workspace_id">Workspace</label>
            <select id="workspace_id" name="workspace_id" className="select" required>
              <option value="">Choose</option>
              {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </div>
          <button className="btn">Add</button>
        </form>
        <form action={addGroupMember} className="flex items-end gap-3">
          <input type="hidden" name="id" value={g.id} />
          <input type="hidden" name="kind" value="user" />
          <div className="flex-1"><label className="label" htmlFor="email">User email</label><input id="email" name="email" type="email" className="input" required /></div>
          <button className="btn">Add</button>
        </form>
      </div>
    </>
  );
}
