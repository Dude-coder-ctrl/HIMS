import assert from "node:assert/strict";
import test from "node:test";
import { demoUsers } from "../src/data/mock-data";
import { buildRoleSafeCsv } from "../src/lib/csv-export";
import { inventoryService, setInventoryServiceRole } from "../src/lib/inventory-service";
import { filterDashboardActivities, type DashboardActivity } from "../src/lib/dashboard-activity";
import type { UserRole } from "../src/types/domain";
import { buildExpenditureTimeline, expenditureForReceipt, financePeriodBounds, selectPeriodRecords, summarizeDepartmentIssues, summarizeMostIssued } from "../src/lib/finance-analytics";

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
  const storesUserId = "USR-001";
  setInventoryServiceRole("department-user", requesterId);
  const request = await inventoryService.createRequisition({ requesterId, department: "Computer Science", status: "draft", lines: [{ itemId: "ITM-001", quantity: 3, purpose: "Replace damaged lab stock" }] });
  assert.equal(request.lines[0].purpose, "Replace damaged lab stock");
  await inventoryService.submitDraftRequisition(request.id, requesterId);
  setInventoryServiceRole("head-of-stores", headId);
  await inventoryService.reviewRequisition(request.id, { decision: "approve", approvedQuantities: [2] }, headId);
  setInventoryServiceRole("head-of-stores", storesUserId);
  const firstVoucher = await inventoryService.issueRequisition(request.id, [{ quantity: 1, serialNumbers: [] }], "Kofi Asare", storesUserId);
  assert.equal((await inventoryService.getRequisition(request.id))?.lines[0].purpose, "Replace damaged lab stock");
  assert.equal((await inventoryService.getItem("ITM-001"))?.item.quantity, 137);
  setInventoryServiceRole("department-user", requesterId);
  await inventoryService.confirmIssueVoucherReceipt(firstVoucher.id, requesterId);
  setInventoryServiceRole("head-of-stores", storesUserId);
  const secondVoucher = await inventoryService.issueRequisition(request.id, [{ quantity: 1, serialNumbers: [] }], "Kofi Asare", storesUserId);
  setInventoryServiceRole("department-user", requesterId);
  await inventoryService.confirmIssueVoucherReceipt(secondVoucher.id, requesterId);
  assert.equal((await inventoryService.getIssueVoucher(firstVoucher.id))?.lines[0].quantity, 1);
  const updated = await inventoryService.getRequisition(request.id);
  assert.equal(updated?.status, "issued");
  assert.ok(updated?.receiptConfirmedAt);

  setInventoryServiceRole("department-user", requesterId);
  const rejectedRequest = await inventoryService.createRequisition({ requesterId, department: "Computer Science", status: "submitted", lines: [{ itemId: "ITM-002", quantity: 2, purpose: "Provide markers for class exercises" }] });
  setInventoryServiceRole("head-of-stores", headId);
  const rejection = await inventoryService.reviewRequisition(rejectedRequest.id, { decision: "reject", reason: "Provide the course justification." }, headId);
  assert.equal(rejection.status, "rejected");
  assert.equal(rejection.rejectionReason, "Provide the course justification.");

  setInventoryServiceRole("department-user", requesterId);
  const tooLarge = await inventoryService.createRequisition({ requesterId, department: "Computer Science", status: "submitted", lines: [{ itemId: "ITM-001", quantity: 1000, purpose: "Supply the lab practical" }] });
  setInventoryServiceRole("head-of-stores", headId);
  await inventoryService.reviewRequisition(tooLarge.id, { decision: "approve" }, headId);
  setInventoryServiceRole("head-of-stores", storesUserId);
  const before = (await inventoryService.getItem("ITM-001"))?.item.quantity;
  await assert.rejects(inventoryService.issueRequisition(tooLarge.id, [{ quantity: 1000, serialNumbers: [] }], "Kofi Asare", storesUserId), /available stock/);
  assert.equal((await inventoryService.getItem("ITM-001"))?.item.quantity, before);
  setInventoryServiceRole("internal-audit", "USR-006");
  await assert.rejects(inventoryService.getIssueVoucher(firstVoucher.id));
});

