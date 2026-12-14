# HIMS frontend

HO Technical University Stores and Inventory Management System. This phase is a frontend-only Next.js 16 app with TypeScript. It uses browser demo authentication and a typed, in-memory inventory service. The `backend/` directory is intentionally empty. The interface implements five roles: Finance Director, Auditor (Internal Audit), Head of Stores, Storekeeper, and Requesting Unit (Department User). The separate Head of Department and general Finance roles have been removed.

## Run the app

```bash
cd frontend
npm install
npm run dev
```

Sign in with any valid email and a password of at least six characters, then choose a demo role. No credentials are sent to a server. Demo changes live in memory and reset when the browser page is refreshed.

```bash
npm run build
npm test
npm run lint
```

## Guided presentation data

The dashboard includes a role-specific presentation walkthrough. Seed data is set in `frontend/src/data/mock-data.ts` and demonstrates:

- Stationery, teaching materials, and IT accessories with transaction-derived stock and values.
- Normal and petty-cash receipts, with supplier, invoice, waybill, line values, and linked files.
- Department requisitions in submitted, approved, partly issued, and rejected states.
- Department issues, an overdue reorder, a delivered reorder, and Board of Survey records awaiting review.
- Audit activity with linked receipt, requisition, survey, and transaction evidence.

The seed represents a short scenario: check the low-stock markers and overdue reorder; trace a receipt and its references; follow Computer Science requisition `REQ-2026-018` or partly issued `REQ-2026-012`; review Board of Survey records; then switch to Finance or Internal Audit and inspect the report and evidence screens.

## Project layout

- `frontend/app/` — App Router pages and page-level styles.
- `frontend/components/` — auth provider/guard, navigation shell, notifications.
- `frontend/src/components/ui/` — reusable table, field, modal, status badge, toast, and demo guide.
- `frontend/src/data/mock-data.ts` — deterministic demo users and seed records.
- `frontend/src/types/domain.ts` — API-neutral domain entities.
- `frontend/src/lib/inventory-service.ts` — typed mock service adapter and in-memory state.
- `frontend/src/lib/inventory-rules.ts` — shared stock-balance and role-permission rules, independently unit tested.
- `frontend/tests/` — focused logic tests for quantity/value derivation and role permissions.
- `backend/` — reserved; no backend code is included.

## Service layer and backend replacement contract

Screens import `inventoryService` from `frontend/src/lib/inventory-service.ts`; they should not read the seed arrays or mutate state directly. Replace this object with an API adapter that keeps the method signatures and response shapes below, or update the screens to a single shared adapter. For writes, the current mock accepts an `actorId` to make the assumed signed-in actor explicit. A production server must derive the actor and role from its verified session instead of trusting a client-supplied ID.

### Core data shapes

Types live in `frontend/src/types/domain.ts`.

- `User`: `{ id, name, email, role, department? }`; roles are `storekeeper`, `department-user`, `head-of-stores`, `director-finance`, and `internal-audit`.
- `Category`: `{ id, name, description, active }`.
- `Item`: `{ id, sku, name, categoryId, unit, unitValue, createdAt, minimumQuantity?, reorderLevel?, maximumQuantity?, leadTimeDays?, tracksSerialNumbers? }`. The item stores catalog defaults and thresholds, not its live balance. The service returns cost fields only to the Finance Director.
- `Transaction`: `{ id, reference, type, status, itemId, quantity, unitValue, occurredAt, postedBy, attachmentIds, ... }`. Type is receipt, issue, disposal, return, adjustment, or reversal. Posted records are immutable; corrections append a reversal with a reason.
- `InventoryBalance`: `{ itemId, quantity, value }`. Both fields are calculated from posted transactions, including reversal entries. Do not accept a balance update endpoint or write quantity/value onto `Item`.
- `Receipt` / `ReceiptLine`: receipt header includes supplier, received date, invoice/waybill references, purchase type, attachments, optional department, and lines. Each line has `{ itemId, quantity, unitCost, value, serialNumbers }`; value is `quantity * unitCost`.
- `Requisition` / `RequisitionLine`: header includes requester, department, purpose, status, timestamps, attachments and optional rejection/review details. Lines include item, requested quantity, estimated unit value and optional approved/issued quantities.
- `IssueVoucher`: requisition, department, receiving officer, issuer, issue time and lines, each linked to its posted transaction.
- `Attachment`: `{ id, fileName, mimeType, sizeBytes, uploadedAt, documentType?, previewData? }`. `previewData` is a demo-only data URL. A backend should return a protected download/view URL and metadata, not base64 bytes in list responses.
- `ReorderRecord`: item, requested quantity/date, expected lead-time/delivery, delivered date and actor.
- `BoardSurveyRecord`: item, quantity, value, reason, condition, serials, evidence, lifecycle status, and append-only status history.

