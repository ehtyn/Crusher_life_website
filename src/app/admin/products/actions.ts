"use server";
import { requireAdmin } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { slugForSku } from "@/lib/catalog";
import { getStorage } from "@/lib/storage";
import { ImageRejected } from "@/lib/images/derive";
import { storePhoto } from "@/lib/images/store";
import { finish, str, UserError } from "@/lib/admin/util";

// Server actions cap bodies at 4.5 MB (next.config.ts, Vercel). The file is re-encoded to small WebPs.
const MAX_BYTES = 4 * 1024 * 1024;

const pagePath = (sku: string) => `/admin/products/${encodeURIComponent(sku)}`;

export async function uploadPhoto(fd: FormData) {
  const admin = await requireAdmin();
  const sku = str(fd, "sku").slice(0, 120);
  await finish(pagePath(sku), async () => {
    const file = fd.get("photo");
    if (!(file instanceof File) || file.size === 0) throw new UserError("Choose an image.");
    if (file.size > MAX_BYTES) throw new UserError("Max 4 MB.");
    const exists = await withUser(admin.id, async (db) => (await db.query("select 1 from public.products where sku = $1", [sku])).rowCount);
    if (!exists) throw new UserError("Unknown product.");
    let stored;
    try {
      // The original is not kept: only a ~480 px thumbnail and a ~1280 px detail image are stored.
      stored = await storePhoto(getStorage(), `${slugForSku(sku) || "product"}/photo`, new Uint8Array(await file.arrayBuffer()));
    } catch (e) {
      if (e instanceof ImageRejected) throw new UserError("That file is not a usable image (JPEG, PNG, WebP, GIF or AVIF).");
      throw e;
    }
    await withUser(admin.id, (db) =>
      db.query("update public.products set photo_override_url = $2, photo_override_thumb_url = $3 where sku = $1", [sku, stored.detailUrl, stored.thumbUrl]),
    );
    return "Photo saved.";
  }, ["/admin/products"]);
}

export async function removePhoto(fd: FormData) {
  const admin = await requireAdmin();
  const sku = str(fd, "sku").slice(0, 120);
  await finish(pagePath(sku), async () => {
    await withUser(admin.id, (db) => db.query("update public.products set photo_override_url = null, photo_override_thumb_url = null where sku = $1", [sku]));
    return "Photo removed.";
  }, ["/admin/products"]);
}
