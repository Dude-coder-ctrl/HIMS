"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "./AuthProvider";
import { getLandingPagesForRole, getUserSettings } from "../src/lib/user-settings";

export function AuthGuard({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const handledAccount = useRef<string | null>(null);
  useEffect(() => {
    if (loading) return;
    if (!user) {
      handledAccount.current = null;
      router.replace("/");
      return;
    }
    const accountKey = `${user.id}:${user.role}`;
    if (handledAccount.current === accountKey) return;
    handledAccount.current = accountKey;
    if (pathname !== "/dashboard") return;
    const preferred = getUserSettings(user.id).dashboard.defaultLandingPage;
    if (preferred !== "/dashboard" && getLandingPagesForRole(user.role).some((page) => page.value === preferred)) router.replace(preferred);
  }, [loading, user, pathname, router]);
  if (loading || !user) return <div className="route-loading" role="status">Loading your workspace...</div>;
  return children;
}
