"use client";

import Link from "next/link";
import { ArrowRight, Presentation } from "lucide-react";
import type { UserRole } from "../../types/domain";

const guides: Record<UserRole, { intro: string; steps: { label: string; href: string }[] }> = {
  storekeeper: { intro: "Trace a receipt, check an overdue reorder, then review the Board of Survey queue.", steps: [{ label: "Receipts", href: "/dashboard/receipts" }, { label: "Overdue reorder", href: "/dashboard/reorders" }, { label: "Board of Survey", href: "/dashboard/board-of-survey" }] },
  "department-user": { intro: "Follow a request from submission through approval and partial issue.", steps: [{ label: "My requisitions", href: "/dashboard/requisitions" }, { label: "Submitted request", href: "/dashboard/requisitions/REQ-001" }, { label: "Partly issued request", href: "/dashboard/requisitions/REQ-003" }] },
  hod: { intro: "Review a submitted requisition and inspect a survey item awaiting review.", steps: [{ label: "Approval queue", href: "/dashboard/approvals" }, { label: "Board of Survey", href: "/dashboard/board-of-survey" }, { label: "Inventory", href: "/dashboard/inventory" }] },
  finance: { intro: "Compare stock valuation, department issues and supplier receipts.", steps: [{ label: "Finance reports", href: "/dashboard/finance" }, { label: "Receipt records", href: "/dashboard/receipts" }, { label: "Board of Survey", href: "/dashboard/board-of-survey" }] },
  "director-finance": { intro: "Review current valuation, low stock and lead-time performance.", steps: [{ label: "Finance reports", href: "/dashboard/finance" }, { label: "Stock valuation", href: "/dashboard/reports" }, { label: "Board of Survey", href: "/dashboard/board-of-survey" }] },
  "internal-audit": { intro: "Trace a transaction and open linked evidence from the audit workspace.", steps: [{ label: "Audit dashboard", href: "/dashboard/audit" }, { label: "Item history", href: "/dashboard/inventory/ITM-001" }, { label: "Survey records", href: "/dashboard/board-of-survey" }] },
};

export function DemoWalkthrough({ role }: { role: UserRole }) {
  const guide = guides[role];
  return <aside className="demo-walkthrough" aria-label="Client presentation walkthrough">
    <div className="demo-walkthrough-icon"><Presentation size={17} aria-hidden="true" /></div>
    <div className="demo-walkthrough-copy"><strong>Client presentation walkthrough</strong><p>{guide.intro} Preloaded demo data resets when the page is refreshed.</p></div>
    <nav aria-label="Guided demo steps">{guide.steps.map((step, index) => <Link href={step.href} key={step.href}><span>{index + 1}</span>{step.label}<ArrowRight size={12} aria-hidden="true" /></Link>)}</nav>
  </aside>;
}
