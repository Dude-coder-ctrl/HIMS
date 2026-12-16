"use client";

import { useState } from "react";
import { useAuth } from "../../../../components/AuthProvider";
import { useToast } from "../../../../src/components/ui/ToastProvider";
import { inventoryService } from "../../../../src/lib/inventory-service";
import { openingStockHeaders, pastTransactionHeaders, validateHeaders, validateOpeningRows, validatePastTransactionRows, type OpeningStockRow, type PastTransactionRow, type ImportIssue } from "../../../../src/lib/stock-import";
import { downloadXlsxTemplate, readFirstWorksheet, type SheetRow } from "../../../../src/lib/xlsx-lite";
import Link from "next/link";
import { ArrowDownToLine, ArrowLeft, FileSpreadsheet, Upload } from "lucide-react";

type OpeningPreview = { fileName: string; rows: OpeningStockRow[]; issues: ImportIssue[] };
type TransactionPreview = { fileName: string; rows: PastTransactionRow[]; issues: ImportIssue[] };

function validationRows(sheet: SheetRow[], expected: string[]) {
  if (!sheet.length) return { error: [{ rowNumber: 0, message: "The worksheet is empty." }] as ImportIssue[] };
  const headerError = validateHeaders(sheet[0].cells, expected);
  return headerError ? { error: [{ rowNumber: sheet[0].rowNumber || 1, message: headerError }] as ImportIssue[] } : null;
}

function IssueList({ issues }: { issues: ImportIssue[] }) {
  if (!issues.length) return <p className="import-success">No validation errors. Review the preview, then confirm the import.</p>;
  return <div className="import-errors" role="alert"><strong>{issues.length} validation {issues.length === 1 ? "error" : "errors"}</strong><ul>{issues.map((issue, index) => <li key={`${issue.rowNumber}-${index}`}>{issue.rowNumber ? `Row ${issue.rowNumber}: ` : ""}{issue.message}</li>)}</ul></div>;
}

