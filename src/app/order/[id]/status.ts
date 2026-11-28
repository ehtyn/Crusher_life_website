import type { OrderStatus } from "@/lib/types";

export function orderStatusLabel(status: OrderStatus): string {
  switch (status) {
    case "pending_payment": return "Awaiting payment";
    case "confirmed": return "Confirmed";
    case "pending_fulfilment": return "Paid - being processed";
    case "refunded": return "Refunded";
    case "cancelled": return "Cancelled";
    default: return status;
  }
}

export function orderStatusDot(status: OrderStatus): "dot-ok" | "dot-warn" | "dot-off" {
  if (status === "confirmed") return "dot-ok";
  if (status === "refunded" || status === "cancelled") return "dot-off";
  return "dot-warn";
}
