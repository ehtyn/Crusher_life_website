import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { createFakeAcrium, fakeAcriumControls } from "@/lib/acrium/fake";
import { createLocalStorage } from "@/lib/storage/local";
import type { StorageProvider } from "@/lib/storage/types";
import { createTestDb, useTestDb, type TestDb } from "./helpers";

let db: TestDb;
let restore: () => Promise<void>;
let sync: typeof import("@/lib/sync");
let dir: string;
let storage: StorageProvider;
const puts: { path: string; contentType: string; cacheControlSeconds?: number }[] = [];

const A = "CL-MC-CONE-300";

beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "cl-sync-img-"));
  const inner = createLocalStorage(dir, () => "t");
  storage = { ...inner, async put(bucket, p, bytes, ct, opts) { puts.push({ path: p, contentType: ct, cacheControlSeconds: opts?.cacheControlSeconds }); return inner.put(bucket, p, bytes, ct, opts); } };
  db = await createTestDb("syncimg");
  restore = useTestDb(db.url);
  sync = await import("@/lib/sync");
  fakeAcriumControls().reset();
});
afterAll(async () => {
  await restore?.();
  await db?.drop();
  await rm(dir, { recursive: true, force: true });
});

const rows = async (sql: string, params: unknown[] = []) => (await db.pool.query(sql, params)).rows;
const imageCalls = () => fakeAcriumControls().getState().calls.filter((c) => c.requestType === "grab_image_url").length;
const photo = (w: number, h: number, shade: number) =>
  sharp({ create: { width: w, height: h, channels: 3, background: { r: shade, g: 100, b: 200 } } }).jpeg().toBuffer();
const run = () => sync.syncProducts(createFakeAcrium(), { storage });

describe("sync photo derivatives", () => {
  let skuB: string;

  it("stores a thumbnail and a detail WebP, never the original, and records both", async () => {
    const ctl = fakeAcriumControls();
    expect((await run()).ok).toBe(true); // baseline: fake renders kept as-is
    skuB = (await rows("select sku from products where sku <> $1 order by sku limit 1", [A]))[0].sku;
    ctl.setImageBytes("t/a1.jpg", await photo(2400, 1600, 10));
    ctl.setImagePaths(A, ["t/a1.jpg"]);
    puts.length = 0;
    const r = await run();
    expect(r).toMatchObject({ ok: true, imagesStored: 1, imageErrors: [] });
    expect(puts).toHaveLength(2);
    expect(puts.every((p) => p.contentType === "image/webp" && p.cacheControlSeconds === 31_536_000)).toBe(true);
    const row = (await rows("select image_paths, image_urls, image_thumb_urls from products where sku = $1", [A]))[0];
    expect(row.image_paths).toEqual(["t/a1.jpg"]);
    expect(row.image_urls[0]).toMatch(/-1280w\.webp$/);
    expect(row.image_thumb_urls[0]).toMatch(/-480w\.webp$/);
    const read = async (url: string) => (storage as ReturnType<typeof createLocalStorage>).read("product-photos", decodeURIComponent(url.replace("/api/files/product-photos/", "")));
    const thumb = await sharp((await read(row.image_thumb_urls[0]))!).metadata();
    expect(thumb).toMatchObject({ format: "webp", width: 480, height: 320 });
    expect((await sharp((await read(row.image_urls[0]))!).metadata()).width).toBe(1280);
  });

  it("a second sync does no image work", async () => {
    const calls = imageCalls();
    puts.length = 0;
    const before = await rows("select image_urls, image_thumb_urls from products where sku = $1", [A]);
    const r = await run();
    expect(r).toMatchObject({ ok: true, imagesStored: 0, imageErrors: [] });
    expect(puts).toHaveLength(0);
    expect(imageCalls()).toBe(calls);
    expect(await rows("select image_urls, image_thumb_urls from products where sku = $1", [A])).toEqual(before);
  });

  it("a stock change alone does not touch images either", async () => {
    fakeAcriumControls().setQuantity(A, 3);
    const calls = imageCalls();
    expect((await run()).imagesStored).toBe(0);
    expect(imageCalls()).toBe(calls);
  });

  it("a changed image path regenerates and stops referencing the old files", async () => {
    const ctl = fakeAcriumControls();
    const old = (await rows("select image_urls, image_thumb_urls from products where sku = $1", [A]))[0];
    ctl.setImageBytes("t/a2.jpg", await photo(2400, 1600, 200));
    ctl.setImagePaths(A, ["t/a2.jpg"]);
    puts.length = 0;
    const r = await run();
    expect(r).toMatchObject({ ok: true, imagesStored: 1 });
    expect(puts).toHaveLength(2);
    const now = (await rows("select image_urls, image_thumb_urls from products where sku = $1", [A]))[0];
    expect(now.image_urls[0]).not.toBe(old.image_urls[0]);
    expect(now.image_thumb_urls[0]).not.toBe(old.image_thumb_urls[0]);
  });

  it("a corrupt photo is logged against the product and skipped without failing the run", async () => {
    const ctl = fakeAcriumControls();
    ctl.setImageBytes("t/bad.jpg", Buffer.from("this is not an image at all"));
    ctl.setImagePaths(skuB, ["t/bad.jpg"]);
    const r = await run();
    expect(r.ok).toBe(true);
    expect(r.imagesStored).toBe(0);
    expect(r.imageErrors).toEqual([expect.objectContaining({ sku: skuB, index: 0 })]);
    const row = (await rows("select image_paths, image_urls, image_thumb_urls from products where sku = $1", [skuB]))[0];
    expect(row).toMatchObject({ image_paths: ["t/bad.jpg"], image_urls: [], image_thumb_urls: [] });
    // other products still synced, and the bad path is not retried every run
    const calls = imageCalls();
    expect((await run()).imageErrors).toEqual([]);
    expect(imageCalls()).toBe(calls);
  });
});
