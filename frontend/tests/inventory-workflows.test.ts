import assert from "node:assert/strict";
import test from "node:test";
import { demoUsers } from "../src/data/mock-data";
import { buildRoleSafeCsv } from "../src/lib/csv-export";
import { inventoryService, setInventoryServiceRole } from "../src/lib/inventory-service";
import type { UserRole } from "../src/types/domain";

const roles: UserRole[] = ["director-finance", "internal-audit", "head-of-stores", "storekeeper", "department-user"];
const keyNames = new Set(["unitValue", "unitCost", "estimatedUnitValue", "estimatedUnitCost", "totalEstimate", "value", "stockValue", "totalValue", "disposedValue", "pettyCashAmount", "allocated", "spent", "remaining", "utilization", "committed", "available"]);
function moneyKeys(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(moneyKeys);
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, child]) => [...(keyNames.has(key) ? [key] : []), ...moneyKeys(child)]);
}

test("all five roles have the expected permissions and role-safe exports", () => {
  assert.deepEqual(new Set(demoUsers.map((user) => user.role)), new Set(roles));
  const raw = [{ item: "Paper", quantity: 2, unitValue: 20, value: 40, unit_value: 20, pettyCashAmount: 40, estimated_unit_cost: 12, total_estimate: 24, budgetRemaining: 500, actual_days: 7 }];
  for (const role of roles.filter((entry) => entry !== "director-finance")) {
    const csv = buildRoleSafeCsv(raw, role).csv.toLowerCase();
    assert.doesNotMatch(csv, /unitvalue|unit_value|pettycashamount|estimated_unit_cost|total_estimate|budgetremaining|value/);
    assert.match(csv, /quantity/);
    assert.match(csv, /actual_days/);
  }
  const financeCsv = buildRoleSafeCsv(raw, "director-finance").csv;
  assert.match(financeCsv, /unitValue/);
  assert.match(financeCsv, /40/);
});

test("seeded receipt costing states match normal and petty-cash costing rules", async () => {
  setInventoryServiceRole("director-finance", "USR-005");
  const normal = await inventoryService.getReceipt("RCT-001");
  const pettyCash = await inventoryService.getReceipt("RCT-002");
  assert.equal(normal?.costingStatus, "Costed");
  assert.equal(pettyCash?.costingStatus, "Costed");
  assert.equal(pettyCash?.totalValue, 2640);
  assert.equal(pettyCash?.lines[0].unitCost, 0);
});

test("requisition submission, quantity reduction, partial issue, receipt confirmation and no-negative-stock rule", async () => {
  const requesterId = "USR-002";
  const headId = "USR-003";
  const storekeeperId = "USR-001";
  setInventoryServiceRole("department-user", requesterId);
  const request = await inventoryService.createRequisition({ requesterId, department: "Computer Science", purpose: "Lab equipment replacement", status: "draft", lines: [{ itemId: "ITM-001", quantity: 3 }] });
  await inventoryService.submitDraftRequisition(request.id, requesterId);
  setInventoryServiceRole("head-of-stores", headId);
  await inventoryService.reviewRequisition(request.id, { decision: "approve", approvedQuantities: [2] }, headId);
  setInventoryServiceRole("storekeeper", storekeeperId);
  const firstVoucher = await inventoryService.issueRequisition(request.id, [{ quantity: 1, serialNumbers: [] }], "Kofi Asare", storekeeperId);
  assert.equal((await inventoryService.getItem("ITM-001"))?.item.quantity, 137);
  setInventoryServiceRole("department-user", requesterId);
  await inventoryService.confirmIssueVoucherReceipt(firstVoucher.id, requesterId);
  setInventoryServiceRole("storekeeper", storekeeperId);
  const secondVoucher = await inventoryService.issueRequisition(request.id, [{ quantity: 1, serialNumbers: [] }], "Kofi Asare", storekeeperId);
  setInventoryServiceRole("department-user", requesterId);
  await inventoryService.confirmIssueVoucherReceipt(secondVoucher.id, requesterId);
  assert.equal((await inventoryService.getIssueVoucher(firstVoucher.id))?.lines[0].quantity, 1);
  const updated = await inventoryService.getRequisition(request.id);
  assert.equal(updated?.status, "issued");
  assert.ok(updated?.receiptConfirmedAt);

  setInventoryServiceRole("department-user", requesterId);
  const rejectedRequest = await inventoryService.createRequisition({ requesterId, department: "Computer Science", purpose: "Replacement request with no details", status: "submitted", lines: [{ itemId: "ITM-002", quantity: 2 }] });
  setInventoryServiceRole("head-of-stores", headId);
  const rejection = await inventoryService.reviewRequisition(rejectedRequest.id, { decision: "reject", reason: "Provide the course justification." }, headId);
  assert.equal(rejection.status, "rejected");
  assert.equal(rejection.rejectionReason, "Provide the course justification.");

  const tooLarge = await inventoryService.createRequisition({ requesterId, department: "Computer Science", purpose: "Request more than stock", status: "submitted", lines: [{ itemId: "ITM-001", quantity: 1000 }] });
  setInventoryServiceRole("head-of-stores", headId);
  await inventoryService.reviewRequisition(tooLarge.id, { decision: "approve" }, headId);
  setInventoryServiceRole("storekeeper", storekeeperId);
  const before = (await inventoryService.getItem("ITM-001"))?.item.quantity;
  await assert.rejects(inventoryService.issueRequisition(tooLarge.id, [{ quantity: 1000, serialNumbers: [] }], "Kofi Asare", storekeeperId), /available stock/);
  assert.equal((await inventoryService.getItem("ITM-001"))?.item.quantity, before);
  setInventoryServiceRole("internal-audit", "USR-006");
  await assert.rejects(inventoryService.getIssueVoucher(firstVoucher.id));
});