test("approved inbound reversals cannot reduce stock below zero", async () => {
  const requesterId = "USR-002";
  const headId = "USR-003";
  const storesUserId = "USR-001";
  setInventoryServiceRole("head-of-stores", storesUserId);
  await assert.rejects(inventoryService.createItem({ sku: "REV-NEGATIVE-FRACTION", name: "Invalid quantity item", categoryId: "CAT-001", unit: "each", unitValue: 0, openingQuantity: 1.5 }, storesUserId), /non-negative whole number/);
  const item = await inventoryService.createItem({ sku: "REV-NEGATIVE-TEST", name: "Reversal guard item", categoryId: "CAT-001", unit: "each", unitValue: 0, openingQuantity: 2 }, storesUserId);
  const opening = (await inventoryService.getItem(item.id))?.transactions.find((transaction) => transaction.reference === `OPEN-${item.sku}`);
  assert.ok(opening);

  setInventoryServiceRole("department-user", requesterId);
  const request = await inventoryService.createRequisition({ requesterId, department: "Computer Science", status: "submitted", lines: [{ itemId: item.id, quantity: 2, purpose: "Test the reversal guard item" }] });
  setInventoryServiceRole("head-of-stores", headId);
  await inventoryService.reviewRequisition(request.id, { decision: "approve" }, headId);
  setInventoryServiceRole("head-of-stores", storesUserId);
  await inventoryService.issueRequisition(request.id, [{ quantity: 1, serialNumbers: [] }], "Kofi Asare", storesUserId);
  const proposal = await inventoryService.proposeTransactionReversal(opening!.id, "Opening stock was recorded incorrectly", storesUserId);

  setInventoryServiceRole("head-of-stores", headId);
  await assert.rejects(inventoryService.reviewReversalProposal(proposal.id, "approve", headId), /already left stock/);
  setInventoryServiceRole("head-of-stores", storesUserId);
  assert.equal((await inventoryService.getItem(item.id))?.item.quantity, 1);
});

