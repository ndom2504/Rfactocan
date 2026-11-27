"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import type { DictKey, Locale } from "@/lib/i18n";
import { t } from "@/lib/i18n";
import {
  SPACE_TABS,
  notificationMatchesFilter,
  type NotifFilter,
} from "@/lib/booking-space";

type Item = {
  id: string;
  type?: string | null;
  title: string;
  body: string;
  href: string | null;
  readAt: string | null;
  createdAt: string;
};

const FILTER_KEYS: Record<NotifFilter, DictKey> = {
  all: "notif_tab_all",
  unread: "notif_tab_unread",
  active: "space_tab_active",
  pending: "space_tab_pending",
  confirmed: "space_tab_confirmed",
  cancelled: "space_tab_cancelled",
  revenue: "space_tab_revenue",
};

export function NotificationBell({ locale }: { locale: Locale }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [unread, setUnread] = useState(0);
  const [pendingRequests, setPendingRequests] = useState(0);
  const [filter, setFilter] = useState<NotifFilter>("all");
  const [mounted, setMounted] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [panelPos, setPanelPos] = useState<{ top: number; right: number }>({
    top: 72,
    right: 16,
  });

  async function load() {
    const res = await fetch("/api/notifications");
    if (!res.ok) return;
    const data = await res.json();
    setItems(data.notifications ?? []);
    setUnread(data.unread ?? 0);
    setPendingRequests(data.pendingRequests ?? 0);
  }

  useEffect(() => {
    setMounted(true);
    void load();
    const id = setInterval(() => void load(), 20000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!open) return;

    function place() {
      const isNarrow = window.innerWidth < 640;
      setNarrow(isNarrow);
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect || isNarrow) return;
      const right = Math.max(12, window.innerWidth - rect.right);
      const top = Math.min(rect.bottom + 10, window.innerHeight - 120);
      setPanelPos({ top, right });
    }

    place();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function markAllRead() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    });
    await load();
  }

  function close() {
    setOpen(false);
  }

  const panel =
    open && mounted
      ? createPortal(
          <div
            className={
              narrow
                ? "fixed inset-0 z-[200] flex items-center justify-center p-4"
                : "fixed inset-0 z-[200]"
            }
            role="dialog"
            aria-modal="true"
          >
            <button
              type="button"
              className="absolute inset-0 bg-black/40"
              aria-label="Close"
              onClick={close}
            />
            <div
              className={
                narrow
                  ? "relative z-10 flex w-[min(100%,24rem)] max-h-[min(80dvh,32rem)] flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
                  : "absolute flex w-[min(100vw-1.5rem,24rem)] max-h-[min(70vh,28rem)] flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
              }
              style={
                narrow
                  ? undefined
                  : { top: panelPos.top, right: panelPos.right }
              }
            >
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
                <p className="text-base font-semibold">
                  {t(locale, "notifications")}
                  {pendingRequests > 0 ? (
                    <span className="ml-2 text-xs font-normal text-[var(--muted)]">
                      {t(locale, "space_pending_requests")} · {pendingRequests}
                    </span>
                  ) : null}
                </p>
                <div className="flex items-center gap-3">
                  {unread > 0 && (
                    <button
                      type="button"
                      onClick={() => void markAllRead()}
                      className="text-xs text-[var(--foreground)] underline"
                    >
                      {t(locale, "mark_all_read")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={close}
                    className="rounded-md border border-[var(--border)] px-2 py-1 text-xs text-[var(--muted)] hover:text-[var(--foreground)]"
                  >
                    ✕
                  </button>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-1.5 border-b border-[var(--border)] px-3 py-2">
                {(["all", "unread", ...SPACE_TABS] as NotifFilter[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className={`rounded-full px-2 py-0.5 text-[11px] ${
                      filter === key
                        ? "bg-[var(--accent)] text-white"
                        : "bg-[var(--surface-2)] text-[var(--foreground)]"
                    }`}
                  >
                    {t(locale, FILTER_KEYS[key])}
                  </button>
                ))}
              </div>
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
                {items.filter((n) => notificationMatchesFilter(n, filter))
                  .length === 0 && (
                  <p className="py-6 text-center text-sm text-[var(--muted)]">
                    {items.length === 0
                      ? t(locale, "no_notifications")
                      : t(locale, "space_no_tab_items")}
                  </p>
                )}
                {items.filter((n) => notificationMatchesFilter(n, filter)).map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-lg border px-3 py-2.5 text-sm ${
                      n.readAt
                        ? "border-[var(--border)]"
                        : "border-[var(--accent)] bg-[var(--accent-soft)]/40"
                    }`}
                  >
                    {n.href ? (
                      <Link
                        href={n.href}
                        onClick={close}
                        className="font-medium hover:underline"
                      >
                        {n.title}
                      </Link>
                    ) : (
                      <p className="font-medium">{n.title}</p>
                    )}
                    <p className="mt-1 text-xs text-[var(--muted)]">{n.body}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          if (!open) void load();
        }}
        className="relative rounded-md border border-[var(--border)] px-2 py-1 text-sm text-[var(--accent)] hover:text-[var(--accent-hover)]"
        aria-label={t(locale, "notifications")}
        aria-expanded={open}
      >
        🔔
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--highlight)] px-1 text-[10px] text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {panel}
    </>
  );
}
