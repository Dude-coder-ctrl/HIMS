# HTU IMS frontend

HO Technical University Stores and Inventory Management System. This is a frontend-only Next.js 16 demo with browser authentication and typed, in-memory data. The `backend/` directory is empty; no database schema or server API is included. The four demo roles are Head of Stores, Requesting Unit, Finance Director, and Auditor.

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

## Phase 1 behavior

- Head of Stores holds the former Storekeeper operations and Head of Stores approvals. Staff account management is limited to Requesting Unit or Head of Stores access.
- Finance Director and Auditor views are read-only. Finance reporting retains expenditure and inventory valuation; budget controls and the Audit report have been retired.
- Head of Stores approves purchase requests when they are submitted. Legacy requests marked as awaiting Finance are promoted to approved in the demo session, so receiving can proceed.
- The former Reorder Tracking screen is named **Request Tracking** in navigation, headings and notifications.
- Existing seed records remain in `frontend/src/data/mock-data.ts`; role normalization and legacy request handling do not delete records.

## Phase 2 behavior

- Head of Stores can download Excel templates for opening stock and past transactions from **Inventory → Import records**.
- Uploads are checked and previewed before import. Invalid rows block confirmation; transaction imports require an opening stock baseline and reconcile every supplied balance.
- Opening stock can be imported without costs. Unit values can be entered later through the opening stock costing workflow; Excel calculates Total Value when quantity and unit value are present.
- Item details include a printable digital tally card with dated receipts, issues, balances, officer initials, voucher references, and uploaded transaction notes.
- The Excel reader and writer are browser-side and dependency-free. Like the rest of the demo, imported records are in-memory and reset on refresh; production persistence requires a backend.

## Phase 3 behavior

- Department users submit item return lines with a serviceable/unserviceable classification, quantity, and reason. Head of Stores inspects each line, can correct its classification, and approves or rejects it.
- Approved serviceable returns post back into usable stock. Approved unserviceable returns are registered separately and do not increase usable stock.
- Head of Stores can transfer existing unserviceable stock out of usable balances into the register with Central Stores as origin.
- Board of Survey entries can only be created from an approved unserviceable register balance. Surveyed quantities are reserved from that register; sale/disposal updates the register and retains the originating department, record dates, approver, and status trail.
- Older seeded Board of Survey records remain visible, but records without an approved register source cannot be advanced into sale/disposal.

## Project layout

- `frontend/app/` — App Router pages and page-level styles.
- `frontend/components/` — auth provider/guard, navigation shell, notifications.
- `frontend/src/data/mock-data.ts` — deterministic demo users and seed records.
- `frontend/src/types/domain.ts` — domain entities and role types.
- `frontend/src/lib/inventory-service.ts` — in-memory service and demo permission checks.
- `frontend/src/lib/inventory-rules.ts` — stock calculations and role permission matrix.
- `frontend/tests/` — focused logic and workflow tests.
- `backend/` — reserved; no backend code is included.

The service checks roles and the current demo actor before writes, and the interface hides unavailable actions. These checks improve demo behavior but do not create a server security boundary: the browser owns both the session and service state. A production deployment needs authenticated server sessions and the same authorization rules on every API operation, including staff management and document access.