test("Head of Stores purchase approval, expenditure entry, reversals and auditor privacy", async () => {
  const headId = "USR-003";
  const directorId = "USR-005";
  const storesUserId = "USR-001";
  const auditorId = "USR-006";
  const fiscalYear = new Date().getFullYear();
  setInventoryServiceRole("head-of-stores", headId);
  const purchase = await inventoryService.createPurchaseRequest({ requestedBy: headId, purpose: "Restock stationery", lines: [{ itemId: "ITM-002", quantity: 2 }] });
  assert.equal(purchase.status, "approved");
  setInventoryServiceRole("director-finance", directorId);
  await assert.rejects(inventoryService.reviewPurchaseRequest(purchase.id, { decision: "approve" }, directorId), /Finance finalisation is retired/);

  setInventoryServiceRole("head-of-stores", storesUserId);
  const beforeQuantity = (await inventoryService.getItem("ITM-002"))?.item.quantity ?? 0;
  const attachment = (documentType: "invoice" | "waybill", fileName: string) => ({ id: `local-${fileName}`, fileName, mimeType: "application/pdf", sizeBytes: 100, uploadedAt: new Date().toISOString(), documentType, previewData: "data:application/pdf;base64,AA==" });
  const receiptInput = { supplier: "Campus Supplies", receivedAt: new Date(Date.UTC(fiscalYear + 1, 0, 5)).toISOString(), purchaseOrder: purchase.reference, purchaseType: "normal" as const, invoiceNumber: "INV-TEST-01", waybillNumber: "WB-TEST-01", lines: [{ itemId: "ITM-002", quantity: 2, unitCost: 0, value: 0, serialNumbers: [] }], attachments: [attachment("invoice", "invoice.pdf"), attachment("waybill", "waybill.pdf")] };
  await assert.rejects(inventoryService.createReceipt({ ...receiptInput, lines: [...receiptInput.lines, ...receiptInput.lines] }, storesUserId), /once per receipt/);
  await assert.rejects(inventoryService.createReceipt({ ...receiptInput, receivedAt: "not-a-date" }, storesUserId), /valid receipt date/);
  const receipt = await inventoryService.createReceipt(receiptInput, storesUserId);
  assert.equal((await inventoryService.getItem("ITM-002"))?.item.quantity, beforeQuantity + 2);
  assert.equal((await inventoryService.getReceipt(receipt.id))?.costingStatus, "Awaiting costing");

  setInventoryServiceRole("head-of-stores", storesUserId);
  await inventoryService.recordReceiptCosts(receipt.id, [12], storesUserId);
  setInventoryServiceRole("director-finance", directorId);
  const costedReceipt = await inventoryService.getReceipt(receipt.id);
  assert.equal(costedReceipt?.totalValue, 24);
  assert.equal(costedReceipt?.costingStatus, "Costed");
  setInventoryServiceRole("head-of-stores", storesUserId);
  await inventoryService.reverseCostingEntry(receipt.id, "Supplier price entered incorrectly", storesUserId);
  assert.equal((await inventoryService.getReceipt(receipt.id))?.costingStatus, "Awaiting costing");

  setInventoryServiceRole("head-of-stores", storesUserId);
  const pettyBefore = (await inventoryService.getItem("ITM-002"))?.item.quantity ?? 0;
  const pettyReceipt = await inventoryService.createReceipt({ supplier: "Local shop", receivedAt: new Date().toISOString(), purchaseType: "petty-cash", invoiceNumber: "PETTY-TEST", waybillNumber: "WB-PETTY", issueImmediately: true, department: "Computer Science", lines: [{ itemId: "ITM-002", quantity: 1, unitCost: 0, value: 0, serialNumbers: [] }], attachments: [attachment("waybill", "petty-waybill.pdf")] }, storesUserId);
  assert.equal((await inventoryService.getItem("ITM-002"))?.item.quantity, pettyBefore);
  setInventoryServiceRole("head-of-stores", storesUserId);
  await inventoryService.recordPettyCashAmount(pettyReceipt.id, 35, storesUserId);
  setInventoryServiceRole("director-finance", directorId);
  const costedPettyReceipt = await inventoryService.getReceipt(pettyReceipt.id);
  assert.equal(costedPettyReceipt?.pettyCashAmount, 35);
  assert.equal(costedPettyReceipt?.totalValue, 35);
  assert.equal(costedPettyReceipt?.lines[0].unitCost, 0);
  setInventoryServiceRole("head-of-stores", storesUserId);
  await inventoryService.reverseCostingEntry(pettyReceipt.id, "Petty cash amount was duplicated", storesUserId);

  setInventoryServiceRole("head-of-stores", storesUserId);
  const openingItem = await inventoryService.createItem({ sku: "OPEN-COST-TEST", name: "Opening cost test", categoryId: "CAT-001", unit: "each", unitValue: 0, openingQuantity: 4 }, storesUserId);
  setInventoryServiceRole("head-of-stores", storesUserId);
  await inventoryService.recordOpeningStockCost(openingItem.id, 20, storesUserId);
  setInventoryServiceRole("director-finance", directorId);
  assert.equal((await inventoryService.getItem(openingItem.id))?.item.stockValue, 80);
  setInventoryServiceRole("head-of-stores", storesUserId);
  await inventoryService.reverseOpeningStockCost(openingItem.id, "Opening cost recorded incorrectly", storesUserId);
  setInventoryServiceRole("director-finance", directorId);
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
    if (["storekeeper", "head-of-stores", "internal-audit"].includes(role)) results.push(await inventoryService.getReceipts());
    if (["head-of-stores", "internal-audit"].includes(role)) results.push(await inventoryService.getBoardSurveys());
    if (role === "head-of-stores") results.push(await inventoryService.getPurchaseRequests());
    if (role === "department-user") results.push(await inventoryService.getMyRequisitions(user.id));
    if (role === "internal-audit") results.push(await inventoryService.getReportsSnapshot());
    assert.deepEqual(moneyKeys(results), [], `${role} response must contain quantities and descriptions only`);
  }
});

