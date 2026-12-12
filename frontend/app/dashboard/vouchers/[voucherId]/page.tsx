"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { useAuth } from "../../../../components/AuthProvider";
import { inventoryService } from "../../../../src/lib/inventory-service";
import { formatCurrency } from "../../../../src/lib/money";

type VoucherData = NonNullable<Awaited<ReturnType<typeof inventoryService.getIssueVoucher>>>;
export default function IssueVoucherPage() {
  const params = useParams<{ voucherId: string }>();
  const { user } = useAuth();
  const [voucher, setVoucher] = useState<VoucherData | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { inventoryService.getIssueVoucher(params.voucherId).then(setVoucher).finally(() => setLoading(false)); }, [params.voucherId]);
  if (loading) return <div className="route-loading" role="status">Loading issue voucher...</div>;
  if (!voucher) return <section className="surface placeholder-page"><h1>Voucher not found</h1><Link href="/dashboard/issues">Return to issue queue</Link></section>;
  if (user?.role !== "storekeeper") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>Only the storekeeper can access the issue voucher.</p></section>;
  const total = voucher.lines.reduce((sum, line) => sum + line.quantity * line.unitValue, 0);
  return <div className="dashboard-page voucher-page"><div className="voucher-toolbar"><Link className="back-link" href={`/dashboard/requisitions/${voucher.requisitionId}`}><ArrowLeft size={15} /> Back to requisition</Link><button className="button inventory-add-button" type="button" onClick={() => window.print()}><Printer size={15} /> Print voucher</button></div>
    <article className="surface printable-voucher"><header className="voucher-heading"><div className="voucher-brand-mark">HTU</div><div><p>HO TECHNICAL UNIVERSITY</p><h1>STORES ISSUE VOUCHER</h1><span>University Stores and Inventory Management System</span></div><div className="voucher-reference"><small>Voucher no.</small><strong>{voucher.reference}</strong></div></header>
      <div className="voucher-meta-grid"><div><span>Requisition reference</span><strong>{voucher.requisitionReference}</strong></div><div><span>Department</span><strong>{voucher.department}</strong></div><div><span>Receiving officer</span><strong>{voucher.receivingOfficer}</strong></div><div><span>Date issued</span><strong>{new Date(voucher.issuedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}</strong></div><div><span>Issued by</span><strong>{user.name}</strong></div></div>
      <div className="table-scroll voucher-table-scroll"><table className="data-table voucher-table"><thead><tr><th>#</th><th>Item code</th><th>Description</th><th>Quantity</th><th>Unit value</th><th>Line value</th></tr></thead><tbody>{voucher.lines.map((line, index) => <tr key={line.transactionId}><td>{index + 1}</td><td>{line.itemCode}</td><td>{line.itemName}{line.serialNumbers.length > 0 && <small className="voucher-serials">Serials: {line.serialNumbers.join(", ")}</small>}</td><td>{line.quantity} {line.unit}</td><td>{formatCurrency(line.unitValue)}</td><td>{formatCurrency(line.quantity * line.unitValue)}</td></tr>)}</tbody><tfoot><tr><th colSpan={5}>Total issued value</th><th>{formatCurrency(total)}</th></tr></tfoot></table></div>
      <p className="voucher-confirmation">I acknowledge receipt of the items listed above in good condition.</p><div className="voucher-signatures"><div><span>{voucher.receivingOfficer}</span><small>Receiving officer signature and date</small></div><div><span>{user.name}</span><small>Storekeeper signature and date</small></div><div><span></span><small>Head of Department / delegate</small></div></div><footer className="voucher-footer">Original: Receiving department <span>·</span> Copy: University Store</footer>
    </article>
  </div>;
}
