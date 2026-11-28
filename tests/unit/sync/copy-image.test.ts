import { describe, expect, it } from "vitest";
import { listProductsExtras } from "@/lib/acrium/request-shapes";

describe("request shapes", () => {
  it("list extras only include what was provided and clamp limit", () => {
    expect(listProductsExtras()).toEqual({});
    expect(listProductsExtras({ limit: 9000, cursor: "c" })).toEqual({ limit: 500, cursor: "c" });
  });
});
