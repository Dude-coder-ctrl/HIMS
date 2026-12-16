"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { authService } from "../src/lib/auth-service";
import { setInventoryServiceRole } from "../src/lib/inventory-service";
import type { User, UserRole } from "../src/types/domain";

type AuthContextValue = { user: User | null; loading: boolean; signIn: (role: UserRole) => User | null; signOut: () => void; switchRole: (role: UserRole) => User | null };
const AuthContext = createContext<AuthContextValue | null>(null);
const STORAGE_KEY = "hims.demo-user";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const value = sessionStorage.getItem(STORAGE_KEY);
        if (value) {
          const saved = JSON.parse(value) as User;
          const currentAccount = authService.getDemoUserForRole(saved.role);
          if (currentAccount) {
            setUser(currentAccount);
            setInventoryServiceRole(currentAccount.role, currentAccount.id);
          } else sessionStorage.removeItem(STORAGE_KEY);
        }
      } catch {
        sessionStorage.removeItem(STORAGE_KEY);
      } finally {
        setLoading(false);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  const saveUser = useCallback((role: UserRole) => {
    const next = authService.getDemoUserForRole(role) ?? null;
    if (next) { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next)); setUser(next); setInventoryServiceRole(next.role, next.id); }
    return next;
  }, []);
  const signOut = useCallback(() => { sessionStorage.removeItem(STORAGE_KEY); setUser(null); setInventoryServiceRole("head-of-stores", "USR-001"); }, []);
  const value = useMemo(() => ({ user, loading, signIn: saveUser, switchRole: saveUser, signOut }), [user, loading, saveUser, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
