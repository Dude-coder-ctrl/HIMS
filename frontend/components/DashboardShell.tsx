"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { Archive, ChevronDown, ChevronLeft, ClipboardCheck, ClipboardList, FileBarChart, LayoutDashboard, LogOut, Menu, PackageCheck, Search, Settings, Store, Users, WalletCards, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "./AuthProvider";
import { AuthGuard } from "./AuthGuard";
import { NotificationCenter } from "./NotificationCenter";
import { applySettingsToDocument, getSystemConfiguration, getUserSettings, isSystemConfigurationEvent, type SystemConfiguration } from "../src/lib/user-settings";
import type { UserRole } from "../src/types/domain";

type NavLink = { label: string; href: string; icon: typeof LayoutDashboard; roles: UserRole[] };
type NavGroup = { label: string; links: NavLink[] };
const allRoles: UserRole[] = ["department-user", "storekeeper", "head-of-stores", "director-finance", "internal-audit"];
const storeTeam: UserRole[] = ["storekeeper", "head-of-stores"];
const navGroups: NavGroup[] = [
  { label: "Workspace", links: [
    { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, roles: allRoles },
  ] },
  { label: "Store operations", links: [
    { label: "Inventory", href: "/dashboard/inventory", icon: Archive, roles: ["storekeeper", "head-of-stores", "director-finance", "internal-audit"] },
    { label: "Receipts", href: "/dashboard/receipts", icon: PackageCheck, roles: ["storekeeper", "head-of-stores", "director-finance", "internal-audit"] },
    { label: "Requisitions", href: "/dashboard/requisitions", icon: ClipboardList, roles: ["department-user"] },
    { label: "Approvals", href: "/dashboard/approvals", icon: ClipboardCheck, roles: ["head-of-stores"] },
    { label: "Purchase requests", href: "/dashboard/purchase-requests", icon: ClipboardList, roles: ["head-of-stores"] },
    { label: "Issue queue", href: "/dashboard/issues", icon: Store, roles: storeTeam },
    { label: "Department returns", href: "/dashboard/returns", icon: PackageCheck, roles: allRoles },
    { label: "Unserviceable Register", href: "/dashboard/unserviceable", icon: Archive, roles: ["head-of-stores", "director-finance", "internal-audit"] },
    { label: "Request Tracking", href: "/dashboard/reorders", icon: PackageCheck, roles: storeTeam },
    { label: "Board of Survey", href: "/dashboard/board-of-survey", icon: ClipboardCheck, roles: ["head-of-stores", "director-finance", "internal-audit"] },
  ] },
  { label: "Reports & oversight", links: [
    { label: "Expenditure entry", href: "/dashboard/finance", icon: WalletCards, roles: ["head-of-stores"] },
    { label: "Finance reports", href: "/dashboard/finance", icon: WalletCards, roles: ["director-finance"] },
    { label: "Manage users", href: "/dashboard/users", icon: Users, roles: ["head-of-stores"] },
    { label: "Receipts Report", href: "/dashboard/reports/receipts", icon: FileBarChart, roles: ["storekeeper", "head-of-stores"] },
    { label: "Approvals Report", href: "/dashboard/reports/approvals", icon: FileBarChart, roles: ["head-of-stores"] },
    { label: "Purchase Requests Report", href: "/dashboard/reports/purchase-requests", icon: FileBarChart, roles: ["head-of-stores"] },
    { label: "Issue Queue Report", href: "/dashboard/reports/issue-queue", icon: FileBarChart, roles: ["storekeeper", "head-of-stores"] },
    { label: "Department Returns Report", href: "/dashboard/reports/returns", icon: FileBarChart, roles: ["storekeeper", "head-of-stores"] },
    { label: "Unserviceable Register Report", href: "/dashboard/reports/unserviceable", icon: FileBarChart, roles: ["head-of-stores"] },
    { label: "Board of Survey Report", href: "/dashboard/reports/board-of-survey", icon: FileBarChart, roles: ["head-of-stores"] },
  ] },
  { label: "Account", links: [
    { label: "Settings", href: "/dashboard/settings", icon: Settings, roles: allRoles },
  ] },
];
const roleNames: Record<UserRole, string> = { "department-user": "Requesting Unit", "storekeeper": "Storekeeper", "head-of-stores": "Head of Stores", "director-finance": "Finance Director", "internal-audit": "Auditor" };
const COLLAPSE_KEY = "hims.sidebar-collapsed";

