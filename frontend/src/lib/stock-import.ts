import { excelDateToIso, type SheetRow } from "./xlsx-lite";

export const openingStockHeaders = ["Stock No.", "Article", "Unit", "Quantity", "Unit Value", "Total Value", "Minimum Stock", "Stock-taking Date"];
export const pastTransactionHeaders = ["Stock No.", "Date", "Receipt or Issue Voucher No.", "From Whom Received or To Whom Issued", "Purpose", "Receipts", "Issues", "Balance", "Invoice or Voucher Notes"];

export type ImportIssue = { rowNumber: number; message: string };
export type OpeningStockRow = { rowNumber: number; stockNo: string; article: string; unit: string; quantity: number; unitValue?: number; totalValue?: number; minimumStock: number; stockTakingDate: string };
export type PastTransactionRow = { rowNumber: number; stockNo: string; date: string; voucherNumber: string; counterparty: string; purpose: string; receipts: number; issues: number; balance: number; notes: string };
export type ValidationResult<T> = { rows: T[]; issues: ImportIssue[] };

function normalized(value: string) { return value.trim().toLocaleLowerCase().replace(/^\ufeff/, ""); }
function numberValue(value: string) { const cleaned = value.trim().replaceAll(",", ""); return cleaned === "" ? undefined : Number(cleaned); }
function isValidDate(value: string) { return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)); }

export function validateHeaders(header: string[], expected: string[]): string | null {
  const actual = header.map(normalized);
  if (actual.length !== expected.length || expected.some((name, index) => actual[index] !== normalized(name))) return `Expected these columns in order: ${expected.join(", ")}.`;
  return null;
}

export function validateOpeningRows(sheet: SheetRow[]): ValidationResult<OpeningStockRow> {
  const issues: ImportIssue[] = [];
  const rows: OpeningStockRow[] = [];
  const seen = new Map<string, number>();
  for (const source of sheet.slice(1)) {
    const cells = [...source.cells];
    if (cells.every((cell) => !cell.trim())) continue;
    const [stockNo = "", article = "", unit = "", rawQuantity = "", rawUnitValue = "", rawTotalValue = "", rawMinimum = "", rawDate = ""] = cells;
    const rowIssues: string[] = [];
    const key = normalized(stockNo);
    const quantity = numberValue(rawQuantity);
    const unitValue = numberValue(rawUnitValue);
    const totalValue = numberValue(rawTotalValue);
    const minimumStock = numberValue(rawMinimum);
    const stockTakingDate = excelDateToIso(rawDate);
    if (!stockNo.trim()) rowIssues.push("Stock No. is required.");
    if (!article.trim()) rowIssues.push("Article is required.");
    if (!unit.trim()) rowIssues.push("Unit is required.");
    if (quantity === undefined || !Number.isFinite(quantity)) rowIssues.push("Quantity is required and must be numeric.");
    else if (quantity < 0) rowIssues.push("Quantity cannot be negative.");
    if (unitValue !== undefined && (!Number.isFinite(unitValue) || unitValue < 0)) rowIssues.push("Unit Value must be zero or greater.");
    if (totalValue !== undefined && (!Number.isFinite(totalValue) || totalValue < 0)) rowIssues.push("Total Value must be zero or greater.");
    if (unitValue === undefined && totalValue !== undefined) rowIssues.push("Total Value is calculated; leave it blank until Unit Value is entered.");
    if (quantity !== undefined && unitValue !== undefined && totalValue !== undefined && Math.abs(totalValue - quantity * unitValue) > 0.01) rowIssues.push("Total Value does not equal Quantity × Unit Value.");
    if (minimumStock === undefined || !Number.isFinite(minimumStock)) rowIssues.push("Minimum Stock is required and must be numeric.");
    else if (minimumStock < 0) rowIssues.push("Minimum Stock cannot be negative.");
    if (!isValidDate(stockTakingDate)) rowIssues.push("Stock-taking Date is required and must be a valid date.");
    if (key && seen.has(key)) rowIssues.push(`Duplicate Stock No. also appears on row ${seen.get(key)}.`);
    if (key && !seen.has(key)) seen.set(key, source.rowNumber);
    rowIssues.forEach((message) => issues.push({ rowNumber: source.rowNumber, message }));
    if (!rowIssues.length) rows.push({ rowNumber: source.rowNumber, stockNo: stockNo.trim(), article: article.trim(), unit: unit.trim(), quantity: quantity!, unitValue, totalValue, minimumStock: minimumStock!, stockTakingDate });
  }
  if (!rows.length && issues.length === 0) issues.push({ rowNumber: 0, message: "The worksheet contains no stock rows." });
  return { rows, issues };
}

