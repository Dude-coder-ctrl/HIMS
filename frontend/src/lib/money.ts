export const CURRENCY = "GHS";

export function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-GH", { style: "currency", currency: CURRENCY, maximumFractionDigits: 2 }).format(amount);
}