test("approved inbound reversals cannot reduce stock below zero", async () => {
  const requesterId = "USR-002";
  const headId = "USR-003";
  const storekeeperId = "USR-001";
  setInventoryServiceRole("storekeeper", storekeeperId);
  await assert.rejects(inventoryService.createItem({ sku: "REV-NEGATIVE-FRACTION", name: "Invalid quantity item", categoryId: "CAT-001", unit: "each", unitValue: 0, openingQuantity: 1.5 }, storekeeperId), /non-negative whole number/);
  const item = await inventoryService.createItem({ sku: "REV-NEGATIVE-TEST", name: "Reversal guard item", categoryId: "CAT-001", unit: "each", unitValue: 0, openingQuantity: 2 }, storekeeperId);
  const opening = (await inventoryService.getItem(item.id))?.transactions.find((transaction) => transaction.reference === `OPEN-${item.sku}`);
  assert.ok(opening);

  setInventoryServiceRole("department-user", requesterId);
  const request = await inventoryService.createRequisition({ requesterId, department: "Computer Science", purpose: "Use reversal guard item", status: "submitted", lines: [{ itemId: item.id, quantity: 2 }] });
  setInventoryServiceRole("head-of-stores", headId);
  await inventoryService.reviewRequisition(request.id, { decision: "approve" }, headId);
  setInventoryServiceRole("storekeeper", storekeeperId);
  await inventoryService.issueRequisition(request.id, [{ quantity: 1, serialNumbers: [] }], "Kofi Asare", storekeeperId);
  const proposal = await inventoryService.proposeTransactionReversal(opening!.id, "Opening stock was recorded incorrectly", storekeeperId);

  setInventoryServiceRole("head-of-stores", headId);
  await assert.rejects(inventoryService.reviewReversalProposal(proposal.id, "approve", headId), /already left stock/);
  setInventoryServiceRole("storekeeper", storekeeperId);
  assert.equal((await inventoryService.getItem(item.id))?.item.quantity, 1);
});

