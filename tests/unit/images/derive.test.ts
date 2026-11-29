import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { DETAIL_EDGE, ImageRejected, MAX_INPUT_BYTES, THUMB_EDGE, makeDerivatives } from "@/lib/images/derive";

/** A photo-like image: smooth gradients, some structure and sensor-style noise. */
async function fakePhoto(width: number, height: number, opts: { orientation?: number; grain?: number } = {}): Promise<Buffer> {
  const raw = Buffer.alloc(width * height * 3);
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3;
      const u = x / width;
      const v = y / height;
      const band = Math.sin(u * 18 + Math.sin(v * 7) * 2) * 24;
      const n = (rnd() - 0.5) * (opts.grain ?? 10) + Math.sin(x * 0.9) * Math.cos(y * 0.7) * (opts.grain ?? 10) * 0.4;
      raw[i] = Math.max(0, Math.min(255, 90 + 120 * u + band + n));
      raw[i + 1] = Math.max(0, Math.min(255, 110 + 90 * v + band * 0.5 + n));
      raw[i + 2] = Math.max(0, Math.min(255, 140 + 60 * (1 - u) + n));
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 90 })
    .withMetadata(opts.orientation ? { orientation: opts.orientation } : {})
    .toBuffer();
}

describe("makeDerivatives", () => {
  it("makes a 480 px thumbnail and a 1280 px detail WebP within the byte budgets", async () => {
    const src = await fakePhoto(3000, 2000);
    const { thumb, detail } = await makeDerivatives(src);
    const tm = await sharp(thumb.bytes).metadata();
    const dm = await sharp(detail.bytes).metadata();
    expect(tm).toMatchObject({ format: "webp", width: THUMB_EDGE, height: 320 });
    expect(dm).toMatchObject({ format: "webp", width: DETAIL_EDGE, height: 853 });
    expect(thumb.contentType).toBe("image/webp");
    expect(thumb.bytes.length).toBeLessThanOrEqual(30 * 1024);
    expect(detail.bytes.length).toBeLessThanOrEqual(150 * 1024);
    console.log(`source ${src.length} B -> thumb ${thumb.bytes.length} B, detail ${detail.bytes.length} B`);
    expect(thumb.hash).toMatch(/^[0-9a-f]{12}$/);
    expect(thumb.hash).not.toBe(detail.hash);
  });

  it("holds the budgets on a grainy, detailed photo (quality ladder)", async () => {
    const src = await fakePhoto(4000, 3000, { grain: 70 });
    const { thumb, detail } = await makeDerivatives(src);
    console.log(`grainy: source ${src.length} B -> thumb ${thumb.bytes.length} B, detail ${detail.bytes.length} B`);
    expect(thumb.bytes.length).toBeLessThanOrEqual(30 * 1024);
    expect(detail.bytes.length).toBeLessThanOrEqual(150 * 1024);
  });

  it("never upscales a small source", async () => {
    const { thumb, detail } = await makeDerivatives(await fakePhoto(200, 200));
    expect(await sharp(thumb.bytes).metadata()).toMatchObject({ width: 200, height: 200 });
    expect(await sharp(detail.bytes).metadata()).toMatchObject({ width: 200, height: 200 });
  });

  it("applies EXIF orientation, then strips metadata", async () => {
    const src = await fakePhoto(600, 400, { orientation: 6 });
    expect((await sharp(src).metadata()).orientation).toBe(6);
    const { detail } = await makeDerivatives(src);
    const m = await sharp(detail.bytes).metadata();
    expect([m.width, m.height]).toEqual([400, 600]); // rotated upright
    expect(m.exif).toBeUndefined();
    expect(m.orientation).toBeUndefined();
  });

  it("is deterministic (same input, same names)", async () => {
    const src = await fakePhoto(800, 600);
    expect((await makeDerivatives(src)).detail.hash).toBe((await makeDerivatives(src)).detail.hash);
  });

  it("rejects non-images, empty, truncated and oversized input", async () => {
    await expect(makeDerivatives(Buffer.from("definitely not an image"))).rejects.toBeInstanceOf(ImageRejected);
    await expect(makeDerivatives(new Uint8Array())).rejects.toBeInstanceOf(ImageRejected);
    await expect(makeDerivatives(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'))).rejects.toBeInstanceOf(ImageRejected);
    const good = await fakePhoto(400, 300);
    await expect(makeDerivatives(good.subarray(0, Math.floor(good.length / 3)))).rejects.toBeInstanceOf(ImageRejected);
    await expect(makeDerivatives(new Uint8Array(MAX_INPUT_BYTES + 1))).rejects.toThrow(/too large/);
  });

  it("rejects an image over the pixel cap without decoding it", async () => {
    // 8000 x 8000 = 64 MP of flat colour compresses to a tiny PNG but exceeds the 50 MP cap.
    const big = await sharp({ create: { width: 8000, height: 8000, channels: 3, background: "#888" }, limitInputPixels: false }).png({ compressionLevel: 9 }).toBuffer();
    await expect(makeDerivatives(big)).rejects.toBeInstanceOf(ImageRejected);
  });
});