export function validatePastTransactionRows(sheet: SheetRow[], openingBalances: Map<string, { quantity: number; date: string }>): ValidationResult<PastTransactionRow> {
  const issues: ImportIssue[] = [];
  const parsed: PastTransactionRow[] = [];
  const seenReferences = new Map<string, number>();
  for (const source of sheet.slice(1)) {
    const cells = [...source.cells];
    if (cells.every((cell) => !cell.trim())) continue;
    const [stockNo = "", rawDate = "", voucherNumber = "", counterparty = "", purpose = "", rawReceipts = "", rawIssues = "", rawBalance = "", notes = ""] = cells;
    const rowIssues: string[] = [];
    const receipts = numberValue(rawReceipts);
    const issuesQty = numberValue(rawIssues);
    const balance = numberValue(rawBalance);
    const date = excelDateToIso(rawDate);
    const key = normalized(stockNo);
    const referenceKey = `${key}:${normalized(voucherNumber)}`;
    if (!stockNo.trim()) rowIssues.push("Stock No. is required.");
    if (!isValidDate(date)) rowIssues.push("Date is required and must be a valid date.");
    if (!voucherNumber.trim()) rowIssues.push("Receipt or Issue Voucher No. is required.");
    if (!counterparty.trim()) rowIssues.push("From Whom Received or To Whom Issued is required.");
    if (!purpose.trim()) rowIssues.push("Purpose is required.");
    if (receipts === undefined || !Number.isFinite(receipts) || issuesQty === undefined || !Number.isFinite(issuesQty)) rowIssues.push("Receipts and Issues must contain numeric values; use 0 where not applicable.");
    else if (receipts < 0 || issuesQty < 0) rowIssues.push("Receipts and Issues cannot be negative.");
    else if ((receipts > 0) === (issuesQty > 0)) rowIssues.push("Enter a positive amount in Receipts or Issues, but not both.");
    if (balance === undefined || !Number.isFinite(balance)) rowIssues.push("Balance is required and must be numeric.");
    else if (balance < 0) rowIssues.push("Balance cannot be negative.");
    if (!openingBalances.has(key)) rowIssues.push("No opening stock record exists for this Stock No.; import opening stock first.");
    else if (isValidDate(date) && date < openingBalances.get(key)!.date) rowIssues.push("Transaction date cannot be before the opening Stock-taking Date.");
    if (seenReferences.has(referenceKey)) rowIssues.push(`Duplicate voucher number also appears on row ${seenReferences.get(referenceKey)} for this Stock No.`);
    if (referenceKey !== ":" && !seenReferences.has(referenceKey)) seenReferences.set(referenceKey, source.rowNumber);
    rowIssues.forEach((message) => issues.push({ rowNumber: source.rowNumber, message }));
    if (!rowIssues.length) parsed.push({ rowNumber: source.rowNumber, stockNo: stockNo.trim(), date, voucherNumber: voucherNumber.trim(), counterparty: counterparty.trim(), purpose: purpose.trim(), receipts: receipts!, issues: issuesQty!, balance: balance!, notes: notes.trim() });
  }
  const sorted = [...parsed].sort((a, b) => normalized(a.stockNo).localeCompare(normalized(b.stockNo)) || a.date.localeCompare(b.date) || a.rowNumber - b.rowNumber);
  const running = new Map([...openingBalances].map(([stockNo, record]) => [stockNo, record.quantity]));
  for (const row of sorted) {
    const key = normalized(row.stockNo);
    const previous = running.get(key) ?? 0;
    const expected = previous + row.receipts - row.issues;
    if (Math.abs(expected - row.balance) > 0.0001) issues.push({ rowNumber: row.rowNumber, message: `Balance is ${row.balance}; expected ${expected} from the previous balance ${previous}.` });
    running.set(key, row.balance);
  }
  if (!parsed.length && issues.length === 0) issues.push({ rowNumber: 0, message: "The worksheet contains no transaction rows." });
  return { rows: sorted, issues };
}
