// Product photo derivatives: a small card thumbnail and a larger detail image, both WebP.
// Pure bytes in, bytes out (no storage, no network), so it is unit-tested directly.
import { createHash } from "node:crypto";
import sharp from "sharp";

export const THUMB_EDGE = 480;
export const DETAIL_EDGE = 1280;
/** Largest input we will even try to decode. */
export const MAX_INPUT_BYTES = 15 * 1024 * 1024;
/** Decode cap (width x height). ~50 MP: bigger than any phone, small enough not to exhaust memory. */
export const MAX_INPUT_PIXELS = 50_000_000;
/** Byte budgets the encoder walks the quality ladder to meet (best effort, floor at MIN_QUALITY). */
export const THUMB_BUDGET_BYTES = 30 * 1024;
export const DETAIL_BUDGET_BYTES = 150 * 1024;

const START_QUALITY = { thumb: 74, detail: 76 };
const MIN_QUALITY = 40;
const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp", "gif", "avif", "tiff"]);

export class ImageRejected extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImageRejected";
  }
}

export interface Derivative {
  bytes: Buffer;
  width: number;
  height: number;
  contentType: "image/webp";
  /** First 12 hex chars of sha256(bytes): the content-addressed part of the stored file name. */
  hash: string;
}

export interface Derivatives {
  thumb: Derivative;
  detail: Derivative;
}

async function encode(input: Uint8Array, edge: number, budget: number, start: number): Promise<Derivative> {
  let quality = start;
  for (;;) {
    // Fresh pipeline each pass: orientation applied, then metadata dropped (sharp strips it by default).
    const { data, info } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" })
      .rotate()
      .resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true })
      .webp({ quality, effort: 5, smartSubsample: true })
      .toBuffer({ resolveWithObject: true });
    if (data.length <= budget || quality <= MIN_QUALITY) {
      return {
        bytes: data,
        width: info.width,
        height: info.height,
        contentType: "image/webp",
        hash: createHash("sha256").update(data).digest("hex").slice(0, 12),
      };
    }
    quality = Math.max(MIN_QUALITY, quality - 8);
  }
}

/** Make both derivatives. Throws ImageRejected for anything that is not a sane raster image. */
export async function makeDerivatives(input: Uint8Array): Promise<Derivatives> {
  if (input.byteLength === 0) throw new ImageRejected("Empty file");
  if (input.byteLength > MAX_INPUT_BYTES) throw new ImageRejected("Image file too large");
  try {
    const meta = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
    if (!meta.format || !ALLOWED_FORMATS.has(meta.format)) throw new ImageRejected("Unsupported image type");
    if (!meta.width || !meta.height) throw new ImageRejected("Image has no dimensions");
    if (meta.width * meta.height > MAX_INPUT_PIXELS) throw new ImageRejected("Image dimensions too large");
    const [thumb, detail] = await Promise.all([
      encode(input, THUMB_EDGE, THUMB_BUDGET_BYTES, START_QUALITY.thumb),
      encode(input, DETAIL_EDGE, DETAIL_BUDGET_BYTES, START_QUALITY.detail),
    ]);
    return { thumb, detail };
  } catch (e) {
    if (e instanceof ImageRejected) throw e;
    throw new ImageRejected(`Not a readable image: ${e instanceof Error ? e.message.split("\n")[0].slice(0, 120) : "decode failed"}`);
  }
}
