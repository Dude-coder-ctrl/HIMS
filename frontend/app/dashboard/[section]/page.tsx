"use client";

import { useParams } from "next/navigation";
import { useAuth } from "../../../components/AuthProvider";
import type { UserRole } from "../../../src/types/domain";

const sections: Record<string, { title: string; roles: UserRole[] }> = {
  inventory: { title: "Inventory", roles: ["storekeeper", "department-user", "hod", "finance", "director-finance", "internal-audit"] },
  transactions: { title: "Store transactions", roles: ["storekeeper"] },
  requisitions: { title: "Requisitions", roles: ["department-user", "hod"] },
  reports: { title: "Reports", roles: ["finance", "director-finance"] },
  finance: { title: "Finance", roles: ["finance", "director-finance"] },
  audit: { title: "Audit trail", roles: ["internal-audit"] },
};

export default function RoleSectionPage() {
  const { section } = useParams<{ section: string }>();
  const { user } = useAuth();
  const page = sections[section];
  if (!page || !user || !page.roles.includes(user.role)) return <section className="surface placeholder-page"><span className="placeholder-mark">HIMS</span><h1>Access restricted</h1><p>This workspace is not available for your demo role.</p></section>;
  return <section className="surface placeholder-page"><span className="placeholder-mark">HIMS</span><h1>{page.title}</h1><p>This Phase 1 workspace is a placeholder. Its workflows will be added in a later phase.</p></section>;
}