export function DashboardShell({ children }: { children: ReactNode }) {
  const { user, signOut, switchRole } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [systemConfiguration, setSystemConfiguration] = useState<SystemConfiguration>(() => getSystemConfiguration());
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({ Workspace: true, "Store operations": true, "Reports & oversight": true, Account: true });

  useEffect(() => {
    const timer = window.setTimeout(() => setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "true"), 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    const onConfigurationChange = (event: Event) => setSystemConfiguration(isSystemConfigurationEvent(event) ? event.detail : getSystemConfiguration());
    const onStorage = (event: StorageEvent) => { if (event.key === "hims.system-configuration.v1") onConfigurationChange(event); };
    window.addEventListener("hims:system-configuration-updated", onConfigurationChange);
    window.addEventListener("storage", onStorage);
    return () => { window.removeEventListener("hims:system-configuration-updated", onConfigurationChange); window.removeEventListener("storage", onStorage); };
  }, []);
  useEffect(() => {
    if (user) applySettingsToDocument(getUserSettings(user.id));
  }, [pathname, user]);
  useEffect(() => {
    if (!user) return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemThemeChange = () => {
      const settings = getUserSettings(user.id);
      if (settings.appearance.theme === "system") applySettingsToDocument(settings);
    };
    media.addEventListener("change", onSystemThemeChange);
    return () => media.removeEventListener("change", onSystemThemeChange);
  }, [user]);
  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setDrawerOpen(false); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);
  useEffect(() => {
    if (!profileOpen) return;
    const onMouseDown = (event: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) setProfileOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [profileOpen]);

  const toggleCollapsed = () => {
    setCollapsed((value) => {
      const next = !value;
      localStorage.setItem(COLLAPSE_KEY, String(next));
      return next;
    });
    setOpenGroups({ Workspace: true, "Store operations": true, "Reports & oversight": true, Account: true });
  };
  const toggleGroup = (label: string) => setOpenGroups((current) => ({ ...current, [label]: !current[label] }));
  const leave = () => { signOut(); router.replace("/"); };
  const initials = user?.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase() || "HU";

  return <AuthGuard><div className={`app-shell${collapsed ? " sidebar-collapsed" : ""}${drawerOpen ? " drawer-open" : ""}`}>
    {drawerOpen && <button className="drawer-overlay" type="button" aria-label="Close navigation" onClick={() => setDrawerOpen(false)} />}
    <aside className="app-sidebar" aria-label="Main navigation">
      <div className="app-brand"><Link href="/dashboard" className="app-brand-link" aria-label="HTU IMS dashboard"><span className="app-logo-image"><Image src={systemConfiguration.logoDataUrl || "/htu-logo.png"} width={40} height={40} alt="" priority unoptimized={Boolean(systemConfiguration.logoDataUrl)} /></span><span className="app-brand-copy"><strong>HTU IMS</strong><small>{systemConfiguration.institutionName || "Stores & inventory"}</small></span></Link><div className="sidebar-brand-actions"><button className="sidebar-collapse-toggle" type="button" onClick={toggleCollapsed} aria-label={collapsed ? "Expand sidebar" : "Minimize sidebar"} title={collapsed ? "Expand sidebar" : "Minimize sidebar"}><ChevronLeft size={17} /><span>{collapsed ? "" : "Minimize"}</span></button><button className="sidebar-mobile-close" type="button" aria-label="Close navigation" onClick={() => setDrawerOpen(false)}><X size={18} /></button></div></div>
      <div className="sidebar-scroll">
        {navGroups.map((group) => {
          const visible = group.links.filter((item) => user && item.roles.includes(user.role));
          const groupId = `sidebar-group-${group.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
          return visible.length ? <section className={`sidebar-group${openGroups[group.label] ? " is-open" : ""}`} key={group.label}><button className="sidebar-caption sidebar-group-toggle" type="button" aria-expanded={Boolean(openGroups[group.label])} aria-controls={groupId} onClick={() => toggleGroup(group.label)}><span>{group.label}</span><ChevronDown size={14} /></button><div className="sidebar-group-content" id={groupId} aria-hidden={!openGroups[group.label]}><nav aria-label={group.label}>{visible.map((item) => { const Icon = item.icon; const active = item.href === "/dashboard" ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`); return <Link className={`shell-link${active ? " is-active" : ""}`} href={item.href} key={item.href} aria-current={active ? "page" : undefined} title={collapsed ? item.label : undefined} data-tooltip={collapsed ? item.label : undefined} tabIndex={openGroups[group.label] || collapsed ? 0 : -1} onClick={() => { setDrawerOpen(false); setProfileOpen(false); }}><Icon size={18} strokeWidth={1.8} /><span className="shell-link-label">{item.label}</span></Link>; })}</nav></div></section> : null;
        })}
      </div>
      <div className="sidebar-account"><span className="account-avatar">{user?.avatarUrl ? <Image src={user.avatarUrl} alt="" width={34} height={34} unoptimized /> : initials}</span><span className="sidebar-account-copy"><strong>{user?.name}</strong><small>{user ? roleNames[user.role] : ""}</small></span><button className="sidebar-logout" type="button" onClick={leave} aria-label="Sign out" title="Sign out"><LogOut size={16} /></button></div>
    </aside>
    <div className="shell-main">
      <header className="shell-topbar">
        <div className="topbar-left"><button className="mobile-menu-button" type="button" aria-label="Open navigation" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(true)}><Menu size={20} /></button><label className="dashboard-search"><Search size={16} /><input aria-label="Search workspace" placeholder="Find anything..." /></label></div>
        <div className="topbar-actions"><label className="role-switcher"><span>Demo role</span><select aria-label="Switch demo role" value={user?.role ?? "head-of-stores"} onChange={(event) => switchRole(event.target.value as UserRole)}>{Object.entries(roleNames).map(([role, name]) => <option key={role} value={role}>{name}</option>)}</select></label>{user && <NotificationCenter key={user.id} user={user} />}<div className="profile-menu-wrap" ref={profileMenuRef}><button className="topbar-profile-button" type="button" aria-label="Open user menu" aria-expanded={profileOpen} onClick={() => setProfileOpen((open) => !open)}><span className="topbar-avatar">{user?.avatarUrl ? <Image src={user.avatarUrl} alt="" width={34} height={34} unoptimized /> : initials}</span><span className="profile-button-copy"><strong>{user?.name}</strong><small>{user ? roleNames[user.role] : ""}</small></span></button>{profileOpen && <div className="profile-dropdown"><div className="profile-dropdown-identity"><strong>{user?.name}</strong><small>{user?.email}</small></div><Link href="/dashboard/settings" onClick={() => setProfileOpen(false)}><Settings size={15} /> Settings</Link><label className="profile-mobile-role">Switch demo role<select value={user?.role ?? "head-of-stores"} onChange={(event) => switchRole(event.target.value as UserRole)}>{Object.entries(roleNames).map(([role, name]) => <option key={role} value={role}>{name}</option>)}</select></label><button type="button" onClick={leave}><LogOut size={15} /> Sign out</button></div>}</div></div>
      </header>
      <main id="main-content" key={`${pathname}:${user?.role ?? "signed-out"}`} className="route-content" tabIndex={-1}>{children}</main>
    </div>
  </div></AuthGuard>;
}
