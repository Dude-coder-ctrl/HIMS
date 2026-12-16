"use client";

import Link from "next/link";
import { ArrowRight, Presentation } from "lucide-react";
import type { UserRole } from "../../types/domain";

const guides: Record<UserRole, { intro: string; steps: { label: string; href: string }[] }> = {
  "department-user": { intro: "Follow a request from submission through approval and partial issue.", steps: [{ label: "My requisitions", href: "/dashboard/requisitions" }, { label: "Submitted request", href: "/dashboard/requisitions/REQ-001" }, { label: "Partly issued request", href: "/dashboard/requisitions/REQ-003" }] },
  "storekeeper": { intro: "Receive stock, issue approved requests and track supplier orders.", steps: [{ label: "Goods receipts", href: "/dashboard/receipts" }, { label: "Issue queue", href: "/dashboard/issues" }, { label: "Request Tracking", href: "/dashboard/reorders" }] },
  "head-of-stores": { intro: "Review requisitions, manage stock and supervise stores operations.", steps: [{ label: "Approval queue", href: "/dashboard/approvals" }, { label: "Request Tracking", href: "/dashboard/reorders" }, { label: "Board of Survey", href: "/dashboard/board-of-survey" }] },
  "director-finance": { intro: "Review current valuation, low stock and lead-time performance.", steps: [{ label: "Finance reports", href: "/dashboard/finance" }, { label: "Stock valuation", href: "/dashboard/reports" }, { label: "Board of Survey", href: "/dashboard/board-of-survey" }] },
  "internal-audit": { intro: "Review stock transactions and trace linked records in read-only mode.", steps: [{ label: "Dashboard", href: "/dashboard" }, { label: "Item history", href: "/dashboard/inventory/ITM-001" }, { label: "Survey records", href: "/dashboard/board-of-survey" }] },
};

export function DemoWalkthrough({ role }: { role: UserRole }) {
  const guide = guides[role];
  return <aside className="demo-walkthrough" aria-label="Client presentation walkthrough">
    <div className="demo-walkthrough-icon"><Presentation size={17} aria-hidden="true" /></div>
    <div className="demo-walkthrough-copy"><strong>Client presentation walkthrough</strong><p>{guide.intro} Preloaded demo data resets when the page is refreshed.</p></div>
    <nav aria-label="Guided demo steps">{guide.steps.map((step, index) => <Link href={step.href} key={step.href}><span>{index + 1}</span>{step.label}<ArrowRight size={12} aria-hidden="true" /></Link>)}</nav>
  </aside>;
}
