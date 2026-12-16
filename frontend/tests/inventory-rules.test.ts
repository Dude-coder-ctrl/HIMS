import assert from "node:assert/strict";
import test from "node:test";
import { calculateBalance, canPerform, canReviewDepartment, getStockStatus } from "../src/lib/inventory-rules";
import type { Transaction, UserRole } from "../src/types/domain";

const movement = (overrides: Partial<Transaction>): Transaction => ({
  id: "txn", reference: "REF", type: "receipt", status: "posted", itemId: "item-1",
  quantity: 1, unitValue: 10, occurredAt: "2026-12-01T12:00:00.000Z", postedBy: "USR-001", attachmentIds: [],
  ...overrides,
});

test("balance ignores drafts and derives quantity and value from posted stock movements", () => {
  const transactions = [
    movement({ id: "in", quantity: 10, unitValue: 12 }),
    movement({ id: "out", type: "issue", quantity: 3, unitValue: 12 }),
    movement({ id: "draft", quantity: 100, unitValue: 1, status: "draft" }),
    movement({ id: "other-item", itemId: "item-2", quantity: 90, unitValue: 2 }),
  ];
  assert.deepEqual(calculateBalance(transactions, "item-1"), { itemId: "item-1", quantity: 7, value: 84 });
});

test("reversal removes the original transaction's quantity and value", () => {
  const original = movement({ id: "original", quantity: 4, unitValue: 25 });
  const reversal = movement({ id: "reversal", type: "reversal", quantity: 4, unitValue: 25, reversedTransactionId: "original" });
  assert.deepEqual(calculateBalance([original, reversal], "item-1"), { itemId: "item-1", quantity: 0, value: 0 });
});

test("finance and audit roles cannot perform operational stock writes", () => {
  const readOnlyRoles: UserRole[] = ["director-finance", "internal-audit"];
  const writeActions = ["item:create", "receipt:create", "requisition:issue", "survey:dispose", "transaction:reverse"] as const;
  for (const role of readOnlyRoles) for (const action of writeActions) assert.equal(canPerform(role, action), false, `${role} must not perform ${action}`);
});

test("operational roles can perform their assigned actions only", () => {
  assert.equal(canPerform("storekeeper", "receipt:create"), true);
  assert.equal(canPerform("storekeeper", "requisition:issue"), true);
  assert.equal(canPerform("storekeeper", "requisition:review"), false);
  assert.equal(canPerform("storekeeper", "purchase-request:create"), false);
  assert.equal(canPerform("head-of-stores", "receipt:create"), true);
  assert.equal(canPerform("head-of-stores", "receipt:create"), true);
  assert.equal(canPerform("department-user", "requisition:create"), true);
  assert.equal(canPerform("head-of-stores", "requisition:review"), true);
  assert.equal(canPerform("department-user", "requisition:review"), false);
  assert.equal(canPerform(undefined, "item:create"), false);
});

test("Head of Stores approval permission applies across requesting departments", () => {
  assert.equal(canReviewDepartment("head-of-stores", "Computer Science", "Computer Science"), true);
  assert.equal(canReviewDepartment("head-of-stores", "Computer Science", "Business Administration"), true);
  assert.equal(canReviewDepartment("director-finance", "Computer Science", "Computer Science"), false);
});

test("five-role permission matrix separates requesting, stores, approval and read-only work", () => {
  assert.equal(canPerform("department-user", "requisition:create"), true);
  assert.equal(canPerform("department-user", "requisition:confirm-receipt"), true);
  assert.equal(canPerform("department-user", "requisition:review"), false);
  assert.equal(canPerform("head-of-stores", "requisition:review"), true);
  assert.equal(canPerform("head-of-stores", "purchase-request:create"), true);
  assert.equal(canPerform("head-of-stores", "transaction:reverse"), true);
  assert.equal(canPerform("head-of-stores", "receipt:create"), true);
  assert.equal(canPerform("head-of-stores", "requisition:issue"), true);
  assert.equal(canPerform("head-of-stores", "return:review"), true);
  for (const action of ["item:create", "item:update", "stock:import", "receipt:create", "requisition:issue", "reorder:create", "reorder:deliver"] as const) {
    assert.equal(canPerform("storekeeper", action), true, `Storekeeper can ${action}`);
    assert.equal(canPerform("head-of-stores", action), true, `Head retains Storekeeper permission ${action}`);
  }
  for (const action of ["requisition:review", "purchase-request:create", "return:review", "survey:approve-disposal", "costing:reverse"] as const) {
    assert.equal(canPerform("storekeeper", action), false, `Storekeeper cannot ${action}`);
    assert.equal(canPerform("head-of-stores", action), true, `Head supervises ${action}`);
  }
  assert.equal(canPerform("director-finance", "costing:reverse"), false);
  assert.equal(canPerform("head-of-stores", "costing:reverse"), true);
  assert.equal(canPerform("internal-audit", "receipt:create"), false);
});

test("stock status priority respects zero stock and skips unset thresholds", () => {
  assert.equal(getStockStatus({ quantity: 0, minimumQuantity: 5, reorderLevel: 10, maximumQuantity: 20 }), "Out of Stock");
  assert.equal(getStockStatus({ quantity: 4, minimumQuantity: 5, reorderLevel: 10, maximumQuantity: 20 }), "Critical Low");
  assert.equal(getStockStatus({ quantity: 8, minimumQuantity: 5, reorderLevel: 10, maximumQuantity: 20 }), "Low Stock");
  assert.equal(getStockStatus({ quantity: 21, maximumQuantity: 20 }), "Overstocked");
  assert.equal(getStockStatus({ quantity: 1 }), "In Stock");
});
