// Local-disk storage for development: <cwd>/.local/uploads/<bucket>/<path>, served by /api/files.
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "../env";
import type { Bucket, StorageProvider } from "./types";

export const BUCKETS: readonly Bucket[] = ["product-photos", "inquiry-files"];

export interface LocalStorage extends StorageProvider {
  readonly mode: "local";
  /** Read a stored file; null when missing. Throws on an unsafe path. */
  read(bucket: Bucket, filePath: string): Promise<Uint8Array | null>;
  /** True when sig matches and exp (epoch seconds) is still in the future. */
  verify(bucket: Bucket, filePath: string, exp: string | null, sig: string | null): boolean;
}

/** Throws on traversal, absolute paths, backslashes, NUL, empty segments. Returns the normalised path. */
export function safeRelativePath(p: string): string {
  if (!p || p.includes("\0") || p.includes("\\") || p.startsWith("/") || /^[a-zA-Z]:/.test(p)) {
    throw new Error("Invalid storage path");
  }
  const parts = p.split("/");
  if (parts.some((s) => s === "" || s === "." || s === "..")) throw new Error("Invalid storage path");
  const normalised = path.posix.normalize(p);
  if (normalised !== p) throw new Error("Invalid storage path");
  return normalised;
}

function encodePath(p: string): string {
  return p.split("/").map(encodeURIComponent).join("/");
}

export function createLocalStorage(rootDir: string, secret?: () => string): LocalStorage {
  const root = path.resolve(rootDir);
  const getSecret = secret ?? (() => env.sessionSecret);

  function fullPath(bucket: Bucket, p: string): string {
    if (!BUCKETS.includes(bucket)) throw new Error("Unknown bucket");
    const rel = safeRelativePath(p);
    const full = path.resolve(root, bucket, rel);
    if (!full.startsWith(path.resolve(root, bucket) + path.sep)) throw new Error("Invalid storage path");
    return full;
  }

  function sign(bucket: Bucket, p: string, exp: number): string {
    return createHmac("sha256", getSecret()).update(`${bucket}/${p}\n${exp}`).digest("base64url");
  }

  return {
    mode: "local",
    async put(bucket, p, bytes) {
      const full = fullPath(bucket, p);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, bytes);
      return { path: p };
    },
    publicUrl(bucket, p) {
      safeRelativePath(p);
      return `/api/files/${bucket}/${encodePath(p)}`;
    },
    async signedUrl(bucket, p, ttl) {
      safeRelativePath(p);
      const exp = Math.floor(Date.now() / 1000) + Math.max(1, Math.floor(ttl));
      return `/api/files/${bucket}/${encodePath(p)}?exp=${exp}&sig=${sign(bucket, p, exp)}`;
    },
    async read(bucket, p) {
      const full = fullPath(bucket, p);
      try {
        return await readFile(full);
      } catch {
        return null;
      }
    },
    verify(bucket, p, exp, sig) {
      if (!exp || !sig || !/^\d+$/.test(exp)) return false;
      const expN = Number(exp);
      if (expN < Math.floor(Date.now() / 1000)) return false;
      let expected: Buffer;
      try {
        safeRelativePath(p);
        expected = Buffer.from(sign(bucket, p, expN));
      } catch {
        return false;
      }
      const given = Buffer.from(sig);
      return given.length === expected.length && timingSafeEqual(given, expected);
    },
  };
}