### Read operations

| Operation | Input | Response |
| --- | --- | --- |
| `getCatalog()` | none | `{ items: Item[], categories: Category[] }` |
| `getItems()` | none | `ItemListRecord[]`: item plus category name, derived quantity and derived stock value |
| `getItem(itemId)` | item ID | `{ item: ItemListRecord, transactions: Transaction[] }` or `null` |
| `getBalances()` | none | `InventoryBalance[]` calculated from posted movements |
| `getReceipts()` / `getReceipt(receiptId)` | optional receipt ID | `ReceiptListRecord[]`; detail includes enriched lines and linked transactions |
| `getMyRequisitions(requesterId)` | requester ID | that user's `RequisitionView[]` |
| `getApprovalQueue(department?)` | optional department | submitted requests as `RequisitionView[]` |
| `getIssueQueue()` | none | approved or partly issued `RequisitionView[]` |
| `getRequisition(requisitionId)` | request ID | enriched `RequisitionView` or `null` |
| `getIssueVoucher(voucherId)` / `getIssueVoucherReference(reference)` | voucher ID/reference | voucher with linked request reference (by ID) or `null` |
| `getIssueVouchersForRequisition(requisitionId)` | request ID | `{ id, reference, issuedAt, receivedAt? }[]`; Requesting Unit sees only its own vouchers |
| `getReorders()` | none | `ReorderView[]`, including expected/actual days and overdue flag |
| `getBoardSurveys()` / `getBoardSurvey(surveyId)` | optional survey ID | enriched `BoardSurveyView[]` or one view / `null` |
| `getDashboardSnapshot()` | none | item summaries, recent posted transactions, category valuation, open request count |
| `getReportsSnapshot()` | none | finance/audit snapshot containing items, receipts, requisitions, transactions, reorders, surveys, activities, documents, and Finance Director budget rows |
| `getNotifications(userId, role)` | actor ID and role | role-filtered `InAppNotification[]` |

### Write operations and validation

