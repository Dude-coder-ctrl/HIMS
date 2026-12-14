import type { ReactNode } from "react";

export function StatusBadge({ tone = "neutral", children }: { tone?: "success" | "warning" | "danger" | "info" | "neutral" | "purple" | "orange" | "amber"; children: ReactNode }) {
  return <span className={`status-badge status-${tone}`}>{children}</span>;
}
