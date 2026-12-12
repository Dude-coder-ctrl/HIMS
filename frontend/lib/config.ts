export const APP_CURRENCY = "GHS";

export const formatCurrency = (amount: number) =>
  new Intl.NumberFormat("en-GH", {
    style: "currency",
    currency: APP_CURRENCY,
    maximumFractionDigits: 2,
  }).format(amount);
