import { describe, expect, it, beforeEach } from "vitest";
import { validateInquiry, sanitiseFilename } from "@/lib/inquiries/validate";
import { allowRequest, resetRateLimit } from "@/lib/inquiries/rate-limit";

function form(over: Record<string, string | File | File[]> = {}): FormData {
  const f = new FormData();
  const base: Record<string, string | File | File[]> = {
    type: "machine_sale",
    name: "Ann",
    email: "ann@example.com",
    message: "I would like a quote please.",
    ...over,
  };
  for (const [k, v] of Object.entries(base)) {
    if (Array.isArray(v)) v.forEach((x) => f.append(k, x));
    else f.append(k, v);
  }
  return f;
}
const file = (name: string, type: string, size = 10) => new File([new Uint8Array(size)], name, { type });
const errs = (f: FormData) => {
  const r = validateInquiry(f);
  return r.ok || r.honeypot ? {} : r.fieldErrors;
};

describe("validateInquiry", () => {
  it("accepts a valid form and normalises optionals to null", () => {
    const r = validateInquiry(form());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data).toMatchObject({ company: null, productSku: null, type: "machine_sale" });
  });
  it("rejects bad type, name, email, message", () => {
    expect(errs(form({ type: "x" })).type).toBeTruthy();
    expect(errs(form({ name: "  " })).name).toBeTruthy();
    expect(errs(form({ name: "a".repeat(121) })).name).toBeTruthy();
    expect(errs(form({ email: "nope" })).email).toBeTruthy();
    expect(errs(form({ email: "a".repeat(200) + "@x.com" })).email).toBeTruthy();
    expect(errs(form({ message: "short" })).message).toBeTruthy();
    expect(errs(form({ message: "a".repeat(4001) })).message).toBeTruthy();
    expect(errs(form({ company: "c".repeat(161) })).company).toBeTruthy();
  });
  it("honeypot pretends success", () => {
    const r = validateInquiry(form({ website: "http://spam" }));
    expect(r.ok).toBe(false);
    expect(r.honeypot).toBe(true);
  });
  it("files: ignores empty inputs, enforces count, size, type for engineering", () => {
    const empty = new File([], "", { type: "application/octet-stream" });
    const r = validateInquiry(form({ type: "engineering", files: [empty] }));
    expect(r.ok && r.files.length).toBe(0);
    const good = [file("a.pdf", "application/pdf"), file("b.png", "image/png")];
    const r2 = validateInquiry(form({ type: "engineering", files: good }));
    expect(r2.ok && r2.files.length).toBe(2);
    const six = Array.from({ length: 6 }, (_, i) => file(`${i}.png`, "image/png"));
    expect(errs(form({ type: "engineering", files: six })).files).toBeTruthy();
    expect(errs(form({ type: "engineering", files: [file("a.exe", "application/x-msdownload")] })).files).toBeTruthy();
    expect(errs(form({ type: "engineering", files: [file("a.pdf", "application/pdf", 10 * 1024 * 1024 + 1)] })).files).toBeTruthy();
    expect(errs(form({ type: "engineering", files: [file("a.pdf", "application/pdf", 10 * 1024 * 1024)] })).files).toBeUndefined();
  });
  it("files are ignored for non-engineering types", () => {
    const r = validateInquiry(form({ type: "machine_repair", files: [file("a.exe", "x/y")] }));
    expect(r.ok && r.files.length).toBe(0);
  });
  it("sanitises filenames", () => {
    expect(sanitiseFilename("../../etc/pass wd.png")).toBe("pass_wd.png");
    expect(sanitiseFilename("")).toBe("file");
  });
});

describe("rate limit", () => {
  beforeEach(resetRateLimit);
  it("allows 5 per window then blocks, then recovers", () => {
    for (let i = 0; i < 5; i++) expect(allowRequest("ip", 1000 + i)).toBe(true);
    expect(allowRequest("ip", 2000)).toBe(false);
    expect(allowRequest("other", 2000)).toBe(true);
    expect(allowRequest("ip", 1000 + 10 * 60 * 1000 + 10)).toBe(true);
  });
});
