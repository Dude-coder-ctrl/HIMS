import type { Transaction, UserRole } from "../types/domain";

export type InventoryAction =
  | "category:create"
  | "item:create"
  | "item:update"
  | "receipt:create"
  | "requisition:create"
  | "requisition:submit"
  | "requisition:review"
  | "requisition:issue"
  | "reorder:create"
  | "reorder:deliver"
  | "survey:create"
  | "survey:review"
  | "survey:approve-disposal"
  | "survey:dispose"
  | "transaction:reverse";

const permissionMap: Record<InventoryAction, UserRole[]> = {
  "category:create": ["storekeeper"],
  "item:create": ["storekeeper"],
  "item:update": ["storekeeper"],
  "receipt:create": ["storekeeper"],
  "requisition:create": ["department-user"],
  "requisition:submit": ["department-user"],
  "requisition:review": ["hod"],
  "requisition:issue": ["storekeeper"],
  "reorder:create": ["storekeeper"],
  "reorder:deliver": ["storekeeper"],
  "survey:create": ["storekeeper"],
  "survey:review": ["storekeeper"],
  "survey:approve-disposal": ["hod"],
  "survey:dispose": ["storekeeper"],
  "transaction:reverse": ["storekeeper"],
};

export function canPerform(role: UserRole | undefined, action: InventoryAction): boolean {
  return role !== undefined && permissionMap[action].includes(role);
}

export function canReviewDepartment(role: UserRole | undefined, reviewerDepartment: string | undefined, requestDepartment: string): boolean {
  return canPerform(role, "requisition:review") && (!reviewerDepartment || reviewerDepartment === requestDepartment);
}

export function calculateBalance(transactions: Transaction[], itemId: string) {
  const records = transactions.filter((entry) => entry.itemId === itemId && entry.status !== "draft");
  return records.reduce((balance, transaction) => {
    if (transaction.type === "reversal") {
      const original = records.find((entry) => entry.id === transaction.reversedTransactionId);
      if (!original) return balance;
      const originalWasInbound = original.type === "receipt" || original.type === "return" || (original.type === "adjustment" && original.adjustmentDirection !== "decrease");
      const sign = originalWasInbound ? -1 : 1;
      return { itemId, quantity: balance.quantity + sign * original.quantity, value: balance.value + sign * original.quantity * original.unitValue };
    }
    const isInbound = transaction.type === "receipt" || transaction.type === "return" || (transaction.type === "adjustment" && transaction.adjustmentDirection !== "decrease");
    const sign = isInbound ? 1 : -1;
    return { itemId, quantity: balance.quantity + sign * transaction.quantity, value: balance.value + sign * transaction.quantity * transaction.unitValue };
  }, { itemId, quantity: 0, value: 0 });
}
