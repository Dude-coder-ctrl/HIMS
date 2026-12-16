"use client";

import { useAuth } from "../../../components/AuthProvider";
import { CostingWorkspace } from "./FinanceWorkspace";
import { ReportsWorkspace } from "../reports/ReportsWorkspace";
export default function FinanceDashboardPage() {
  const { user } = useAuth();
  if (user?.role === "head-of-stores") return <CostingWorkspace />;
  return <ReportsWorkspace mode="finance" />;
}