test("Head of Stores and Audit get quantity-only dashboard analytics while Finance keeps expenditure analytics", async () => {
  for (const [role, id] of [["head-of-stores", "USR-001"], ["internal-audit", "USR-006"]] as const) {
    setInventoryServiceRole(role, id);
    const analytics = await inventoryService.getOperationalDashboardAnalyticsSnapshot();
    assert.ok(analytics.receipts.length > 0);
    assert.ok(analytics.transactions.some((transaction) => transaction.type === "issue"));
    assert.deepEqual(moneyKeys(analytics), []);
  }
  setInventoryServiceRole("director-finance", "USR-005");
  assert.ok((await inventoryService.getDashboardAnalyticsSnapshot()).receipts.length > 0);
  setInventoryServiceRole("storekeeper", "USR-004");
  await assert.rejects(inventoryService.getOperationalDashboardAnalyticsSnapshot(), /not available for this role/);
});

test("Finance Director period analytics reconcile with the selected underlying records", async () => {
  setInventoryServiceRole("director-finance", "USR-005");
  const reports = await inventoryService.getReportsSnapshot();
  const seedYear = Number(reports.receipts[0].receivedAt.slice(0, 4));
  const bounds = financePeriodBounds("year", seedYear, 1, 1, "", "");
  assert.deepEqual(financePeriodBounds("quarter", 2024, 1, 1, "", ""), { from: "2024-01-01", to: "2024-03-31" });
  assert.deepEqual(financePeriodBounds("month", 2024, 2, 1, "", ""), { from: "2024-02-01", to: "2024-02-29" });
  const receipts = selectPeriodRecords(reports.receipts, bounds, "receivedAt");
  const issues = selectPeriodRecords(reports.transactions.filter((entry) => entry.type === "issue"), bounds);
  const total = receipts.reduce((sum, receipt) => sum + expenditureForReceipt(receipt), 0);
  const chartTotal = buildExpenditureTimeline(reports.receipts, bounds, "year").reduce((sum, point) => sum + point.expenditure, 0);
  const departmentTotal = summarizeDepartmentIssues(issues).reduce((sum, entry) => sum + entry.value, 0);
  const issuedValue = issues.reduce((sum, transaction) => sum + transaction.quantity * transaction.unitValue, 0);
  assert.equal(bounds.from, `${seedYear}-01-01`);
  assert.equal(total, chartTotal);
  assert.equal(departmentTotal, issuedValue);
  assert.equal(summarizeMostIssued(issues).reduce((sum, entry) => sum + entry.quantity, 0), issues.reduce((sum, transaction) => sum + transaction.quantity, 0));
  assert.deepEqual(selectPeriodRecords(reports.receipts, { from: "2099-01-01", to: "2099-01-31" }, "receivedAt"), []);
  assert.deepEqual(selectPeriodRecords(reports.receipts, { from: "2099-02-01", to: "2099-01-01" }, "receivedAt"), []);
});