export default function InventoryImportPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [openingPreview, setOpeningPreview] = useState<OpeningPreview | null>(null);
  const [transactionPreview, setTransactionPreview] = useState<TransactionPreview | null>(null);
  const [busy, setBusy] = useState(false);

  if (user?.role !== "head-of-stores" && user?.role !== "storekeeper") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>Only Stores staff can import stock records.</p></section>;

  const previewOpening = async (file?: File) => {
    if (!file) return;
    setOpeningPreview(null);
    try {
      const sheet = await readFirstWorksheet(file);
      const header = validationRows(sheet, openingStockHeaders);
      if (header) { setOpeningPreview({ fileName: file.name, rows: [], issues: header.error }); return; }
      const result = validateOpeningRows(sheet);
      setOpeningPreview({ fileName: file.name, ...result });
    } catch (error) { setOpeningPreview({ fileName: file.name, rows: [], issues: [{ rowNumber: 0, message: error instanceof Error ? error.message : "Could not read this Excel file." }] }); }
  };
  const previewTransactions = async (file?: File) => {
    if (!file) return;
    setTransactionPreview(null);
    try {
      const sheet = await readFirstWorksheet(file);
      const header = validationRows(sheet, pastTransactionHeaders);
      if (header) { setTransactionPreview({ fileName: file.name, rows: [], issues: header.error }); return; }
      const baselines = await inventoryService.getOpeningStockBaselines();
      const openingByStockNo = new Map(baselines.map((entry) => [entry.stockNo.trim().toLowerCase(), { quantity: entry.quantity, date: entry.date }]));
      const result = validatePastTransactionRows(sheet, openingByStockNo);
      setTransactionPreview({ fileName: file.name, ...result });
    } catch (error) { setTransactionPreview({ fileName: file.name, rows: [], issues: [{ rowNumber: 0, message: error instanceof Error ? error.message : "Could not read this Excel file." }] }); }
  };
  const confirmOpening = async () => {
    if (!openingPreview || openingPreview.issues.length || !openingPreview.rows.length) return;
    setBusy(true);
    try { const result = await inventoryService.importOpeningStock(openingPreview.rows, user.id); setOpeningPreview(null); showToast(`${result.imported} opening stock ${result.imported === 1 ? "item" : "items"} imported.`); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not import opening stock.", "error"); }
    finally { setBusy(false); }
  };
  const confirmTransactions = async () => {
    if (!transactionPreview || transactionPreview.issues.length || !transactionPreview.rows.length) return;
    setBusy(true);
    try { const result = await inventoryService.importPastTransactions(transactionPreview.rows, user.id); setTransactionPreview(null); showToast(`${result.imported} past transaction ${result.imported === 1 ? "entry" : "entries"} imported.`); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not import past transactions.", "error"); }
    finally { setBusy(false); }
  };

  return <div className="dashboard-page stock-import-page">
    <Link className="back-link" href="/dashboard/inventory"><ArrowLeft size={15} /> Back to inventory</Link>
    <div className="page-heading"><div><p className="eyebrow-label">Head of Stores</p><h1>Stock records and upload templates</h1><p>Download a workbook, fill it in, upload it for validation and preview, then confirm to post the records.</p></div></div>

    <section className="surface stock-import-section"><div className="surface-heading"><div><h2>Opening stock template</h2><p>Unit Value may be left blank; quantities import first and costs can be entered later.</p></div><FileSpreadsheet size={19} /></div>
      <button className="button button-secondary" type="button" onClick={() => downloadXlsxTemplate("opening-stock-template.xlsx", "Opening Stock", openingStockHeaders, 5)}><ArrowDownToLine size={15} /> Download opening stock Excel template</button>
      <label className="import-file-picker"><span><Upload size={15} /> Upload completed opening stock workbook</span><input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={busy} onChange={(event) => { void previewOpening(event.target.files?.[0]); event.target.value = ""; }} /></label>
      {openingPreview && <div className="import-preview"><h3>Preview: {openingPreview.fileName}</h3><IssueList issues={openingPreview.issues} />{openingPreview.rows.length > 0 && <div className="table-scroll"><table className="data-table"><thead><tr>{openingStockHeaders.map((header) => <th key={header}>{header}</th>)}</tr></thead><tbody>{openingPreview.rows.map((row) => <tr key={`${row.rowNumber}-${row.stockNo}`}><td>{row.stockNo}</td><td>{row.article}</td><td>{row.unit}</td><td>{row.quantity}</td><td>{row.unitValue ?? "Awaiting value"}</td><td>{row.totalValue ?? (row.unitValue === undefined ? "Awaiting value" : row.quantity * row.unitValue)}</td><td>{row.minimumStock}</td><td>{row.stockTakingDate}</td></tr>)}</tbody></table></div>}<button className="button inventory-add-button" type="button" disabled={busy || openingPreview.issues.length > 0 || !openingPreview.rows.length} onClick={() => void confirmOpening()}>{busy ? "Importing..." : "Confirm and import opening stock"}</button></div>}
    </section>

    <section className="surface stock-import-section"><div className="surface-heading"><div><h2>Past transactions template</h2><p>Import opening stock first. Each transaction balance is checked from that stock-taking balance.</p></div><FileSpreadsheet size={19} /></div>
      <button className="button button-secondary" type="button" onClick={() => downloadXlsxTemplate("past-transactions-template.xlsx", "Past Transactions", pastTransactionHeaders)}><ArrowDownToLine size={15} /> Download past transactions Excel template</button>
      <label className="import-file-picker"><span><Upload size={15} /> Upload completed transaction workbook</span><input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={busy} onChange={(event) => { void previewTransactions(event.target.files?.[0]); event.target.value = ""; }} /></label>
      {transactionPreview && <div className="import-preview"><h3>Preview: {transactionPreview.fileName}</h3><IssueList issues={transactionPreview.issues} />{transactionPreview.rows.length > 0 && <div className="table-scroll"><table className="data-table"><thead><tr>{pastTransactionHeaders.map((header) => <th key={header}>{header}</th>)}</tr></thead><tbody>{transactionPreview.rows.map((row) => <tr key={`${row.rowNumber}-${row.voucherNumber}`}><td>{row.stockNo}</td><td>{row.date}</td><td>{row.voucherNumber}</td><td>{row.counterparty}</td><td>{row.purpose}</td><td>{row.receipts}</td><td>{row.issues}</td><td>{row.balance}</td><td>{row.notes}</td></tr>)}</tbody></table></div>}<button className="button inventory-add-button" type="button" disabled={busy || transactionPreview.issues.length > 0 || !transactionPreview.rows.length} onClick={() => void confirmTransactions()}>{busy ? "Importing..." : "Confirm and import transactions"}</button></div>}
    </section>
  </div>;
}
