"use client";

import { useAuth } from "../../../components/AuthProvider";
import { ReportsWorkspace } from "./ReportsWorkspace";
import { RoleReports } from "./RoleReports";
import { StorekeeperReports } from "./StorekeeperReports";

export function ReportsRoute() {
  const { user } = useAuth();
  if (user?.role === "storekeeper") return <StorekeeperReports />;
  if (user?.role === "director-finance") return <ReportsWorkspace mode="finance" />;
  if (user?.role === "head-of-stores" || user?.role === "department-user") return <RoleReports />;
  return <section className="surface placeholder-page"><h1>Access restricted</h1><p>Sign in with an authorized role to view reports.</p></section>;
}
