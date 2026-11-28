import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createLocalStorage } from "@/lib/storage/local";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "cl-storage-"));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
  vi.useRealTimers();
});

describe("local storage", () => {
  const mk = () => createLocalStorage(dir, () => "test-secret");

  it("round-trips bytes and builds URLs", async () => {
    const s = mk();
    await s.put("product-photos", "a/b.png", new Uint8Array([1, 2, 3]), "image/png");
    expect(Array.from((await s.read("product-photos", "a/b.png"))!)).toEqual([1, 2, 3]);
    expect(await s.read("product-photos", "missing.png")).toBeNull();
    expect(s.publicUrl("product-photos", "a/b.png")).toBe("/api/files/product-photos/a/b.png");
  });

  it("rejects traversal and bad paths", async () => {
    const s = mk();
    for (const bad of ["../x", "a/../../x", "/abs", "a\\b", "a\0b", "", "a//b", "./a"]) {
      await expect(s.put("product-photos", bad, new Uint8Array(), "x")).rejects.toThrow();
      expect(() => s.publicUrl("product-photos", bad)).toThrow();
    }
  });

  it("signs, verifies, expires and detects tampering", async () => {
    const s = mk();
    const url = new URL("http://x" + (await s.signedUrl("inquiry-files", "id/0-a.pdf", 60)));
    const exp = url.searchParams.get("exp");
    const sig = url.searchParams.get("sig");
    expect(s.verify("inquiry-files", "id/0-a.pdf", exp, sig)).toBe(true);
    expect(s.verify("inquiry-files", "id/0-b.pdf", exp, sig)).toBe(false);
    expect(s.verify("inquiry-files", "id/0-a.pdf", String(Number(exp) + 1), sig)).toBe(false);
    expect(s.verify("inquiry-files", "id/0-a.pdf", exp, sig + "x")).toBe(false);
    expect(s.verify("inquiry-files", "id/0-a.pdf", null, null)).toBe(false);
    const other = createLocalStorage(dir, () => "other-secret");
    expect(other.verify("inquiry-files", "id/0-a.pdf", exp, sig)).toBe(false);
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 120_000);
    expect(s.verify("inquiry-files", "id/0-a.pdf", exp, sig)).toBe(false);
    vi.useRealTimers();
  });
});
