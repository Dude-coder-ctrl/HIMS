import Link from "next/link";
import { ArrowUpRight, ClipboardCheck, ClipboardList, PackageCheck, RotateCcw, ShoppingCart, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { DashboardActivity, DashboardActivityCategory } from "../src/lib/dashboard-activity";

export type DashboardActivityPresentation = Pick<DashboardActivity, "id" | "occurredAt" | "description" | "actor" | "category" | "reference" | "status">;

const categoryIcons: Record<DashboardActivityCategory, LucideIcon> = {
  Procurement: ShoppingCart,
  Inventory: PackageCheck,
  Requisitions: ClipboardList,
  Returns: RotateCcw,
  Unserviceable: PackageCheck,
  "Board of Survey": ClipboardCheck,
  Reversals: RotateCcw,
  Financial: Wallet,
};

function displayStatus(status?: string) {
  if (!status) return "";
  return status.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function DashboardActivityRows({ activities, compact = false }: { activities: DashboardActivityPresentation[]; compact?: boolean }) {
  if (!activities.length) return <div className="dashboard-activity-empty"><ClipboardCheck size={19} /><strong>No recent activity</strong><span>New recorded activity will appear here.</span></div>;
  return <ol className={`dashboard-activity-list${compact ? " is-compact" : ""}`}>
    {activities.map((activity) => {
      const Icon = categoryIcons[activity.category];
      return <li className="dashboard-activity-row" key={activity.id}>
        <span className={`dashboard-activity-icon category-${activity.category.toLowerCase().replaceAll(" ", "-")}`}><Icon size={16} /></span>
        <div className="dashboard-activity-copy"><strong>{activity.description}</strong><span>{activity.actor}{activity.reference ? <> · Ref {activity.reference}</> : null}</span></div>
        <div className="dashboard-activity-meta"><span className="dashboard-activity-category">{activity.category}</span>{activity.status && <span className="dashboard-activity-status">{displayStatus(activity.status)}</span>}<time dateTime={activity.occurredAt}>{new Date(activity.occurredAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</time></div>
      </li>;
    })}
  </ol>;
}

export function DashboardActivityPanel({ activities, title, description, href, id }: { activities: DashboardActivityPresentation[]; title: string; description?: string; href?: string; id?: string }) {
  return <section className="surface dashboard-recent-activity">
    <div className="surface-heading" id={id}><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{href && <Link className="dashboard-activity-view-all" href={href}>View All <ArrowUpRight size={14} /></Link>}</div>
    <DashboardActivityRows activities={activities} compact />
  </section>;
}

export function DashboardRecentActivity({ activities, href }: { activities: DashboardActivity[]; href: string }) {
  return <DashboardActivityPanel activities={activities} title="Recent Activity" description="Latest activity recorded in this demo session." href={href} />;
}
