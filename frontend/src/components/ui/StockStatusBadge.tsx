import { getStockStatus } from "../../lib/inventory-rules";
import type { ItemListRecord } from "../../lib/inventory-service";
import { StatusBadge } from "./StatusBadge";

const tones = {
  "Out of Stock": "danger",
  "Critical Low": "orange",
  "Low Stock": "amber",
  Overstocked: "info",
  "In Stock": "success",
} as const;

export function StockStatusBadges({ item }: { item: Pick<ItemListRecord, "quantity" | "minimumQuantity" | "reorderLevel" | "maximumQuantity" | "onOrderQuantity"> }) {
  const status = getStockStatus(item);
  return <span className="stock-status-badges"><StatusBadge tone={tones[status]}>{status}</StatusBadge>{item.onOrderQuantity > 0 && <StatusBadge tone="purple">On Order</StatusBadge>}</span>;
}
