"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { useAuth } from "../../../../components/AuthProvider";
import { inventoryService } from "../../../../src/lib/inventory-service";

type VoucherData = NonNullable<Awaited<ReturnType<typeof inventoryService.getIssueVoucher>>>;
export default function IssueVoucherPage() {
  const params = useParams<{ voucherId: string }>();
  const { user } = useAuth();
  const [voucher, setVoucher] = useState<VoucherData | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { inventoryService.getIssueVoucher(params.voucherId).then(setVoucher).catch(() => setVoucher(null)).finally(() => setLoading(false)); }, [params.voucherId]);
  if (loading) return <div className="route-loading" role="status">Loading issue voucher...</div>;
  if (!voucher) return <section className="surface placeholder-page"><h1>Voucher not found</h1><Link href="/dashboard/issues">Return to issue queue</Link></section>;
  if (!user || (user.role !== "head-of-stores" && user.role !== "storekeeper" && user.role !== "department-user")) return <section className="surface placeholder-page"><h1>Access restricted</h1><p>Only Stores staff and the requesting unit owner can access this issue voucher.</p></section>;
  return <div className="dashboard-page voucher-page"><div className="voucher-toolbar"><Link className="back-link" href={`/dashboard/requisitions/${voucher.requisitionId}`}><ArrowLeft size={15} /> Back to requisition</Link><button className="button inventory-add-button" type="button" onClick={() => window.print()}><Printer size={15} /> Print voucher</button></div>
    <article className="surface printable-voucher"><header className="voucher-heading"><div className="voucher-brand-mark">HTU</div><div><p>Ho Technical University</p><h1>Stores Issue Voucher</h1><span>University Stores and Inventory Management System</span></div><div className="voucher-reference"><small>Voucher No.</small><strong>{voucher.reference}</strong></div></header>
      <div className="voucher-meta-grid"><div><span>Requisition reference</span><strong>{voucher.requisitionReference}</strong></div><div><span>Department</span><strong>{voucher.department}</strong></div><div><span>Receiving officer</span><strong>{voucher.receivingOfficer}</strong></div><div><span>Date issued</span><strong>{new Date(voucher.issuedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}</strong></div><div><span>Issued by</span><strong>{voucher.issuerName}</strong></div></div>
      <div className="table-scroll voucher-table-scroll"><table className="data-table voucher-table"><thead><tr><th>#</th><th>Item code</th><th>Description</th><th>Quantity</th></tr></thead><tbody>{voucher.lines.map((line, index) => <tr key={line.transactionId}><td>{index + 1}</td><td>{line.itemCode}</td><td>{line.itemName}{line.serialNumbers.length > 0 && <small className="voucher-serials">Serials: {line.serialNumbers.join(", ")}</small>}</td><td>{line.quantity} {line.unit}</td></tr>)}</tbody></table></div>
      <p className="voucher-confirmation">I acknowledge receipt of the items listed above in good condition.</p><div className="voucher-signatures"><div><span>{voucher.receivingOfficer}</span><small>Receiving officer signature and date</small></div><div><span>{voucher.issuerName}</span><small>Head of Stores signature and date</small></div><div><span></span><small>Head of Stores / delegate</small></div></div><footer className="voucher-footer">Original: Receiving department <span>·</span> Copy: University Store</footer>
    </article>
  </div>;
}
