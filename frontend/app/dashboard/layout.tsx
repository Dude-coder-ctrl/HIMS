import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { DashboardShell } from "../../components/DashboardShell";

export const metadata: Metadata = { title: "HTU IMS" };

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<div className="route-loading" role="status">Loading workspace...</div>}><DashboardShell>{children}</DashboardShell></Suspense>;
}
