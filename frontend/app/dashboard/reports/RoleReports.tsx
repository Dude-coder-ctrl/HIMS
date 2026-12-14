"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ArrowDownToLine, Printer } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";
import { StockStatusBadges } from "../../../src/components/ui/StockStatusBadge";
import { buildRoleSafeCsv } from "../../../src/lib/csv-export";
import { inventoryService, type ItemListRecord, type RequisitionView } from "../../../src/lib/inventory-service";

export function RoleReports() {
  const { user } = useAuth();
  const [items, setItems] = useState<ItemListRecord[]>([]);
  const [requests, setRequests] = useState<RequisitionView[]>([]);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!user) return;
    let active = true;
    const load = user.role === "department-user" ? inventoryService.getMyRequisitions(user.id).then((rows) => { if (active) setRequests(rows); }) : inventoryService.getItems().then((rows) => { if (active) setItems(rows); });
    load.catch(() => { if (active) setError(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user]);
  if (!user) return null;
  const requesting = user.role === "department-user";
  const exportCsv = () => {
    const rows = requesting ? requests.flatMap((request) => request.lines.map((line) => ({ reference: request.reference, purpose: request.purpose ?? "Supply request", created: request.createdAt, status: request.status, item: line.itemName, quantity: line.quantity, unit: line.unit }))) : items.map((item) => ({ code: item.sku, item: item.name, category: item.categoryName, quantity: item.quantity, unit: item.unit, unit_value: item.unitValue, stock_value: item.stockValue }));
    const output = buildRoleSafeCsv(rows, user.role, requesting ? "my-requisitions" : "stock-report");
    const url = URL.createObjectURL(new Blob([output.csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = output.fileName; anchor.click(); URL.revokeObjectURL(url);
  };
  const title = requesting ? "My requisition report" : "Stock report";
  return <div className="dashboard-page role-reports-page"><div className="page-heading"><div><p className="eyebrow-label">Reports</p><h1>{title}</h1><p>{requesting ? "Your requests and the item quantities requested." : "Current item descriptions, stock quantities and stock status."}</p></div><div className="report-action-buttons"><button className="button button-secondary" onClick={exportCsv} type="button"><ArrowDownToLine size={15} /> Export CSV</button><button className="button button-secondary" onClick={() => window.print()} type="button"><Printer size={15} /> Print report</button></div></div>
    {error ? <section className="surface state-message error-state"><AlertTriangle size={18} />Could not load this report.</section> : loading ? <section className="surface state-message" role="status">Loading report...</section> : requesting ? <section className="surface report-section"><div className="table-scroll"><table className="data-table"><thead><tr><th>Reference</th><th>Purpose</th><th>Date</th><th>Item</th><th>Quantity</th><th>Status</th></tr></thead><tbody>{requests.flatMap((request) => request.lines.map((line, index) => <tr key={`${request.id}-${index}`}><td>{request.reference}</td><td>{request.purpose ?? "Supply request"}</td><td>{new Date(request.createdAt).toLocaleDateString("en-GB")}</td><td>{line.itemName}</td><td>{line.quantity} {line.unit}</td><td><StatusBadge>{request.status}</StatusBadge></td></tr>))}{!requests.length && <tr><td colSpan={6}>No requisitions have been raised.</td></tr>}</tbody></table></div></section> : <section className="surface report-section"><div className="table-scroll"><table className="data-table"><thead><tr><th>Item code</th><th>Item</th><th>Category</th><th>Quantity</th><th>Unit</th><th>Stock status</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td>{item.sku}</td><td>{item.name}</td><td>{item.categoryName}</td><td>{item.quantity}</td><td>{item.unit}</td><td><StockStatusBadges item={item} /></td></tr>)}</tbody></table></div></section>}
  </div>;
}
