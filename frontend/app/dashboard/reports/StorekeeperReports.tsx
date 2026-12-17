"use client";

import { useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  Boxes,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock3,
  PackageCheck,
  PackageMinus,
  RotateCcw,
  Search,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";

type ActivityType = "receipt" | "issue" | "request" | "return" | "adjustment";
type ActivityState = "pending" | "completed";
type ActivityStatus = "Completed" | "Pending approval" | "Awaiting inspection" | "Approved";
type ReportCategoryId = "all" | ActivityType | "inventory" | "pending" | "completed";
type StatusTone = "success" | "warning" | "danger" | "info" | "neutral";

type SampleActivity = {
  id: string;
  date: string;
  reference: string;
  type: ActivityType;
  title: string;
  itemCode: string;
  itemName: string;
  department: string;
  quantity: number;
  unit: string;
  status: ActivityStatus;
  state: ActivityState;
  details: string;
};

type InventorySnapshot = {
  id: string;
  itemCode: string;
  itemName: string;
  category: string;
  quantity: number;
  unit: string;
  status: "In stock" | "Low stock" | "Out of stock";
  updatedAt: string;
};

type CategoryOption = {
  id: ReportCategoryId;
  label: string;
  description: string;
  icon: LucideIcon;
};

const sampleActivities: SampleActivity[] = [
  { id: "ACT-001", date: "2026-12-16", reference: "GRN-2026-021", type: "receipt", title: "Stock received", itemCode: "IT-014", itemName: "HDMI Cable, 2 m", department: "Central Stores", quantity: 24, unit: "Each", status: "Completed", state: "completed", details: "Supplier delivery recorded" },
  { id: "ACT-002", date: "2026-12-15", reference: "ISS-2026-034", type: "issue", title: "Stock issued", itemCode: "IT-008", itemName: "Wireless Mouse", department: "Computer Science", quantity: 5, unit: "Each", status: "Completed", state: "completed", details: "Issued against an approved request" },
  { id: "ACT-003", date: "2026-12-14", reference: "REQ-2026-018", type: "request", title: "Department request", itemCode: "IT-022", itemName: "Laboratory Safety Goggles", department: "Computer Science", quantity: 12, unit: "Pair", status: "Pending approval", state: "pending", details: "Awaiting review by the Head of Stores" },
  { id: "ACT-004", date: "2026-12-13", reference: "RET-2026-006", type: "return", title: "Returned items", itemCode: "IT-008", itemName: "Wireless Mouse", department: "Computer Science", quantity: 2, unit: "Each", status: "Awaiting inspection", state: "pending", details: "Returned items are awaiting inspection" },
  { id: "ACT-005", date: "2026-12-12", reference: "ISS-2026-033", type: "issue", title: "Stock issued", itemCode: "IT-014", itemName: "HDMI Cable, 2 m", department: "Registry", quantity: 3, unit: "Each", status: "Completed", state: "completed", details: "Issued against an approved request" },
  { id: "ACT-006", date: "2026-12-11", reference: "GRN-2026-020", type: "receipt", title: "Stock received", itemCode: "IT-022", itemName: "Laboratory Safety Goggles", department: "Central Stores", quantity: 20, unit: "Pair", status: "Completed", state: "completed", details: "Supplier delivery recorded" },
  { id: "ACT-007", date: "2026-12-10", reference: "REQ-2026-015", type: "request", title: "Department request", itemCode: "IT-031", itemName: "Geometry Set", department: "Mathematics", quantity: 10, unit: "Set", status: "Approved", state: "completed", details: "Request approved and ready for issue" },
  { id: "ACT-008", date: "2026-12-09", reference: "ADJ-2026-003", type: "adjustment", title: "Stock adjustment", itemCode: "IT-014", itemName: "HDMI Cable, 2 m", department: "Central Stores", quantity: 1, unit: "Each", status: "Completed", state: "completed", details: "Inventory balance corrected" },
];

const sampleInventory: InventorySnapshot[] = [
  { id: "INV-001", itemCode: "IT-008", itemName: "Wireless Mouse", category: "Computer accessories", quantity: 45, unit: "Each", status: "In stock", updatedAt: "2026-12-16" },
  { id: "INV-002", itemCode: "IT-014", itemName: "HDMI Cable, 2 m", category: "Cables and adapters", quantity: 5, unit: "Each", status: "Low stock", updatedAt: "2026-12-16" },
  { id: "INV-003", itemCode: "IT-022", itemName: "Laboratory Safety Goggles", category: "Laboratory supplies", quantity: 0, unit: "Pair", status: "Out of stock", updatedAt: "2026-12-15" },
  { id: "INV-004", itemCode: "IT-031", itemName: "Geometry Set", category: "Teaching supplies", quantity: 24, unit: "Set", status: "In stock", updatedAt: "2026-12-15" },
];

const categories: CategoryOption[] = [
  { id: "all", label: "All activity", description: "Complete activity history", icon: Activity },
  { id: "receipt", label: "Stock received", description: "Goods receipts", icon: PackageCheck },
  { id: "issue", label: "Stock issued", description: "Items issued to units", icon: PackageMinus },
  { id: "inventory", label: "Inventory levels", description: "Current stock snapshot", icon: Boxes },
  { id: "request", label: "Department requests", description: "Requests and approvals", icon: ClipboardList },
  { id: "return", label: "Returned items", description: "Department returns", icon: Undo2 },
  { id: "pending", label: "Pending transactions", description: "Awaiting action", icon: Clock3 },
  { id: "completed", label: "Completed transactions", description: "Finished activity", icon: CheckCircle2 },
];

const activityStatusTone: Record<ActivityStatus, StatusTone> = {
  Completed: "success",
  "Pending approval": "warning",
  "Awaiting inspection": "warning",
  Approved: "info",
};

const inventoryStatusTone: Record<InventorySnapshot["status"], StatusTone> = {
  "In stock": "success",
  "Low stock": "warning",
  "Out of stock": "danger",
};

function formatDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function categoryCount(category: ReportCategoryId) {
  if (category === "all") return sampleActivities.length;
  if (category === "inventory") return sampleInventory.length;
  if (category === "pending" || category === "completed") return sampleActivities.filter((entry) => entry.state === category).length;
  return sampleActivities.filter((entry) => entry.type === category).length;
}

export function StorekeeperReports() {
  const { user } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState<ReportCategoryId>("all");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  if (user?.role !== "storekeeper") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>Storekeeper reports are only available to authorized storekeeper accounts.</p></section>;

  const query = search.trim().toLowerCase();
  const filteredActivities = sampleActivities.filter((entry) => {
    const categoryMatches = selectedCategory === "all"
      || selectedCategory === "inventory"
      || selectedCategory === "pending" && entry.state === "pending"
      || selectedCategory === "completed" && entry.state === "completed"
      || entry.type === selectedCategory;
    const searchable = [entry.reference, entry.title, entry.itemCode, entry.itemName, entry.department, entry.status, entry.details].join(" ").toLowerCase();
    return categoryMatches
      && (!query || searchable.includes(query))
      && (!dateFrom || entry.date >= dateFrom)
      && (!dateTo || entry.date <= dateTo);
  });
  const filteredInventory = sampleInventory.filter((entry) => {
    const searchable = [entry.itemCode, entry.itemName, entry.category, entry.status, entry.unit].join(" ").toLowerCase();
    return (!query || searchable.includes(query))
      && (!dateFrom || entry.updatedAt >= dateFrom)
      && (!dateTo || entry.updatedAt <= dateTo);
  });
  const visibleCount = selectedCategory === "inventory" ? filteredInventory.length : filteredActivities.length;
  const selectedCategoryLabel = categories.find((category) => category.id === selectedCategory)?.label ?? "All activity";

  const clearFilters = () => {
    setSelectedCategory("all");
    setSearch("");
    setDateFrom("");
    setDateTo("");
  };

  const exportPdf = () => {
    const printClass = "print-storekeeper-reports";
    const cleanup = () => document.body.classList.remove(printClass);
    document.body.classList.add(printClass);
    window.addEventListener("afterprint", cleanup, { once: true });
    window.print();
  };

  return (
    <div className="dashboard-page storekeeper-reports-page">
      <div className="page-heading storekeeper-reports-heading">
        <div>
          <p className="eyebrow-label">University Stores</p>
          <h1>Storekeeper Reports</h1>
          <p>Review stock movement, department activity and current inventory.</p>
        </div>
        <button className="button button-secondary storekeeper-report-export" type="button" onClick={exportPdf}>
          <ArrowDownToLine size={16} /> Export PDF
        </button>
      </div>

      <div className="storekeeper-report-sample-note"><span>Sample report</span> Data shown here is sample data for the Storekeeper report interface.</div>

      <section className="storekeeper-report-summary" aria-label="Report summary">
        <article data-tone="blue"><div><span>Activity records</span><strong>{sampleActivities.length}</strong><small>Across all categories</small></div><span className="storekeeper-report-summary-icon"><Activity size={19} /></span></article>
        <article data-tone="green"><div><span>Stock receipts</span><strong>{sampleActivities.filter((entry) => entry.type === "receipt").length}</strong><small>Recorded goods receipts</small></div><span className="storekeeper-report-summary-icon"><PackageCheck size={19} /></span></article>
        <article data-tone="purple"><div><span>Stock issues</span><strong>{sampleActivities.filter((entry) => entry.type === "issue").length}</strong><small>Items issued to units</small></div><span className="storekeeper-report-summary-icon"><PackageMinus size={19} /></span></article>
        <article data-tone="amber"><div><span>Pending transactions</span><strong>{sampleActivities.filter((entry) => entry.state === "pending").length}</strong><small>Awaiting further action</small></div><span className="storekeeper-report-summary-icon"><Clock3 size={19} /></span></article>
      </section>

      <section className="surface storekeeper-report-category-section">
        <header className="storekeeper-report-section-heading"><div><h2>Report categories</h2><p>Select a category to narrow the report below.</p></div></header>
        <div className="storekeeper-report-categories">
          {categories.map(({ id, label, description, icon: Icon }) => (
            <button className={`storekeeper-report-category${selectedCategory === id ? " is-active" : ""}`} type="button" key={id} aria-pressed={selectedCategory === id} onClick={() => setSelectedCategory(id)}>
              <span className="storekeeper-report-category-icon"><Icon size={18} /></span>
              <span className="storekeeper-report-category-copy"><strong>{label}</strong><small>{description}</small></span>
              <span className="storekeeper-report-category-count">{categoryCount(id)}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="surface storekeeper-report-history">
        <header className="storekeeper-report-section-heading storekeeper-report-history-heading">
          <div><h2>{selectedCategory === "inventory" ? "Current inventory levels" : "Activity history"}</h2><p>Showing {selectedCategoryLabel.toLowerCase()} in the selected date range.</p></div>
          <span className="storekeeper-report-result-count">{visibleCount} {selectedCategory === "inventory" ? "items" : "records"}</span>
        </header>

        <div className="storekeeper-report-controls">
          <label className="storekeeper-report-search"><Search size={17} /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={selectedCategory === "inventory" ? "Search item, category or status" : "Search reference, item, department or activity"} aria-label="Search storekeeper reports" /></label>
          <label><span><CalendarDays size={14} /> From</span><input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} /></label>
          <label><span><CalendarDays size={14} /> To</span><input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} /></label>
          <button className="button button-secondary storekeeper-report-clear" type="button" onClick={clearFilters}><RotateCcw size={15} /> Clear filters</button>
        </div>

        <div className="storekeeper-report-table-scroll">
          {selectedCategory === "inventory" ? (
            <table className="storekeeper-report-table">
              <thead><tr><th>Item</th><th>Category</th><th>Quantity on hand</th><th>Stock level</th><th>Last updated</th></tr></thead>
              <tbody>{filteredInventory.map((entry) => <tr key={entry.id}>
                <td><strong>{entry.itemName}</strong><small>{entry.itemCode}</small></td>
                <td>{entry.category}</td><td>{entry.quantity} {entry.unit}</td>
                <td><StatusBadge tone={inventoryStatusTone[entry.status]}>{entry.status}</StatusBadge></td>
                <td>{formatDate(entry.updatedAt)}</td>
              </tr>)}</tbody>
            </table>
          ) : (
            <table className="storekeeper-report-table">
              <thead><tr><th>Date</th><th>Reference</th><th>Activity</th><th>Item</th><th>Department</th><th>Quantity</th><th>Status</th></tr></thead>
              <tbody>{filteredActivities.map((entry) => <tr key={entry.id}>
                <td>{formatDate(entry.date)}</td><td><strong>{entry.reference}</strong></td>
                <td><strong>{entry.title}</strong><small>{entry.details}</small></td>
                <td><strong>{entry.itemName}</strong><small>{entry.itemCode}</small></td>
                <td>{entry.department}</td><td>{entry.quantity} {entry.unit}</td>
                <td><StatusBadge tone={activityStatusTone[entry.status]}>{entry.status}</StatusBadge></td>
              </tr>)}</tbody>
            </table>
          )}
          {visibleCount === 0 && <div className="storekeeper-report-empty">No {selectedCategory === "inventory" ? "inventory items" : "activity records"} match these filters.</div>}
        </div>
        <p className="storekeeper-report-print-note">Generated from the Storekeeper sample report interface.</p>
      </section>
    </div>
  );
}
