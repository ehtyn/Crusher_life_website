"use server";
import { requireAdmin } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { slugForSku } from "@/lib/catalog";
import { getStorage } from "@/lib/storage";
import { finish, str, UserError } from "@/lib/admin/util";

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

const pagePath = (sku: string) => `/admin/products/${encodeURIComponent(sku)}`;

export async function uploadPhoto(fd: FormData) {
  const admin = await requireAdmin();
  const sku = str(fd, "sku").slice(0, 120);
  await finish(pagePath(sku), async () => {
    const file = fd.get("photo");
    if (!(file instanceof File) || file.size === 0) throw new UserError("Choose an image.");
    const ext = TYPES[file.type];
    if (!ext) throw new UserError("JPEG, PNG or WebP only.");
    if (file.size > MAX_BYTES) throw new UserError("Max 5 MB.");
    const exists = await withUser(admin.id, async (db) => (await db.query("select 1 from public.products where sku = $1", [sku])).rowCount);
    if (!exists) throw new UserError("Unknown product.");
    const storage = getStorage();
    const path = `${slugForSku(sku) || "product"}/${Date.now()}.${ext}`;
    await storage.put("product-photos", path, new Uint8Array(await file.arrayBuffer()), file.type);
    const url = storage.publicUrl("product-photos", path);
    await withUser(admin.id, (db) => db.query("update public.products set photo_override_url = $2 where sku = $1", [sku, url]));
    return "Photo saved.";
  }, ["/admin/products"]);
}

export async function removePhoto(fd: FormData) {
  const admin = await requireAdmin();
  const sku = str(fd, "sku").slice(0, 120);
  await finish(pagePath(sku), async () => {
    await withUser(admin.id, (db) => db.query("update public.products set photo_override_url = null where sku = $1", [sku]));
    return "Photo removed.";
  }, ["/admin/products"]);
}
