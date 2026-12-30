"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ArrowDownToLine, Printer, RotateCcw, Search } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";
import { StockStatusBadges } from "../../../src/components/ui/StockStatusBadge";
import { buildRoleSafeCsv } from "../../../src/lib/csv-export";
import { inventoryService, type DepartmentReturnView, type ItemListRecord, type RequisitionView } from "../../../src/lib/inventory-service";
import type { ReturnClassification, RequisitionStatus } from "../../../src/types/domain";

const returnStatusTone = { submitted: "info", approved: "success", rejected: "danger" } as const;
const returnStatusLabel = { submitted: "Submitted", approved: "Approved", rejected: "Rejected" } as const;
const requisitionStatusTone: Record<RequisitionStatus, "success" | "warning" | "danger" | "info" | "neutral"> = {
  draft: "neutral",
  submitted: "info",
  approved: "success",
  rejected: "danger",
  "partly-issued": "warning",
  issued: "success",
};
const requisitionStatusLabel: Record<RequisitionStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  approved: "Approved",
  rejected: "Rejected",
  "partly-issued": "Partly issued",
  issued: "Issued",
};

function classificationLabel(classification?: ReturnClassification) {
  return classification ? classification[0].toUpperCase() + classification.slice(1) : "Not recorded";
}

function dateValue(value: string) {
  return value.slice(0, 10);
}

