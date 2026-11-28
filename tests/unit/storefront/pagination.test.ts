import { describe, expect, it } from "vitest";
import { clampPage, pageCount, parsePage, partsHref, PARTS_PAGE_SIZE } from "@/lib/pagination";

describe("parsePage", () => {
  it("parses positive integers", () => {
    expect(parsePage("1")).toBe(1);
    expect(parsePage(" 7 ")).toBe(7);
  });
  it("falls back to 1 for invalid input", () => {
    for (const v of [undefined, null, "", "0", "-1", "abc", "1.5", "2e3", "1 2", "99999999999999"]) expect(parsePage(v)).toBe(1);
  });
});

describe("pageCount / clampPage", () => {
  it("has at least one page", () => {
    expect(pageCount(0)).toBe(1);
    expect(pageCount(1)).toBe(1);
    expect(pageCount(PARTS_PAGE_SIZE)).toBe(1);
    expect(pageCount(PARTS_PAGE_SIZE + 1)).toBe(2);
    expect(pageCount(2000)).toBe(84);
  });
  it("clamps into range", () => {
    expect(clampPage(0, 33)).toBe(1);
    expect(clampPage(-5, 33)).toBe(1);
    expect(clampPage(2, 33)).toBe(2);
    expect(clampPage(3, 33)).toBe(2);
    expect(clampPage(9, 0)).toBe(1);
    expect(clampPage(Number.NaN, 33)).toBe(1);
  });
});

describe("partsHref", () => {
  it("builds clean URLs and preserves q and category", () => {
    expect(partsHref({})).toBe("/parts");
    expect(partsHref({ page: 1 })).toBe("/parts");
    expect(partsHref({ page: 2 })).toBe("/parts?page=2");
    expect(partsHref({ q: "idler", category: "Part: Idlers", page: 3 })).toBe("/parts?q=idler&category=Part%3A+Idlers&page=3");
    expect(partsHref({ q: "a&b", category: null })).toBe("/parts?q=a%26b");
  });
});
