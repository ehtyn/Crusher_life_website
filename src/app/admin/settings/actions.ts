"use server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { isRegionCode } from "@/lib/catalog";
import { dollarsInputToCents, percentInputToBps } from "@/lib/money";
import { finish, parseOr, str, UserError, uuid } from "@/lib/admin/util";

const PAGE = "/admin/settings";

export async function saveTaxRate(fd: FormData) {
  const admin = await requireAdmin();
  const region = str(fd, "region"); // "" = default
  const label = str(fd, "label").slice(0, 80) || null;
  await finish(PAGE, async () => {
    if (region && !isRegionCode(region)) throw new UserError("Bad region.");
    const bps = percentInputToBps(str(fd, "rate"));
    if (bps === null) throw new UserError("Rate must be 0-100.");
    await withUser(admin.id, (db) =>
      db.query(
        `insert into public.tax_rates (region, label, rate_bps) values ($1, $2, $3)
         on conflict (region) do update set rate_bps = excluded.rate_bps, label = coalesce(excluded.label, public.tax_rates.label)`,
        [region || null, label ?? (region ? null : "Default"), bps],
      ),
    );
    return "Tax rate saved.";
  });
}

export async function deleteTaxRate(fd: FormData) {
  const admin = await requireAdmin();
  const id = parseOr(uuid, str(fd, "id"), "Bad rate.", PAGE);
  await finish(PAGE, async () => {
    await withUser(admin.id, (db) => db.query("delete from public.tax_rates where id = $1", [id]));
    return "Deleted.";
  });
}

export async function saveFreightRule(fd: FormData) {
  const admin = await requireAdmin();
  const type = parseOr(z.enum(["per_order", "per_unit", "quoted"]), str(fd, "type"), "Bad type.", PAGE);
  const category = str(fd, "category"); // "" = all items
  await finish(PAGE, async () => {
    const cents = type === "quoted" ? 0 : dollarsInputToCents(str(fd, "amount"));
    if (cents === null) throw new UserError("Enter a dollar amount.");
    await withUser(admin.id, async (db) => {
      if (category) {
        const ok = await db.query("select 1 from public.products where category = $1 limit 1", [category]);
        if (!ok.rowCount) throw new UserError("Unknown category.");
      }
      await db.query(
        `insert into public.freight_rules (category, type, amount_cents) values ($1, $2, $3)
         on conflict (category) do update set type = excluded.type, amount_cents = excluded.amount_cents`,
        [category || null, type, cents],
      );
    });
    return "Freight rule saved.";
  });
}

export async function deleteFreightRule(fd: FormData) {
  const admin = await requireAdmin();
  const id = parseOr(uuid, str(fd, "id"), "Bad rule.", PAGE);
  await finish(PAGE, async () => {
    await withUser(admin.id, (db) => db.query("delete from public.freight_rules where id = $1", [id]));
    return "Deleted.";
  });
}

export async function saveFreeThreshold(fd: FormData) {
  const admin = await requireAdmin();
  await finish(PAGE, async () => {
    const raw = str(fd, "threshold");
    const cents = raw === "" ? null : dollarsInputToCents(raw);
    if (raw !== "" && cents === null) throw new UserError("Enter a dollar amount or leave blank.");
    await withUser(admin.id, (db) =>
      db.query(
        `insert into public.settings (key, value, updated_at) values ('free_freight_threshold_cents', $1::jsonb, now())
         on conflict (key) do update set value = excluded.value, updated_at = now()`,
        [JSON.stringify(cents)],
      ),
    );
    return "Saved.";
  });
}
