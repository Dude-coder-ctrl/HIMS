"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CalendarDays, Edit3, Package, Printer, Tag } from "lucide-react";
import { useAuth } from "../../../../components/AuthProvider";
import { StockStatusBadges } from "../../../../src/components/ui/StockStatusBadge";
import { inventoryService } from "../../../../src/lib/inventory-service";
import { formatCurrency } from "../../../../src/lib/money";
import { attachments } from "../../../../src/data/mock-data";
import { demoUsers } from "../../../../src/data/mock-data";
import { useToast } from "../../../../src/components/ui/ToastProvider";

type ItemRecord = NonNullable<Awaited<ReturnType<typeof inventoryService.getItem>>>;

export default function InventoryItemDetailPage() {
  const { itemId } = useParams<{ itemId: string }>();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [record, setRecord] = useState<ItemRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const load = () => { setLoading(true); setError(false); inventoryService.getItem(itemId).then(setRecord).catch(() => setError(true)).finally(() => setLoading(false)); };
  useEffect(() => {
    let active = true;
    inventoryService.getItem(itemId).then((value) => { if (active) setRecord(value); }).catch(() => { if (active) setError(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [itemId]);

  if (loading) return <div className="route-loading" role="status">Loading item details...</div>;
  if (error) return <section className="surface placeholder-page"><h1>Could not load item</h1><button className="button" onClick={load}>Try again</button></section>;
  if (!record) return <section className="surface placeholder-page"><h1>Item not found</h1><Link href="/dashboard/inventory">Return to inventory</Link></section>;

  const { item } = record;
  const proposeReversal = async (transactionId: string) => {
    const reason = window.prompt("Why should this transaction be reversed? Enter at least five characters.");
    if (!reason || !user) return;
    try { await inventoryService.proposeTransactionReversal(transactionId, reason, user.id); showToast("Reversal proposal sent to the Head of Stores."); }
    catch (cause) { showToast(cause instanceof Error ? cause.message : "Could not submit reversal proposal.", "error"); }
  };
  const ordered = [...record.transactions].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  const tallyRows = ordered.reduce((rows, transaction) => {
      const balance = rows.at(-1)?.balance ?? 0;
      const original = transaction.type === "reversal" ? ordered.find((entry) => entry.id === transaction.reversedTransactionId) : undefined;
      const originalInbound = original ? original.type === "receipt" || original.type === "return" || (original.type === "adjustment" && original.adjustmentDirection !== "decrease") : false;
      const inbound = transaction.type === "reversal" ? !originalInbound : transaction.type === "receipt" || transaction.type === "return" || (transaction.type === "adjustment" && transaction.adjustmentDirection !== "decrease");
      const received = inbound ? transaction.quantity : 0;
      const issued = inbound ? 0 : transaction.quantity;
      const heldForUnserviceable = transaction.type === "disposal" && Boolean(transaction.unserviceableRecordId);
      return [...rows, { transaction, received, issued, balance: balance + (heldForUnserviceable ? 0 : received - issued), officer: demoUsers.find((user) => user.id === transaction.postedBy)?.name ?? transaction.postedBy }];
    }, [] as { transaction: ItemRecord["transactions"][number]; received: number; issued: number; balance: number; officer: string }[]);
  const filteredTallyRows = tallyRows.filter(({ transaction }) => { const date = transaction.occurredAt.slice(0, 10); return (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo); });
  return <div className="dashboard-page item-detail-page">
    <Link className="back-link" href="/dashboard/inventory"><ArrowLeft size={15} /> Back to inventory</Link>
    <div className="page-heading"><div><p className="eyebrow-label">{item.categoryName} / {item.sku}</p><h1>{item.name}</h1><p>Item record and posted stock history.</p></div>{(user?.role === "head-of-stores" || user?.role === "storekeeper") && <Link className="button inventory-add-button" href={`/dashboard/inventory/${item.id}/edit`}><Edit3 size={15} /> Edit item details</Link>}</div>

    <section className="item-detail-summary">
      <article className="detail-metric"><span>Current balance</span><strong>{item.quantity} <small>{item.unit}</small></strong><StockStatusBadges item={item} /></article>
      {user?.role === "director-finance" && <><article className="detail-metric"><span>Stock value</span><strong>{formatCurrency(item.stockValue)}</strong><small>Derived from posted transactions</small></article><article className="detail-metric"><span>Current unit cost</span><strong>{formatCurrency(item.unitValue)}</strong><small>Latest catalog cost</small></article></>}
    </section>

    <section className="surface item-properties"><div className="surface-heading"><div><h2>Item information</h2><p>Catalog details and stock controls</p></div></div><dl className="item-property-grid">
      <div><dt>Item code</dt><dd>{item.sku}</dd></div><div><dt>Category</dt><dd>{item.categoryName}</dd></div><div><dt>Unit of measure</dt><dd>{item.unit}</dd></div><div><dt>Serial tracking</dt><dd>{item.tracksSerialNumbers ? "Enabled" : "Disabled"}</dd></div>
      <div><dt>Minimum quantity</dt><dd>{item.minimumQuantity ?? "Not set"}</dd></div><div><dt>Reorder level</dt><dd>{item.reorderLevel ?? "Not set"}</dd></div><div><dt>Maximum quantity</dt><dd>{item.maximumQuantity ?? "Not set"}</dd></div><div><dt>Lead time</dt><dd>{item.leadTimeDays === undefined ? "Not set" : `${item.leadTimeDays} days`}</dd></div>
    </dl></section>

    <section className="surface item-transactions digital-tally-card"><div className="surface-heading"><div><h2>Digital tally card</h2><p>Article: {item.name} | Stock No.: {item.sku} | Unit: {item.unit} | Minimum Stock: {item.minimumQuantity ?? 0}</p></div><button className="button button-secondary tally-print-button" type="button" onClick={() => window.print()}><Printer size={14} /> Print tally card</button></div><p className="tally-print-meta">Period: {dateFrom || "All dates"} to {dateTo || "Current"} || Printed {new Date().toLocaleDateString("en-GB")}</p>
      <div className="tally-filters"><label><span>From</span><input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} /></label><label><span>To</span><input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} /></label><button type="button" onClick={() => { setDateFrom(""); setDateTo(""); }} disabled={!dateFrom && !dateTo}><CalendarDays size={13} /> Clear dates</button></div>
      {filteredTallyRows.length ? <div className="table-scroll"><table className="data-table tally-table"><thead><tr><th>Date</th><th>From/To</th><th>Receipts</th><th>Issues</th><th>Balance</th><th>Initials</th><th>Invoice or Voucher Number</th>{user?.role === "head-of-stores" && <th>Action</th>}</tr></thead><tbody>{filteredTallyRows.map(({ transaction, received, issued, balance, officer }) => { const initials = officer.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase(); return <tr key={transaction.id}><td>{new Date(transaction.occurredAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</td><td title={transaction.purpose}>{transaction.counterparty ?? transaction.department ?? transaction.receivingOfficer ?? "—"}</td><td>{received ? `${received} ${item.unit}` : "—"}</td><td>{issued ? `${issued} ${item.unit}` : "—"}</td><td><strong>{balance} {item.unit}</strong></td><td>{initials}</td><td>{transaction.reference}{transaction.notes ? <small className="tally-note">{transaction.notes}</small> : null}</td>{user?.role === "head-of-stores" && <td>{transaction.type !== "reversal" && <button className="button button-secondary" type="button" onClick={() => void proposeReversal(transaction.id)}>Propose reversal</button>}</td>}</tr>; })}</tbody></table></div> : <div className="state-message">{record.transactions.length ? "No tally entries in this date range." : "No stock transactions recorded."}</div>}
      {record.transactions.some((transaction) => transaction.attachmentIds.length > 0) && <div className="item-attachments"><h3><Package size={14} /> Supporting attachments</h3>{record.transactions.flatMap((transaction) => transaction.attachmentIds).map((id) => attachments.find((attachment) => attachment.id === id)).filter((attachment) => attachment !== undefined).map((attachment) => <p key={attachment.id}><Tag size={13} />{attachment.fileName}</p>)}</div>}
    </section>
  </div>;
}
