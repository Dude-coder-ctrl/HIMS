"use client";

import { useAuth } from "../../../../components/AuthProvider";
import { RoleReports } from "../RoleReports";
import { StorekeeperReturnsReport } from "../StorekeeperReturnsReport";

export default function DepartmentReturnsReportPage() {
  const { user } = useAuth();
  if (user?.role === "storekeeper") return <StorekeeperReturnsReport />;
  return <RoleReports mode="returns" />;
}
