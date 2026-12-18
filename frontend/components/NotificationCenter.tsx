"use client";

import { formatUserDate } from "@/src/lib/user-settings";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { inventoryService } from "../src/lib/inventory-service";
import { getUserSettings, isSettingsEvent, type UserSettings } from "../src/lib/user-settings";
import type { InAppNotification, User } from "../src/types/domain";

export function NotificationCenter({ user }: { user: User }) {
  const centerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<InAppNotification[]>([]);
  const [preferences, setPreferences] = useState<UserSettings["notifications"]>(() => getUserSettings(user.id).notifications);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const refresh = useCallback(() => {
    setError(false); setLoading(true);
    return inventoryService.getNotifications(user.id, user.role).then(setNotifications).catch(() => { setNotifications([]); setError(true); }).finally(() => setLoading(false));
  }, [user.id, user.role]);
  useEffect(() => {
    let active = true;
    inventoryService.getNotifications(user.id, user.role).then((value) => { if (active) setNotifications(value); }).catch(() => { if (active) { setNotifications([]); setError(true); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user.id, user.role]);
  useEffect(() => {
    const onSettings = (event: Event) => {
      if (isSettingsEvent(event) && event.detail.userId === user.id) setPreferences(event.detail.settings.notifications);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === `hims.user-settings.v1:${user.id}`) setPreferences(getUserSettings(user.id).notifications);
    };
    window.addEventListener("hims:user-settings-updated", onSettings);
    window.addEventListener("storage", onStorage);
    return () => { window.removeEventListener("hims:user-settings-updated", onSettings); window.removeEventListener("storage", onStorage); };
  }, [user.id]);
  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (centerRef.current && !centerRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);
  const visibleNotifications = notifications.filter((notification) => {
    if (!preferences.inApp) return false;
    const href = notification.href.toLowerCase();
    const content = `${notification.title} ${notification.message}`.toLowerCase();
    const category = content.includes("low stock") || content.includes("minimum stock") || content.includes("reorder level") ? "lowStock"
      : content.includes("reject") ? "rejections"
        : href.includes("issue") || href.includes("voucher") || content.includes("ready for issue") ? "issuedItems"
          : href.includes("purchase-request") || href.includes("reorder") || content.includes("procurement request") ? "procurementRequests"
            : href.includes("approval") || href.includes("requisition") || content.includes("approval") ? "approvals"
              : "system";
    return preferences[category];
  });
  const unread = visibleNotifications.filter((notification) => !notification.isRead).length;
  const markRead = async (id: string) => { await inventoryService.markNotificationRead(id); await refresh(); };
  const markAllRead = async () => { await Promise.all(visibleNotifications.filter((notification) => !notification.isRead).map((notification) => inventoryService.markNotificationRead(notification.id))); await refresh(); };
  if (!preferences.inApp) return null;
  return <div className="notification-center" ref={centerRef}>
    <button className="topbar-icon-button notification-trigger" type="button" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} aria-expanded={open} onClick={() => { setOpen((current) => !current); void refresh(); }}><Bell size={17} />{unread > 0 && <span className="notification-count">{unread > 9 ? "9+" : unread}</span>}</button>
    {open && <section className="notification-popover" aria-label="Notifications"><header><div><strong>Notifications</strong><small>{unread ? `${unread} unread` : "You're all caught up"}</small></div>{unread > 0 && <button type="button" onClick={() => void markAllRead()} aria-label="Mark all notifications read"><CheckCheck size={15} /></button>}</header>
      {error ? <p className="notification-empty" role="alert">Could not load notifications. <button type="button" onClick={() => void refresh()}>Try again</button></p> : loading ? <p className="notification-empty" role="status">Loading notifications...</p> : visibleNotifications.length === 0 ? <p className="notification-empty">No notifications match your preferences.</p> : <div className="notification-list">{visibleNotifications.map((notification) => <Link className={`notification-row${notification.isRead ? " is-read" : ""}`} href={notification.href} key={notification.id} onClick={() => { void markRead(notification.id); setOpen(false); }}><span className={`notification-dot ${notification.tone}`} /><span><strong>{notification.title}</strong><small>{notification.message}</small><time>{formatUserDate(notification.createdAt, { day: "numeric", month: "short" })}</time></span>{!notification.isRead && <i aria-label="Unread" />}</Link>)}</div>}
    </section>}
  </div>;
}