test("complete role workflow covers enrolment, upload, request, issue, return, survey and read-only dashboards", async () => {
  const headId = "USR-001";
  const directorId = "USR-005";
  const auditorId = "USR-006";
  setInventoryServiceRole("head-of-stores", headId);
  const departmentUser = await inventoryService.createUserAccount({ name: "Phase Four Requester", email: `phase-four-${Date.now()}@htu.edu.gh`, role: "department-user", department: "Applied Science" }, headId);
  await assert.rejects(inventoryService.createUserAccount({ name: "Too Much Access", email: `phase-four-denied-${Date.now()}@htu.edu.gh`, role: "director-finance" }, headId), /only grant Storekeeper or Requesting Unit/);

  const opening = { rowNumber: 2, stockNo: `PH4-${Date.now()}`, article: "Phase four sample material", unit: "each", quantity: 10, unitValue: undefined, totalValue: undefined, minimumStock: 2, stockTakingDate: new Date().toISOString().slice(0, 10) };
  const imported = await inventoryService.importOpeningStock([opening], headId);
  const importedItem = imported.items[0];
  assert.equal((await inventoryService.getItem(importedItem.id))?.item.quantity, 10);
  assert.ok((await inventoryService.getDashboardSnapshot()).items.some((item) => item.id === importedItem.id));
  await assert.rejects(inventoryService.importOpeningStock([{ ...opening, stockNo: `DENY-${Date.now()}` }], directorId), /current role cannot/);

  setInventoryServiceRole("department-user", departmentUser.id);
  const dashboard = await inventoryService.getDashboardSnapshot();
  assert.ok(dashboard.items.length > 0);
  const requisition = await inventoryService.createRequisition({ requesterId: departmentUser.id, department: "Applied Science", status: "submitted", lines: [{ itemId: importedItem.id, quantity: 2, purpose: "Use in the Applied Science laboratory" }] });
  setInventoryServiceRole("head-of-stores", headId);
  await inventoryService.reviewRequisition(requisition.id, { decision: "approve" }, headId);
  const voucher = await inventoryService.issueRequisition(requisition.id, [{ quantity: 2, serialNumbers: [] }], "Phase Four Requester", headId);
  assert.equal((await inventoryService.getItem(importedItem.id))?.item.quantity, 8);
  setInventoryServiceRole("department-user", departmentUser.id);
  await inventoryService.confirmIssueVoucherReceipt(voucher.id, departmentUser.id);
  const returned = await inventoryService.createDepartmentReturn({ department: "Applied Science", lines: [
    { itemId: importedItem.id, quantity: 1, classification: "serviceable", reason: "Unused material returned" },
    { itemId: "ITM-001", quantity: 1, classification: "unserviceable", reason: "Item damaged during use" },
  ] }, departmentUser.id);
  setInventoryServiceRole("head-of-stores", headId);
  await inventoryService.reviewDepartmentReturn(returned.id, returned.lines[0].id, "approve", "serviceable", headId);
  const approvedUnserviceable = await inventoryService.reviewDepartmentReturn(returned.id, returned.lines[1].id, "approve", "unserviceable", headId);
  assert.equal((await inventoryService.getItem(importedItem.id))?.item.quantity, 9);
  assert.ok(approvedUnserviceable.lines[1].unserviceableRecordId);
  const unserviceableId = approvedUnserviceable.lines[1].unserviceableRecordId!;
  const beforeSaleUsable = (await inventoryService.getItem("ITM-001"))?.item.quantity;
  await assert.rejects(inventoryService.createBoardSurvey({ unserviceableRecordId: "missing-serviceable-entry", quantity: 1, reason: "Sale listing", serialNumbers: [], attachments: [] }, headId), /approved item from the unserviceable register/);
  const survey = await inventoryService.createBoardSurvey({ unserviceableRecordId: unserviceableId, quantity: 1, reason: "Approved unserviceable item for sale", serialNumbers: [], attachments: [] }, headId);
  assert.equal(survey.originDepartment, "Applied Science");
  setInventoryServiceRole("director-finance", directorId);
  await assert.rejects(inventoryService.transitionBoardSurvey(survey.id, "under-review", directorId, "director-finance"), /current role cannot/);
  setInventoryServiceRole("head-of-stores", headId);
  await inventoryService.transitionBoardSurvey(survey.id, "under-review", headId, "head-of-stores");
  await inventoryService.transitionBoardSurvey(survey.id, "approved-for-disposal", headId, "head-of-stores");
  const disposed = await inventoryService.transitionBoardSurvey(survey.id, "disposed", headId, "head-of-stores");
  assert.equal(disposed.status, "disposed");
  assert.equal(disposed.originDepartment, "Applied Science");
  assert.ok(disposed.disposedAt && disposed.disposedBy);
  assert.equal((await inventoryService.getItem("ITM-001"))?.item.quantity, beforeSaleUsable);
  assert.equal((await inventoryService.getUnserviceableRegister()).find((entry) => entry.id === unserviceableId)?.disposedQuantity, 1);

  await inventoryService.setUserAccountActive(departmentUser.id, false, headId);
  setInventoryServiceRole("department-user", departmentUser.id);
  await assert.rejects(inventoryService.createDepartmentReturn({ department: "Applied Science", lines: [{ itemId: importedItem.id, quantity: 1, classification: "serviceable", reason: "Disabled account" }] }, departmentUser.id), /current role cannot/);
  for (const [role, userId] of [["director-finance", directorId], ["internal-audit", auditorId]] as const) {
    setInventoryServiceRole(role, userId);
    assert.ok((await inventoryService.getDashboardSnapshot()).items.length > 0);
    assert.ok((await inventoryService.getReportsSnapshot()).transactions.length > 0);
    await assert.rejects(inventoryService.createItem({ sku: `READONLY-${role}`, name: "Cannot write", categoryId: "CAT-001", unit: "each", unitValue: 0, openingQuantity: 0 }, userId));
    await assert.rejects(inventoryService.recordHeldUnserviceable({ itemId: "ITM-001", quantity: 1, reason: "Cannot modify" }, userId));
  }
});