export function RoleReports({ mode = "all" }: { mode?: "all" | "requisitions" | "approvals" | "returns" }) {
  const { user } = useAuth();
  const [items, setItems] = useState<ItemListRecord[]>([]);
  const [returns, setReturns] = useState<DepartmentReturnView[]>([]);
  const [requisitions, setRequisitions] = useState<RequisitionView[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [requisitionSearch, setRequisitionSearch] = useState("");
  const [requisitionStatusFilter, setRequisitionStatusFilter] = useState("all");
  const [requisitionDepartmentFilter, setRequisitionDepartmentFilter] = useState("all");
  const [requisitionDateFrom, setRequisitionDateFrom] = useState("");
  const [requisitionDateTo, setRequisitionDateTo] = useState("");
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const load = async () => {
      if (user.role === "department-user") {
        const [records, requests] = await Promise.all([
          inventoryService.getDepartmentReturns(),
          inventoryService.getRequisitionsForReport(),
        ]);
        if (active) {
          setReturns(records);
          setRequisitions(requests);
        }
        return;
      }
      const [stockItems, records, requests] = await Promise.all([
        inventoryService.getItems(),
        inventoryService.getDepartmentReturns(),
        inventoryService.getRequisitionsForReport(),
      ]);
      if (active) {
        setItems(stockItems);
        setReturns(records);
        setRequisitions(requests);
      }
    };
    load().catch(() => { if (active) setError(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user]);

  if (!user) return null;
  const requesting = user.role === "department-user";
  const allReturnRows = returns.flatMap((record) => record.lines.map((line) => ({ record, line })));
  const returnRows = mode === "returns" ? allReturnRows.filter(({ line }) => line.status !== "submitted") : allReturnRows;
  const returnDepartments = [...new Set(returnRows.map(({ record }) => record.department))].sort((a, b) => a.localeCompare(b));
  const returnQuery = search.trim().toLowerCase();
  const filteredReturnRows = returnRows.filter(({ record, line }) => {
    const searchable = [record.reference, record.department, line.itemCode, line.itemName, line.classification, line.reviewedClassification ?? "", line.reason].join(" ").toLowerCase();
    return (!returnQuery || searchable.includes(returnQuery))
      && (statusFilter === "all" || line.status === statusFilter)
      && (requesting || departmentFilter === "all" || record.department === departmentFilter)
      && (!dateFrom || dateValue(mode === "returns" ? line.reviewedAt ?? record.submittedAt : record.submittedAt) >= dateFrom)
      && (!dateTo || dateValue(mode === "returns" ? line.reviewedAt ?? record.submittedAt : record.submittedAt) <= dateTo);
  });

  const requisitionDepartments = [...new Set(requisitions.map((request) => request.department))].sort((a, b) => a.localeCompare(b));
  const requisitionQuery = requisitionSearch.trim().toLowerCase();
  const filteredRequisitions = requisitions.filter((request) => {
    const completedApproval = mode !== "approvals" || Boolean(request.reviewedAt);
    const reportDate = mode === "approvals" ? request.reviewedAt ?? request.createdAt : request.createdAt;
    const searchable = [
      request.reference,
      request.department,
      request.requesterName,
      request.purpose ?? "",
      request.status,
      ...request.lines.flatMap((line) => [line.itemCode, line.itemName, line.purpose ?? ""]),
    ].join(" ").toLowerCase();
    return completedApproval
      && (!requisitionQuery || searchable.includes(requisitionQuery))
      && (requisitionStatusFilter === "all" || request.status === requisitionStatusFilter)
      && (requesting || requisitionDepartmentFilter === "all" || request.department === requisitionDepartmentFilter)
      && (!requisitionDateFrom || dateValue(reportDate) >= requisitionDateFrom)
      && (!requisitionDateTo || dateValue(reportDate) <= requisitionDateTo);
  });
  const filteredRequisitionRows = filteredRequisitions.flatMap((request) => request.lines.map((line) => ({ request, line })));

  const resetReturnFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setDepartmentFilter("all");
    setDateFrom("");
    setDateTo("");
  };
  const resetRequisitionFilters = () => {
    setRequisitionSearch("");
    setRequisitionStatusFilter("all");
    setRequisitionDepartmentFilter("all");
    setRequisitionDateFrom("");
    setRequisitionDateTo("");
  };

  const exportCsv = () => {
    const returnCsvRows: Record<string, unknown>[] = filteredReturnRows.map(({ record, line }) => ({
      report: "Department return",
      reference: record.reference,
      submitted: record.submittedAt,
      department: record.department,
      item_code: line.itemCode,
      item: line.itemName,
      quantity: line.quantity,
      unit: line.unit,
      initial_condition: line.classification,
      reason: line.reason,
      reviewed_condition: line.reviewedClassification ?? "Not reviewed",
      status: returnStatusLabel[line.status],
    }));
    const requisitionCsvRows: Record<string, unknown>[] = filteredRequisitionRows.map(({ request, line }) => ({
      report: "Requisition",
      reference: request.reference,
      submitted: request.createdAt,
      department: request.department,
      requester: request.requesterName,
      purpose: line.purpose ?? request.purpose ?? "Purpose not recorded",
      item_code: line.itemCode,
      item: line.itemName,
      requested_quantity: line.quantity,
      issued_quantity: line.issuedQuantity ?? 0,
      status: requisitionStatusLabel[request.status],
    }));
    const rows: Record<string, unknown>[] = mode === "returns"
      ? returnCsvRows
      : mode === "requisitions" || mode === "approvals"
        ? requisitionCsvRows
        : requesting
          ? [...returnCsvRows, ...requisitionCsvRows]
      : [
          ...items.map((item) => ({ report: "Stock balance", code: item.sku, item: item.name, category: item.categoryName, quantity: item.quantity, unit: item.unit, unit_value: item.unitValue, stock_value: item.stockValue })),
          ...returnCsvRows,
          ...requisitionCsvRows,
        ];
    const filePrefix = mode === "returns" ? "department-returns" : mode === "approvals" ? "approvals-report" : mode === "requisitions" ? "requisition-report" : requesting ? "department-returns-and-requisitions" : "stock-returns-and-requisitions";
    const output = buildRoleSafeCsv(rows, user.role, filePrefix);
    const url = URL.createObjectURL(new Blob([output.csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = output.fileName;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const title = mode === "returns" ? "Department Returns Report" : mode === "approvals" ? "Approvals Report" : mode === "requisitions" ? "Requisition Report" : requesting ? "General Report" : "Stock Report";
  return <div className="dashboard-page role-reports-page">
    <div className="page-heading">
      <div>
        <p className="eyebrow-label">Reports</p>
        <h1>{title}</h1>
        <p>{mode === "returns" ? "Review department returns and their inspection status." : mode === "approvals" ? "Review requisition approval decisions and statuses." : mode === "requisitions" ? "Review requisitions and their fulfillment status." : requesting ? "Review returns and requisitions submitted by your department." : "Review inventory balances, department returns and requisitions."}</p>
      </div>
      <div className="report-action-buttons">
        <button className="button button-secondary" onClick={exportCsv} type="button"><ArrowDownToLine size={15} /> Export CSV</button>
        <button className="button button-secondary" onClick={() => window.print()} type="button"><Printer size={15} /> Print report</button>
      </div>
    </div>

    {error ? <section className="surface state-message error-state"><AlertTriangle size={18} />Could not load this report.</section>
      : loading ? <section className="surface state-message" role="status">Loading report...</section>
        : <>
          {mode === "all" && !requesting && <section className="surface report-section">
            <div className="surface-heading"><div><h2>Stock balances</h2><p>Current quantities by inventory item.</p></div></div>
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>Item code</th><th>Item</th><th>Category</th><th>Quantity</th><th>Unit</th><th>Stock status</th></tr></thead>
                <tbody>{items.map((item) => <tr key={item.id}><td>{item.sku}</td><td>{item.name}</td><td>{item.categoryName}</td><td>{item.quantity}</td><td>{item.unit}</td><td><StockStatusBadges item={item} /></td></tr>)}</tbody>
              </table>
            </div>
          </section>}

          {(mode === "all" || mode === "returns") && <section className="surface department-return-report">
            <header className="department-return-report-heading">
              <div><h2>Department Returns</h2><p>{requesting ? "Returns submitted by your department, including their inspection status." : "Submitted items, recorded condition and inspection decisions."}</p></div>
              <span className="department-return-result-count">{filteredReturnRows.length} {filteredReturnRows.length === 1 ? "item return" : "item returns"}</span>
            </header>
            <div className="department-return-summary" aria-label="Department return summary">
              <article data-tone="blue"><span>Total items</span><strong>{returnRows.length}</strong></article>
              {mode !== "returns" && <article data-tone="amber"><span>Awaiting inspection</span><strong>{returnRows.filter(({ line }) => line.status === "submitted").length}</strong></article>}
              <article data-tone="green"><span>Approved</span><strong>{returnRows.filter(({ line }) => line.status === "approved").length}</strong></article>
              <article data-tone="red"><span>Rejected</span><strong>{returnRows.filter(({ line }) => line.status === "rejected").length}</strong></article>
            </div>
            <div className="department-return-filters">
              <label className="department-return-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search reference, item or reason" aria-label="Search department returns" /></label>
              <label><span>Status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="submitted">Submitted</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></label>
              {!requesting && <label><span>Department</span><select value={departmentFilter} onChange={(event) => setDepartmentFilter(event.target.value)}><option value="all">All departments</option>{returnDepartments.map((department) => <option value={department} key={department}>{department}</option>)}</select></label>}
              <label><span>From</span><input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} /></label>
              <label><span>To</span><input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} /></label>
              <button className="button button-secondary department-return-clear" type="button" onClick={resetReturnFilters}><RotateCcw size={14} /> Clear filters</button>
            </div>
            <div className="table-scroll department-return-table-scroll">
              <table className="data-table department-return-table">
                <thead><tr><th>Reference</th><th>Date</th><th>Department</th><th>Item</th><th>Quantity</th><th>Initial condition</th><th>Reason</th><th>Reviewed condition</th><th>Reviewed by</th><th>Status</th></tr></thead>
                <tbody>{filteredReturnRows.map(({ record, line }) => <tr key={`${record.id}-${line.id}`}>
                  <td>{record.reference}</td><td>{new Date(mode === "returns" ? line.reviewedAt ?? record.submittedAt : record.submittedAt).toLocaleDateString("en-GB")}</td><td>{record.department}</td>
                  <td>{line.itemCode} / {line.itemName}</td><td>{line.quantity} {line.unit}</td><td>{classificationLabel(line.classification)}</td>
                  <td className="department-return-reason">{line.reason}</td><td>{classificationLabel(line.reviewedClassification)}</td><td>{line.reviewedByName ?? line.reviewedBy ?? "—"}</td>
                  <td><StatusBadge tone={returnStatusTone[line.status]}>{returnStatusLabel[line.status]}</StatusBadge></td>
                </tr>)}</tbody>
              </table>
              {filteredReturnRows.length === 0 && <div className="department-return-empty">{returnRows.length === 0 ? mode === "returns" ? "No completed return reviews recorded." : "No department returns have been submitted." : "No returns match these filters."}</div>}
            </div>
          </section>}

          {(mode === "all" || mode === "requisitions" || mode === "approvals") && <section className="surface department-return-report requisition-report">
            <header className="department-return-report-heading">
              <div><h2>Requisition Report</h2><p>{requesting ? "Requisitions raised by your department and their fulfillment status." : "Department requests, approvals and issued quantities."}</p></div>
              <span className="department-return-result-count">{filteredRequisitions.length} {filteredRequisitions.length === 1 ? "request" : "requests"}</span>
            </header>
            <div className="department-return-summary" aria-label="Requisition summary">
              <article data-tone="blue"><span>{mode === "approvals" ? "Completed decisions" : "Total requests"}</span><strong>{mode === "approvals" ? requisitions.filter((request) => Boolean(request.reviewedAt)).length : requisitions.length}</strong></article>
              {mode !== "approvals" && <article data-tone="amber"><span>Awaiting review</span><strong>{requisitions.filter((request) => request.status === "submitted").length}</strong></article>}
              <article data-tone="green"><span>{mode === "approvals" ? "Approved" : "Approved or issued"}</span><strong>{requisitions.filter((request) => mode === "approvals" ? request.reviewedAt && request.status !== "rejected" : ["approved", "partly-issued", "issued"].includes(request.status)).length}</strong></article>
              <article data-tone="red"><span>Rejected</span><strong>{requisitions.filter((request) => request.status === "rejected").length}</strong></article>
            </div>
            <div className="department-return-filters">
              <label className="department-return-search"><Search size={16} /><input value={requisitionSearch} onChange={(event) => setRequisitionSearch(event.target.value)} placeholder="Search reference, item, purpose or requester" aria-label="Search requisitions" /></label>
              <label><span>Status</span><select value={requisitionStatusFilter} onChange={(event) => setRequisitionStatusFilter(event.target.value)}>
                <option value="all">All statuses</option><option value="draft">Draft</option><option value="submitted">Submitted</option><option value="approved">Approved</option><option value="partly-issued">Partly issued</option><option value="issued">Issued</option><option value="rejected">Rejected</option>
              </select></label>
              {!requesting && <label><span>Department</span><select value={requisitionDepartmentFilter} onChange={(event) => setRequisitionDepartmentFilter(event.target.value)}><option value="all">All departments</option>{requisitionDepartments.map((department) => <option value={department} key={department}>{department}</option>)}</select></label>}
              <label><span>From</span><input type="date" value={requisitionDateFrom} max={requisitionDateTo || undefined} onChange={(event) => setRequisitionDateFrom(event.target.value)} /></label>
              <label><span>To</span><input type="date" value={requisitionDateTo} min={requisitionDateFrom || undefined} onChange={(event) => setRequisitionDateTo(event.target.value)} /></label>
              <button className="button button-secondary department-return-clear" type="button" onClick={resetRequisitionFilters}><RotateCcw size={14} /> Clear filters</button>
            </div>
            <div className="table-scroll department-return-table-scroll">
              <table className="data-table department-return-table">
                <thead><tr><th>Reference</th><th>Date</th><th>Department</th><th>Requester</th><th>Purpose</th><th>Item</th><th>Requested</th><th>Status</th></tr></thead>
                <tbody>{filteredRequisitionRows.map(({ request, line }) => <tr key={`${request.id}-${line.itemId}`}>
                  <td>{request.reference}</td><td>{new Date(mode === "approvals" ? request.reviewedAt ?? request.createdAt : request.createdAt).toLocaleDateString("en-GB")}</td><td>{request.department}</td>
                  <td>{request.requesterName}</td><td className="department-return-reason">{line.purpose ?? request.purpose ?? "Purpose not recorded"}</td>
                  <td>{line.itemCode} / {line.itemName}</td><td>{line.quantity} {line.unit}</td>
                  <td><StatusBadge tone={requisitionStatusTone[request.status]}>{requisitionStatusLabel[request.status]}</StatusBadge></td>
                </tr>)}</tbody>
              </table>
              {filteredRequisitionRows.length === 0 && <div className="department-return-empty">{requisitions.length === 0 ? "No requisitions have been submitted." : "No requisitions match these filters."}</div>}
            </div>
          </section>}
        </>}
  </div>;
}
