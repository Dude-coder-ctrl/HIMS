"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { AlertTriangle, CalendarDays, ClipboardCheck, Plus, RotateCcw, Search } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";
import { useToast } from "../../../src/components/ui/ToastProvider";
import { inventoryService, type DepartmentReturnView } from "../../../src/lib/inventory-service";
import type { Attachment, ReturnClassification } from "../../../src/types/domain";

function ReturnPhotoGallery({ photos }: { photos?: Attachment[] }) {
  const images = photos?.filter((photo) => photo.mimeType.startsWith("image/") && photo.previewData) ?? [];
  if (images.length === 0) return null;
  return <div className="return-review-photos"><strong>Item photos</strong><div className="return-photo-review-grid">{images.map((photo) => <a className="return-photo-thumbnail" href={photo.previewData} target="_blank" rel="noreferrer" aria-label={"Open " + photo.fileName} key={photo.id}><Image src={photo.previewData!} alt={photo.fileName} width={144} height={96} unoptimized /></a>)}</div></div>;
}

export default function ReturnsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [records, setRecords] = useState<DepartmentReturnView[]>([]);
  const [classifications, setClassifications] = useState<Record<string, ReturnClassification>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const reload = useCallback(() => { setLoading(true); inventoryService.getDepartmentReturns().then(setRecords).catch(() => setError(true)).finally(() => setLoading(false)); }, []);
  useEffect(() => { const timer = window.setTimeout(reload, 0); return () => window.clearTimeout(timer); }, [reload]);
  const review = async (record: DepartmentReturnView, lineId: string, decision: "approve" | "reject", original: ReturnClassification) => {
    if (!user) return;
    const key = `${record.id}:${lineId}`;
    setBusyId(key);
    try { await inventoryService.reviewDepartmentReturn(record.id, lineId, decision, classifications[key] ?? original, user.id); showToast(user.role === "storekeeper" ? "Serviceable return received into stock." : decision === "approve" ? "Return classification approved and registered." : "Return line rejected."); reload(); }
    catch (cause) { showToast(cause instanceof Error ? cause.message : "Could not review the return.", "error"); }
    finally { setBusyId(""); }
  };
  const isHead = user?.role === "head-of-stores";
  const isStorekeeper = user?.role === "storekeeper";
  const isDepartment = user?.role === "department-user";
  const isAllowed = isHead || isStorekeeper || isDepartment || user?.role === "director-finance" || user?.role === "internal-audit";
  const filteredRecords = records.filter((record) => {
    const date = record.submittedAt.slice(0, 10);
    const searchable = [record.reference, record.department, record.submittedByName, ...record.lines.flatMap((line) => [line.itemCode, line.itemName, line.reason, line.classification, line.status])].join(" ").toLowerCase();
    return (!search || searchable.includes(search.trim().toLowerCase())) && (statusFilter === "all" || record.lines.some((line) => line.status === statusFilter)) && (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
  });
  const clearFilters = () => { setSearch(""); setStatusFilter("all"); setDateFrom(""); setDateTo(""); };
  if (!isAllowed) return <section className="surface placeholder-page"><h1>Access restricted</h1></section>;
  return <div className="dashboard-page returns-page"><div className="page-heading"><div><p className="eyebrow-label">Store operations</p><h1>Department returns</h1><p>{isHead ? "Inspect returned goods, correct their classification if needed, then approve or reject each line." : isStorekeeper ? "Receive department returns that were classified as serviceable." : isDepartment ? "Track returns submitted by your department." : "View department return records."}</p></div>{isDepartment && <Link className="button inventory-add-button" href="/dashboard/returns/new"><Plus size={15} /> Submit return</Link>}</div>
    <section className="surface department-return-filters"><label className="department-return-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search reference, department, item or submitter" aria-label="Search department returns" /></label><label><span>Status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="submitted">Awaiting review</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></label><label><span><CalendarDays size={14} /> From</span><input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} /></label><label><span><CalendarDays size={14} /> To</span><input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} /></label><button className="button button-secondary department-return-clear" type="button" onClick={clearFilters}><RotateCcw size={14} /> Clear filters</button></section>
    {error ? <section className="surface state-message error-state"><AlertTriangle size={18} />Could not load department returns.</section> : loading ? <section className="surface state-message" role="status">Loading returns...</section> : filteredRecords.length === 0 ? <section className="surface state-message">{records.length === 0 ? "No department returns have been submitted." : "No department returns match these filters."}</section> : <div className="return-record-list">{filteredRecords.map((record) => { const pending = record.lines.filter((line) => line.status === "submitted").length; const approved = record.lines.filter((line) => line.status === "approved").length; const rejected = record.lines.filter((line) => line.status === "rejected").length; const status = pending ? (approved || rejected ? "Partly reviewed" : "Awaiting inspection") : rejected && !approved ? "Rejected" : "Reviewed"; return <section className="surface return-record-card" key={record.id}><header><div><span className="approval-reference">{record.reference}</span><h2>{record.department}</h2><p>Submitted by {record.submittedByName} · {new Date(record.submittedAt).toLocaleDateString("en-GB")}</p></div><StatusBadge tone={pending ? "warning" : rejected && !approved ? "danger" : "success"}>{status}</StatusBadge></header><div className="return-review-lines">{record.lines.map((line) => { const key = `${record.id}:${line.id}`; return <article key={line.id}><div><strong>{line.itemName}</strong><small>{line.itemCode} · {line.quantity} {line.unit} · Department marked {line.classification} · {line.reason}</small>{line.reviewedClassification && <small>Inspected as {line.reviewedClassification}; {line.status} by {line.reviewedByName ?? line.reviewedBy} on {line.reviewedAt ? new Date(line.reviewedAt).toLocaleDateString("en-GB") : ""}</small>}<ReturnPhotoGallery photos={line.attachments} /></div><div className="return-review-actions">{isHead && line.status === "submitted" ? <><label>Inspection classification<select value={classifications[key] ?? line.classification} onChange={(event) => setClassifications((current) => ({ ...current, [key]: event.target.value as ReturnClassification }))}><option value="serviceable">Serviceable</option><option value="unserviceable">Unserviceable</option></select></label><button className="button button-secondary" disabled={busyId === key} onClick={() => void review(record, line.id, "reject", line.classification)}>Reject</button><button className="primary-action" disabled={busyId === key} onClick={() => void review(record, line.id, "approve", line.classification)}><ClipboardCheck size={14} /> Approve inspected condition</button></> : isStorekeeper && line.status === "submitted" && line.classification === "serviceable" ? <button className="primary-action" disabled={busyId === key} onClick={() => void review(record, line.id, "approve", "serviceable")}><ClipboardCheck size={14} /> Receive into stock</button> : <StatusBadge tone={line.status === "submitted" ? "warning" : line.status === "approved" ? "success" : "danger"}>{line.status === "submitted" && isStorekeeper ? "Awaiting Head of Stores" : line.status}</StatusBadge>}</div></article>; })}</div></section>; })}</div>}
  </div>;
}