test("purchase approval, budget reservation, receipt costing, petty cash, reversals, auditor privacy and invoice lock", async () => {
  const headId = "USR-003";
  const financeId = "USR-005";
  const storekeeperId = "USR-001";
  const auditorId = "USR-006";
  const fiscalYear = new Date().getFullYear();
  setInventoryServiceRole("head-of-stores", headId);
  const purchase = await inventoryService.createPurchaseRequest({ requestedBy: headId, purpose: "Restock stationery", budgetDepartment: "General Stores", lines: [{ itemId: "ITM-002", quantity: 2 }] });
  const overBudget = await inventoryService.createPurchaseRequest({ requestedBy: headId, purpose: "Over budget purchase test", budgetDepartment: "General Stores", lines: [{ itemId: "ITM-002", quantity: 1 }] });
  setInventoryServiceRole("director-finance", financeId);
  const budgetBefore = (await inventoryService.getBudgetOverview()).find((entry) => entry.department === "General Stores" && entry.fiscalYear === fiscalYear)!;
  await inventoryService.reviewPurchaseRequest(purchase.id, { decision: "approve", estimatedUnitCosts: [10] }, financeId);
  await assert.rejects(inventoryService.reviewPurchaseRequest(overBudget.id, { decision: "approve", estimatedUnitCosts: [1_000_000] }, financeId), /exceeds the available budget balance/);
  await inventoryService.reviewPurchaseRequest(overBudget.id, { decision: "reject" }, financeId);
  const budgetReserved = (await inventoryService.getBudgetOverview()).find((entry) => entry.department === "General Stores" && entry.fiscalYear === fiscalYear)!;
  assert.equal(budgetBefore.remaining - budgetReserved.remaining, 20);

  setInventoryServiceRole("storekeeper", storekeeperId);
  const beforeQuantity = (await inventoryService.getItem("ITM-002"))?.item.quantity ?? 0;
  const attachment = (documentType: "invoice" | "waybill", fileName: string) => ({ id: `local-${fileName}`, fileName, mimeType: "application/pdf", sizeBytes: 100, uploadedAt: new Date().toISOString(), documentType, previewData: "data:application/pdf;base64,AA==" });
  const receiptInput = { supplier: "Campus Supplies", receivedAt: new Date(Date.UTC(fiscalYear + 1, 0, 5)).toISOString(), purchaseOrder: purchase.reference, purchaseType: "normal" as const, invoiceNumber: "INV-TEST-01", waybillNumber: "WB-TEST-01", lines: [{ itemId: "ITM-002", quantity: 2, unitCost: 0, value: 0, serialNumbers: [] }], attachments: [attachment("invoice", "invoice.pdf"), attachment("waybill", "waybill.pdf")] };
  await assert.rejects(inventoryService.createReceipt({ ...receiptInput, lines: [...receiptInput.lines, ...receiptInput.lines] }, storekeeperId), /once per receipt/);
  await assert.rejects(inventoryService.createReceipt({ ...receiptInput, receivedAt: "not-a-date" }, storekeeperId), /valid receipt date/);
  const receipt = await inventoryService.createReceipt(receiptInput, storekeeperId);
  assert.equal((await inventoryService.getItem("ITM-002"))?.item.quantity, beforeQuantity + 2);
  assert.equal((await inventoryService.getReceipt(receipt.id))?.costingStatus, "Awaiting costing");

  setInventoryServiceRole("director-finance", financeId);
  await inventoryService.recordReceiptCosts(receipt.id, [12], financeId);
  const costedReceipt = await inventoryService.getReceipt(receipt.id);
  assert.equal(costedReceipt?.totalValue, 24);
  assert.equal(costedReceipt?.costingStatus, "Costed");
  const budgetAfterCosting = (await inventoryService.getBudgetOverview()).find((entry) => entry.department === "General Stores" && entry.fiscalYear === fiscalYear)!;
  assert.equal(budgetAfterCosting.spent, budgetReserved.spent + 24);
  await inventoryService.reverseCostingEntry(receipt.id, "Supplier price entered incorrectly", financeId);
  assert.equal((await inventoryService.getReceipt(receipt.id))?.costingStatus, "Awaiting costing");
  const budgetAfterCostReversal = (await inventoryService.getBudgetOverview()).find((entry) => entry.department === "General Stores" && entry.fiscalYear === fiscalYear)!;
  assert.equal(budgetAfterCostReversal.spent, budgetReserved.spent);

  setInventoryServiceRole("storekeeper", storekeeperId);
  const pettyBefore = (await inventoryService.getItem("ITM-002"))?.item.quantity ?? 0;
  const pettyReceipt = await inventoryService.createReceipt({ supplier: "Local shop", receivedAt: new Date().toISOString(), budgetDepartment: "General Stores", purchaseType: "petty-cash", invoiceNumber: "PETTY-TEST", waybillNumber: "WB-PETTY", issueImmediately: true, department: "Computer Science", lines: [{ itemId: "ITM-002", quantity: 1, unitCost: 0, value: 0, serialNumbers: [] }], attachments: [attachment("waybill", "petty-waybill.pdf")] }, storekeeperId);
  assert.equal((await inventoryService.getItem("ITM-002"))?.item.quantity, pettyBefore);
  setInventoryServiceRole("director-finance", financeId);
  await inventoryService.recordPettyCashAmount(pettyReceipt.id, 35, financeId);
  const costedPettyReceipt = await inventoryService.getReceipt(pettyReceipt.id);
  assert.equal(costedPettyReceipt?.pettyCashAmount, 35);
  assert.equal(costedPettyReceipt?.totalValue, 35);
  assert.equal(costedPettyReceipt?.lines[0].unitCost, 0);
  await inventoryService.reverseCostingEntry(pettyReceipt.id, "Petty cash amount was duplicated", financeId);

  setInventoryServiceRole("storekeeper", storekeeperId);
  const openingItem = await inventoryService.createItem({ sku: "OPEN-COST-TEST", name: "Opening cost test", categoryId: "CAT-001", unit: "each", unitValue: 0, openingQuantity: 4 }, storekeeperId);
  setInventoryServiceRole("director-finance", financeId);
  await inventoryService.recordOpeningStockCost(openingItem.id, 20, financeId);
  assert.equal((await inventoryService.getItem(openingItem.id))?.item.stockValue, 80);
  await inventoryService.reverseOpeningStockCost(openingItem.id, "Opening cost recorded incorrectly", financeId);
  assert.equal((await inventoryService.getItem(openingItem.id))?.item.stockValue, 0);

  setInventoryServiceRole("head-of-stores", headId);
  const proposal = (await inventoryService.getReversalProposals()).find((entry) => entry.id === "RVP-001");
  assert.ok(proposal);
  await inventoryService.reviewReversalProposal(proposal!.id, "approve", headId);

  setInventoryServiceRole("internal-audit", auditorId);
  const auditorReceipt = await inventoryService.getReceipt(receipt.id);
  assert.ok(auditorReceipt?.attachments.some((entry) => entry.documentType === "waybill"));
  assert.ok(!auditorReceipt?.attachments.some((entry) => entry.documentType === "invoice"));
  assert.equal(auditorReceipt?.invoiceNumber, "INV-TEST-01");
  const reports = await inventoryService.getReportsSnapshot();
  assert.ok(reports.activities.some((entry) => entry.event === "Receipt costing reversed"));
  assert.ok(reports.activities.some((entry) => entry.event === "Opening stock costing reversed"));
  assert.ok(reports.activities.some((entry) => entry.event === "Transaction reversed"));
  assert.ok(!reports.documents.some((entry) => entry.documentType === "invoice"));
  assert.deepEqual(moneyKeys(reports), []);
  assert.deepEqual(moneyKeys(await inventoryService.getBoardSurveys()), []);
  await assert.rejects(inventoryService.createItem({ sku: "AUDIT-NEW", name: "Audit item", categoryId: "CAT-001", unit: "each", unitValue: 1, openingQuantity: 1 }, auditorId));
  await assert.rejects(inventoryService.proposeTransactionReversal("TXN-001", "Audit role must stay read only", auditorId));
  await assert.rejects(inventoryService.transitionBoardSurvey("BSV-001", "under-review", auditorId, "internal-audit"));
});

test("service responses for non-finance roles omit financial fields", async () => {
  for (const role of roles.filter((entry) => entry !== "director-finance")) {
    const user = demoUsers.find((entry) => entry.role === role)!;
    setInventoryServiceRole(role, user.id);
    const results: unknown[] = [await inventoryService.getCatalog(), await inventoryService.getItems(), await inventoryService.getBalances(), await inventoryService.getDashboardSnapshot()];
    if (role !== "department-user") results.push(await inventoryService.getReceipts(), await inventoryService.getBoardSurveys());
    if (role === "head-of-stores") results.push(await inventoryService.getPurchaseRequests());
    if (role === "department-user") results.push(await inventoryService.getMyRequisitions(user.id));
    if (role === "internal-audit") results.push(await inventoryService.getReportsSnapshot());
    assert.deepEqual(moneyKeys(results), [], `${role} response must contain quantities and descriptions only`);
  }
});
