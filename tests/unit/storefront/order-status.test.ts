import { describe, expect, it } from "vitest";
import { orderStatusDot, orderStatusLabel } from "../../../src/app/order/[id]/status";

describe("order status", () => {
  it("maps labels", () => {
    expect(orderStatusLabel("pending_payment")).toBe("Awaiting payment");
    expect(orderStatusLabel("confirmed")).toBe("Confirmed");
    expect(orderStatusLabel("pending_fulfilment")).toBe("Paid - being processed");
    expect(orderStatusLabel("refunded")).toBe("Refunded");
    expect(orderStatusLabel("cancelled")).toBe("Cancelled");
  });
  it("maps dots", () => {
    expect(orderStatusDot("confirmed")).toBe("dot-ok");
    expect(orderStatusDot("pending_payment")).toBe("dot-warn");
    expect(orderStatusDot("pending_fulfilment")).toBe("dot-warn");
    expect(orderStatusDot("refunded")).toBe("dot-off");
    expect(orderStatusDot("cancelled")).toBe("dot-off");
  });
});