test("dashboard activity filtering scopes roles, searches, date filters and paginates", async () => {
  const records: DashboardActivity[] = [
    { id: "store-1", occurredAt: "2026-12-12T10:00:00Z", description: "Stock received", actor: "Ama Mensah", category: "Inventory", reference: "GRN-001", scopes: ["director-finance", "head-of-stores"] },
    { id: "finance-1", occurredAt: "2026-12-11T10:00:00Z", description: "Financial costing recorded", actor: "Finance Director", category: "Financial", reference: "RCT-001", scopes: ["director-finance"] },
    { id: "store-2", occurredAt: "2026-12-10T10:00:00Z", description: "Purchase request submitted", actor: "Ama Mensah", category: "Procurement", reference: "PR-002", scopes: ["director-finance", "head-of-stores"] },
  ];
  const stores = filterDashboardActivities(records, "head-of-stores", { pageSize: 1 });
  assert.equal(stores.total, 2);
  assert.equal(stores.activities[0].id, "store-1");
  assert.equal(stores.totalPages, 2);
  assert.equal(filterDashboardActivities(records, "head-of-stores", { category: "Financial" }).total, 0);
  const financeSearch = filterDashboardActivities(records, "director-finance", { search: "finance director", dateFrom: "2026-12-11", dateTo: "2026-12-12" });
  assert.equal(financeSearch.total, 1);
  assert.equal(financeSearch.activities[0].id, "finance-1");
  assert.equal(filterDashboardActivities(records, "storekeeper").total, 0);

  setInventoryServiceRole("director-finance", "USR-005");
  const financeFeed = await inventoryService.getDashboardActivity({ pageSize: 5 });
  assert.ok(financeFeed.activities.length > 0 && financeFeed.activities.length <= 5);
  setInventoryServiceRole("head-of-stores", "USR-001");
  const recent = await inventoryService.getDashboardActivity({ pageSize: 5 });
  assert.ok(recent.activities.length <= 5);
  assert.ok(recent.activities.every((entry, index) => index === 0 || recent.activities[index - 1].occurredAt >= entry.occurredAt));
  setInventoryServiceRole("storekeeper", "USR-004");
  await assert.rejects(inventoryService.getDashboardActivity(), /not available for this demo role/);
  setInventoryServiceRole("head-of-stores", "USR-001");
});
