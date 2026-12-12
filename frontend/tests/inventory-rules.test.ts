import assert from "node:assert/strict";
import test from "node:test";
import { calculateBalance, canPerform, canReviewDepartment } from "../src/lib/inventory-rules";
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

test("finance and audit roles have read access only", () => {
  const readOnlyRoles: UserRole[] = ["finance", "director-finance", "internal-audit"];
  const writeActions = ["item:create", "receipt:create", "requisition:issue", "survey:dispose", "transaction:reverse"] as const;
  for (const role of readOnlyRoles) for (const action of writeActions) assert.equal(canPerform(role, action), false, `${role} must not perform ${action}`);
});

test("operational roles can perform their assigned actions only", () => {
  assert.equal(canPerform("storekeeper", "receipt:create"), true);
  assert.equal(canPerform("department-user", "requisition:create"), true);
  assert.equal(canPerform("hod", "requisition:review"), true);
  assert.equal(canPerform("department-user", "requisition:review"), false);
  assert.equal(canPerform(undefined, "item:create"), false);
});

test("department approval permission is scoped to the reviewer's department", () => {
  assert.equal(canReviewDepartment("hod", "Computer Science", "Computer Science"), true);
  assert.equal(canReviewDepartment("hod", "Computer Science", "Business Administration"), false);
  assert.equal(canReviewDepartment("finance", "Computer Science", "Computer Science"), false);
});
