"use client";

import { useParams } from "next/navigation";
import { useAuth } from "../../../components/AuthProvider";
import type { UserRole } from "../../../src/types/domain";

const sections: Record<string, { title: string; roles: UserRole[] }> = {
  inventory: { title: "Inventory", roles: ["head-of-stores", "storekeeper", "department-user", "director-finance", "internal-audit"] },
  transactions: { title: "Store transactions", roles: ["head-of-stores"] },
  requisitions: { title: "Requisitions", roles: ["department-user"] },
  reports: { title: "Reports", roles: ["director-finance"] },
  finance: { title: "Finance", roles: ["director-finance"] },
  audit: { title: "Audit trail", roles: ["internal-audit"] },
};

export default function RoleSectionPage() {
  const { section } = useParams<{ section: string }>();
  const { user } = useAuth();
  const page = sections[section];
  if (!page || !user || !page.roles.includes(user.role)) return <section className="surface placeholder-page"><span className="placeholder-mark">HTU IMS</span><h1>Access restricted</h1><p>This workspace is not available for your demo role.</p></section>;
  return <section className="surface placeholder-page"><span className="placeholder-mark">HTU IMS</span><h1>{page.title}</h1><p>This Phase 1 workspace is a placeholder. Its workflows will be added in a later phase.</p></section>;
}
