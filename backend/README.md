# HTU Stores and Inventory Management API

FastAPI, SQLAlchemy, Alembic and PostgreSQL backend for the HTU Stores and Inventory Management System. Backend code, migrations, tests and private file uploads live here.

## Local setup

1. Create a Python virtual environment and activate it.
2. Install packages with `pip install -r requirements.txt`.
3. Copy `.env.example` to `.env`. Set a PostgreSQL `DATABASE_URL`, a random `JWT_SECRET_KEY` with at least 32 characters, and a `SEED_PASSWORD` of at least 12 characters.
4. Create the PostgreSQL database named in `DATABASE_URL`.
5. Run `alembic upgrade head`.
6. Run `python -m seed` to create one development account for each role and sample inventory.
7. Start the API with `uvicorn app.main:app --reload`.

Swagger is at `http://localhost:8000/docs`; health is at `/health`. The frontend can use `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000`.

Seed accounts share the local `SEED_PASSWORD` value:

| Role | Email |
| --- | --- |
| Head of Stores | `head.of.stores@htu.edu.gh` |
| Storekeeper | `storekeeper@htu.edu.gh` |
| Requesting Unit | `requesting.unit@htu.edu.gh` |
| Finance Director | `director.finance@htu.edu.gh` |
| Auditor | `auditor@htu.edu.gh` |

Do not use a development seed password in a deployed environment.

## Implemented API areas

- Authentication: login, rotating refresh tokens, logout and current user. Passwords use Argon2; users cannot choose their role.
- Inventory: categories, catalog items, opening stock, balances and paginated item transaction history.
- Receipts: approved purchase requests, petty cash receipts, optional immediate issue, serial tracking and private PDF/image attachments under `UPLOAD_DIR`.
- Requisitions and issues: department-scoped submissions, Head of Stores review, stock-locked issues, vouchers and department receipt confirmation.
- Department returns: own-department submission, Stores review and serviceable/unserviceable classification.
- Board of Survey: recorded, under review, approved for disposal and disposed states. Disposal posts a stock ledger transaction.
- Dashboards, activity and reports: date-filtered summary, searchable audit events, paginated inventory movements and CSV export.

## Role boundaries

| Role | Server-side access |
| --- | --- |
| Head of Stores | Catalog/category administration, purchase requests, receipt and issue operations, requisition review, return classification, Board of Survey transitions, activity and reports |
| Storekeeper | Catalog and receipt operations, issue approved requisitions, receive serviceable returns, read Board of Survey records and reports |
| Requesting Unit | Submit requisitions and returns; list and confirm records belonging to its assigned department |
| Finance Director | Read inventory, receipts, dashboard and transaction exports; activity log access |
| Auditor | Read inventory, receipts, Board of Survey, dashboard, activity and transaction exports |

Every posted stock movement is stored as an inventory transaction. Issue and disposal paths lock the stock balance and reject quantities above available stock. Posted movements are not edited or deleted. Operational events append to `audit_events`.

## API conventions

Authenticated requests use `Authorization: Bearer <access_token>`. Lists accept `offset` and `limit`; limits are capped by the API. Money is stored as PostgreSQL `NUMERIC` and serialized as decimal strings. Uploads are private and are served through an authenticated attachment route.

- `POST /api/v1/auth/login`, `/auth/refresh`, `/auth/logout`; `GET /auth/me`
- `GET/POST /api/v1/categories`; `GET/POST/PATCH /api/v1/items`; `GET /items/{id}/transactions`
- `GET/POST /api/v1/purchase-requests`; `GET/POST /api/v1/receipts`; `GET /attachments/{id}`
- `GET/POST /api/v1/requisitions`; requisition `submit`, `review`, and `issue` actions; voucher `GET` and `confirm`
- `GET/POST /api/v1/returns`; return `review`; `GET /unserviceable`; `GET/POST /board-surveys`; survey `transition`
- `GET /api/v1/dashboard/summary`; `GET /activity-logs`; `GET /reports/inventory-transactions` and `.csv`

## Tests

Run from this directory:

```powershell
python -m pytest -q
```

The test suite uses SQLite in memory; production migrations target PostgreSQL.
