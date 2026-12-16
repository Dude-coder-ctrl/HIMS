"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createColumnHelper, type ColumnDef } from "@tanstack/react-table";
import { AlertTriangle, Plus, Search, Upload, X } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { DataTable } from "../../../src/components/ui/DataTable";
import { StockStatusBadges } from "../../../src/components/ui/StockStatusBadge";
import { inventoryService, type ItemListRecord } from "../../../src/lib/inventory-service";
import { getStockStatus } from "../../../src/lib/inventory-rules";
import { formatCurrency } from "../../../src/lib/money";
import { useToast } from "../../../src/components/ui/ToastProvider";
const column = createColumnHelper<ItemListRecord>();

export default function InventoryListPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<ItemListRecord[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = () => {
    setLoading(true); setError(false);
    Promise.all([inventoryService.getItems(), inventoryService.getCatalog()]).then(([records, catalog]) => { setItems(records); setCategories(catalog.categories); }).catch(() => { setError(true); showToast("Could not load inventory.", "error"); }).finally(() => setLoading(false));
  };
  useEffect(() => {
    let active = true;
    const queryTimer = window.setTimeout(() => { if (active) { const query = new URLSearchParams(window.location.search); setSearch(query.get("search") ?? ""); setStatus(query.get("status") ?? "all"); setSort(query.get("sort") ?? ""); } }, 0);
    Promise.all([inventoryService.getItems(), inventoryService.getCatalog()]).then(([records, catalog]) => { if (active) { setItems(records); setCategories(catalog.categories); } }).catch(() => { if (active) { setError(true); showToast("Could not load inventory.", "error"); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; window.clearTimeout(queryTimer); };
  }, [showToast]);

  const filtered = useMemo(() => items.filter((item) => {
    const searchMatch = `${item.sku} ${item.name} ${item.categoryName}`.toLowerCase().includes(search.trim().toLowerCase());
    const statusMatch = status === "all" || (status === "available" ? item.quantity > 0 : status === "On Order" ? item.onOrderQuantity > 0 : status === "low" ? ["Critical Low", "Low Stock"].includes(getStockStatus(item)) : getStockStatus(item) === status);
    return searchMatch && (category === "all" || item.categoryId === category) && statusMatch;
  }).sort((a, b) => sort === "value" ? b.stockValue - a.stockValue : 0), [items, search, category, status, sort]);
  // TanStack accessor columns have different value types, so the heterogeneous array uses any.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const columns = useMemo<ColumnDef<ItemListRecord, any>[]>(() => [
    column.accessor("sku", { header: "Item code", cell: (info) => <span className="table-code">{info.getValue()}</span> }),
    column.accessor("name", { header: "Item name", cell: (info) => <Link className="inventory-item-link" href={`/dashboard/inventory/${info.row.original.id}`}>{info.getValue()}</Link> }),
    column.accessor("categoryName", { header: "Category" }),
    column.accessor("quantity", { header: "On hand", cell: (info) => `${info.getValue()} ${info.row.original.unit}` }),
    ...(user?.role === "director-finance" ? [column.accessor("stockValue", { header: "Stock value", cell: (info) => formatCurrency(info.getValue()) })] : []),
    column.display({ id: "status", header: "Stock status", cell: (info) => <StockStatusBadges item={info.row.original} /> }),
  ], [user?.role]);
  const clearFilters = () => { setSearch(""); setCategory("all"); setStatus("all"); };
  const hasFilters = search !== "" || category !== "all" || status !== "all";

  return <div className="dashboard-page inventory-list-page">
    <div className="page-heading"><div><p className="eyebrow-label">Store Management</p><h1>Inventory</h1><p></p></div>{(user?.role === "head-of-stores" || user?.role === "storekeeper") && <div className="inventory-page-actions"><Link className="button button-secondary" href="/dashboard/inventory/import"><Upload size={15} /> Import records</Link><Link className="button inventory-add-button" href="/dashboard/inventory/new"><Plus size={16} /> Add item</Link></div>}</div>
    <section className="surface inventory-list-surface">
      <div className="inventory-filterbar">
        <label className="inventory-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by code, item or category" aria-label="Search inventory" /></label>
        <label className="inventory-filter"><span>Category</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">All categories</option>{categories.map((entry) => <option value={entry.id} key={entry.id}>{entry.name}</option>)}</select></label>
        <label className="inventory-filter"><span>Stock status</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">All statuses</option><option value="available">Available items</option><option>Out of Stock</option><option>Critical Low</option><option>Low Stock</option><option>Overstocked</option><option>In Stock</option><option>On Order</option></select></label>
        {hasFilters && <button className="clear-filters" type="button" onClick={clearFilters}><X size={14} /> Clear</button>}
      </div>
      <div className="inventory-results-caption">{loading ? "Loading inventory..." : `${filtered.length} ${filtered.length === 1 ? "item" : "items"}`}</div>
      {error ? <div className="state-message error-state"><AlertTriangle size={18} />Could not load inventory. <button type="button" onClick={load}>Try again</button></div> : loading ? <div className="state-message" role="status">Loading inventory...</div> : <DataTable columns={columns} data={filtered} emptyMessage={hasFilters ? "No items match these filters." : "No inventory items yet. Add an item to get started."} />}
    </section>
  </div>;
}
