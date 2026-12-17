import type { Transaction, UserRole } from "../types/domain";

export type InventoryAction =
  | "category:create"
  | "item:create"
  | "item:update"
  | "stock:import"
  | "purchase-request:create"
  | "receipt:create"
  | "requisition:create"
  | "requisition:submit"
  | "requisition:review"
  | "requisition:issue"
  | "requisition:confirm-receipt"
  | "reorder:create"
  | "reorder:deliver"
  | "survey:create"
  | "survey:review"
  | "survey:approve-disposal"
  | "survey:dispose"
  | "return:create"
  | "return:review"
  | "return:receive"
  | "unserviceable:create"
  | "transaction:reverse"
  | "costing:reverse";

export type StockStatus = "Out of Stock" | "Critical Low" | "Low Stock" | "Overstocked" | "In Stock";

export function getStockStatus(item: { quantity: number; minimumQuantity?: number; reorderLevel?: number; maximumQuantity?: number }): StockStatus {
  if (item.quantity === 0) return "Out of Stock";
  if (item.minimumQuantity !== undefined && item.quantity < item.minimumQuantity) return "Critical Low";
  if (item.reorderLevel !== undefined && item.quantity <= item.reorderLevel) return "Low Stock";
  if (item.maximumQuantity !== undefined && item.quantity > item.maximumQuantity) return "Overstocked";
  return "In Stock";
}

const permissionMap: Record<InventoryAction, UserRole[]> = {
  "category:create": ["head-of-stores"],
  "item:create": ["storekeeper", "head-of-stores"],
  "item:update": ["storekeeper", "head-of-stores"],
  "stock:import": ["storekeeper", "head-of-stores"],
  "purchase-request:create": ["head-of-stores"],
  "receipt:create": ["storekeeper", "head-of-stores"],
  "requisition:create": ["department-user"],
  "requisition:submit": ["department-user"],
  "requisition:review": ["head-of-stores"],
  "requisition:issue": ["storekeeper", "head-of-stores"],
  "requisition:confirm-receipt": ["department-user"],
  "reorder:create": ["storekeeper", "head-of-stores"],
  "reorder:deliver": ["storekeeper", "head-of-stores"],
  "survey:create": ["head-of-stores"],
  "survey:review": ["head-of-stores"],
  "survey:approve-disposal": ["head-of-stores"],
  "survey:dispose": ["head-of-stores"],
  "return:create": ["department-user"],
  "return:review": ["head-of-stores"],
  "return:receive": ["storekeeper"],
  "unserviceable:create": ["head-of-stores"],
  "transaction:reverse": ["head-of-stores"],
  "costing:reverse": ["head-of-stores"],
};

export function canPerform(role: UserRole | undefined, action: InventoryAction): boolean {
  return role !== undefined && permissionMap[action].includes(role);
}

export function canReviewDepartment(role: UserRole | undefined, reviewerDepartment: string | undefined, requestDepartment: string): boolean {
  void reviewerDepartment;
  void requestDepartment;
  return canPerform(role, "requisition:review");
}

export function calculateBalance(transactions: Transaction[], itemId: string) {
  const records = transactions.filter((entry) => entry.itemId === itemId && entry.status !== "draft");
  return records.reduce((balance, transaction) => {
    if (transaction.type === "disposal" && transaction.unserviceableRecordId) return balance;
    if (transaction.type === "reversal") {
      const original = records.find((entry) => entry.id === transaction.reversedTransactionId);
      if (!original) return balance;
      const originalWasInbound = original.type === "receipt" || original.type === "return" || (original.type === "adjustment" && original.adjustmentDirection !== "decrease");
      const sign = originalWasInbound ? -1 : 1;
      return { itemId, quantity: balance.quantity + sign * original.quantity, value: balance.value + sign * original.quantity * original.unitValue - (original.valueAdjustment ?? 0) };
    }
    const isInbound = transaction.type === "receipt" || transaction.type === "return" || (transaction.type === "adjustment" && transaction.adjustmentDirection !== "decrease");
    const sign = isInbound ? 1 : -1;
    return { itemId, quantity: balance.quantity + sign * transaction.quantity, value: balance.value + sign * transaction.quantity * transaction.unitValue + (transaction.valueAdjustment ?? 0) };
  }, { itemId, quantity: 0, value: 0 });
}
