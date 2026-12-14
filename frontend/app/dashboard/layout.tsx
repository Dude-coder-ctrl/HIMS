import type { ReactNode } from "react";
import { Suspense } from "react";
import { DashboardShell } from "../../components/DashboardShell";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<div className="route-loading" role="status">Loading workspace...</div>}><DashboardShell>{children}</DashboardShell></Suspense>;
}