| Operation | Payload / actor | Behavior |
| --- | --- | --- |
| `createCategory({ name, description }, actorId)` | category fields | Storekeeper only; rejects duplicate names |
| `createItem(NewItemInput, actorId)` | catalog fields plus `openingQuantity` | Storekeeper only; creates an item and, if quantity is positive, a zero-valued opening receipt transaction. Finance Director enters its unit cost separately. |
| `updateItem(itemId, ItemInput, actorId)` | catalog fields | Storekeeper only; cannot change existing stock quantity/value |
| `createReceipt(ReceiptInput, actorId)` | supplier/date/references/type/lines/files and optional immediate department issue | Storekeeper only; requires an invoice or waybill number and uploaded document. Normal purchases must reference an approved purchase request; petty cash records quantities and budget department only. Stock quantity posts immediately with zero value while awaiting Finance Director costing. |
| `createRequisition({ requesterId, department, purpose, lines, status })` | request header and `{ itemId, quantity }[]` | Department User only; validates unique lines and positive whole quantities; estimates use current item unit value |
| `submitDraftRequisition(requisitionId, requesterId)` | request and owner | Department User only; only the owner's draft can be submitted |
| `reviewRequisition(requisitionId, { decision, approvedQuantities?, reason? }, reviewerId)` | approve/reject decision | Head of Stores only; quantities cannot exceed requested; rejection requires a reason |
| `issueRequisition(requisitionId, lineInputs, receivingOfficer, issuerId)` | per-line quantity/serials | Storekeeper only; checks approved remainder and current balance, then posts issue transactions and a printable voucher |
| `createReorderRequest({ itemId, quantity, requestedAt }, actorId)` / `markReorderDelivered(reorderId, date, actorId)` | reorder data | Storekeeper only; delivery cannot predate request or be recorded twice |
| `createBoardSurvey(payload, actorId)` | item, quantity, reason, condition, serials and files | Storekeeper only; checks available balance and serials, records current book value |
| `transitionBoardSurvey(surveyId, nextStatus, actorId, role)` | lifecycle transition | Storekeeper records/marks under review/disposes; Head of Stores approves disposal; disposal posts a transaction |
| `proposeTransactionReversal(transactionId, reason, actorId)` / `reviewReversalProposal(proposalId, decision, reviewerId)` | transaction, reason and approval | Storekeeper proposes; Head of Stores approves or rejects. Approval appends a linked reversal and never edits/deletes the original. |
| `confirmIssueVoucherReceipt(voucherId, requesterId)` | issued voucher and owner | Requesting Unit only; confirms its own full or partial issue voucher; duplicate and cross-unit confirmations are rejected |
| `recordReceiptCosts(receiptId, unitCosts, actorId)` / `recordOpeningStockCost(itemId, unitCost, actorId)` | unit costs | Finance Director only; records each cost once without changing quantities |
| `recordPettyCashAmount(receiptId, amount, actorId)` | petty cash amount | Finance Director only; records the amount for a Storekeeper-entered petty cash receipt |
| `reverseCostingEntry(receiptId, reason, actorId)` / `reverseOpeningStockCost(itemId, reason, actorId)` | cost record and reason | Finance Director only; appends an activity event and clears the cost entry so a corrected entry can be recorded |
| `createPurchaseRequest({ requestedBy, purpose, budgetDepartment, lines })` | budget department and requested quantities | Head of Stores only; contains no money values |
| `reviewPurchaseRequest(requestId, { decision, estimatedUnitCosts }, actorId)` | estimate for every line | Finance Director only; approval is rejected if the estimate exceeds the budget balance after spending and approved commitments |
| `getBudgetOverview()` / `setBudgetAllocation(...)` / `getUserAccounts()` / `createUserAccount(...)` / `setUserAccountActive(...)` | budget and account fields | Finance Director only; budget balance includes approved purchase commitments |
| `markNotificationRead(notificationId)` | notification ID | Marks a demo notification as read |

The UI hides controls by role, while the service repeats write permission checks and filters financial fields and invoice files from non-Finance-Director responses. The client-side role check is only a demo guard, not a security boundary. **The backend must enforce all role permissions and the full money and invoice access policy on every API response and document download.** Do not rely on hidden UI or client-side response filtering for security.

Normal receiving follows an approved purchase request, records quantities and required document metadata, and shows **Awaiting costing** until the Finance Director records unit costs. Petty cash receiving records quantities and the budget department; the Finance Director records its amount. Receipt and opening-stock costs can be reversed only by the Finance Director with a reason. Storekeepers propose stock reversals, the Head of Stores approves them, and Requesting Units confirm each issue voucher they receive. Report CSV generation removes money columns for every role other than the Finance Director; Auditor report print views show quantities only.

## Accessibility and responsive behavior

The app shell has a skip link, route-aware navigation state, keyboard focus indicators, scrollable mobile navigation, reduced-motion support, keyboard-dismissable modal with focus containment/restore, labelled inputs, and explicit loading/empty/error states on data screens. Data tables scroll horizontally on small screens. Validate representative pages at narrow mobile, tablet, and desktop widths before deployment.
