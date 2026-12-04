import type { PaymentMethod } from "../../../types";

const labels: Record<PaymentMethod, string> = {
  BANK: "Bonifico",
  CASH: "Contanti",
  OTHER: "Altro",
};

export function paymentMethodLabel(method: PaymentMethod): string {
  return labels[method] ?? method;
}
