// Local-mode file server: product photos are public, inquiry files need a valid signature.
import path from "node:path";
import { env } from "@/lib/env";
import { createLocalStorage, safeRelativePath, BUCKETS } from "@/lib/storage/local";
import type { Bucket } from "@/lib/storage/types";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".heic": "image/heic",
  ".avif": "image/avif",
  ".pdf": "application/pdf",
};

const storage = createLocalStorage(path.join(process.cwd(), ".local", "uploads"));

function notFound(): Response {
  return new Response("Not found", { status: 404, headers: { "X-Content-Type-Options": "nosniff" } });
}

export async function GET(req: Request, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
  if (env.storageMode !== "local") return notFound();
  const segments = (await ctx.params).path ?? [];
  const [bucketRaw, ...rest] = segments;
  if (!bucketRaw || rest.length === 0 || !BUCKETS.includes(bucketRaw as Bucket)) return notFound();
  const bucket = bucketRaw as Bucket;
  const filePath = rest.join("/");
  try {
    safeRelativePath(filePath);
  } catch {
    return notFound();
  }
  const ext = path.extname(filePath).toLowerCase();
  const contentType = TYPES[ext];
  if (!contentType) return notFound();

  if (bucket === "inquiry-files") {
    const sp = new URL(req.url).searchParams;
    if (!storage.verify(bucket, filePath, sp.get("exp"), sp.get("sig"))) return notFound();
  }
  const bytes = await storage.read(bucket, filePath);
  if (!bytes) return notFound();

  const headers: Record<string, string> = {
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff",
    "Content-Length": String(bytes.byteLength),
    "Cache-Control": bucket === "product-photos" ? "public, max-age=31536000, immutable" : "private, no-store",
  };
  if (bucket === "inquiry-files" || ext === ".pdf") {
    headers["Content-Disposition"] = `attachment; filename="${path.basename(filePath).replace(/[^\w.\-]/g, "_")}"`;
  }
  return new Response(Buffer.from(bytes), { status: 200, headers });
}
