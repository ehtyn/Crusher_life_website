import { describe, expect, it } from "vitest";
import { backoffSeconds } from "@/lib/fulfilment";

describe("backoffSeconds", () => {
  it("doubles in minutes up to 60", () => {
    expect(backoffSeconds(1, null)).toBe(120);
    expect(backoffSeconds(3, null)).toBe(480);
    expect(backoffSeconds(10, null)).toBe(3600);
  });
  it("honours retryAfter", () => {
    expect(backoffSeconds(1, 45)).toBe(45);
  });
});
