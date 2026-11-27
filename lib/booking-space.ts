export const SPACE_TABS = [
  "active",
  "pending",
  "confirmed",
  "cancelled",
  "revenue",
] as const;

export type SpaceTab = (typeof SPACE_TABS)[number];

const PENDING_BOOKING = new Set(["PROPOSED", "AWAITING_PAYMENT"]);
const CONFIRMED_BOOKING = new Set(["ACCEPTED", "DELIVERED"]);
const ACTIVE_BOOKING = new Set(["HANDED_OVER", "IN_TRANSIT"]);
const CANCELLED_BOOKING = new Set(["REFUSED", "CANCELLED"]);

export function parseSpaceTab(value: string | null | undefined): SpaceTab {
  if (value && (SPACE_TABS as readonly string[]).includes(value)) {
    return value as SpaceTab;
  }
  return "pending";
}

export function classifyBookingStatus(status: string): SpaceTab {
  const s = (status || "").toUpperCase();
  if (PENDING_BOOKING.has(s)) return "pending";
  if (ACTIVE_BOOKING.has(s)) return "active";
  if (CANCELLED_BOOKING.has(s)) return "cancelled";
  if (CONFIRMED_BOOKING.has(s)) return "confirmed";
  return "active";
}

export function classifyTripStatus(input: {
  status: string;
  archivedAt?: string | Date | null;
  pendingCount?: number;
}): SpaceTab {
  if (input.archivedAt) return "cancelled";
  const s = (input.status || "").toUpperCase();
  if (s === "CANCELLED") return "cancelled";
  if (s === "COMPLETED") return "confirmed";
  if ((input.pendingCount ?? 0) > 0) return "pending";
  return "active";
}

export function partnerEarnsFromSnapshot(
  json: string | null | undefined
): { amount: number; currency: string } | null {
  if (!json) return null;
  try {
    const o = JSON.parse(json) as { partnerEarns?: unknown; currency?: unknown };
    const amount = Number(o.partnerEarns);
    if (!Number.isFinite(amount)) return null;
    const currency =
      typeof o.currency === "string" && o.currency.trim()
        ? o.currency.trim().toUpperCase()
        : "CAD";
    return { amount, currency };
  } catch {
    return null;
  }
}

export function sumPartnerEarns(
  snapshots: Array<string | null | undefined>
): { currency: string; partnerEarns: number }[] {
  const byCur = new Map<string, number>();
  for (const json of snapshots) {
    const row = partnerEarnsFromSnapshot(json);
    if (!row) continue;
    byCur.set(row.currency, (byCur.get(row.currency) ?? 0) + row.amount);
  }
  return [...byCur.entries()].map(([currency, partnerEarns]) => ({
    currency,
    partnerEarns: Math.round(partnerEarns * 100) / 100,
  }));
}

const PENDING_NOTIF = new Set([
  "corridor_trip_published",
  "corridor_parcel_published",
  "booking_proposed",
  "booking_application",
  "payment_requested",
  "price_offer",
  "handover_qr",
  "dispute_opened",
  "dispute_admin",
]);
const CONFIRMED_NOTIF = new Set([
  "booking_accepted",
  "payment_authorized",
  "dispute_updated",
  "delivered",
]);
const ACTIVE_NOTIF = new Set(["in_transit", "handed_over", "location_shared"]);
const CANCELLED_NOTIF = new Set(["booking_cancelled", "booking_refused"]);
const REVENUE_NOTIF = new Set(["payout_released"]);

export function classifyNotificationType(type: string | null | undefined): SpaceTab {
  const t = (type || "").trim();
  if (PENDING_NOTIF.has(t)) return "pending";
  if (ACTIVE_NOTIF.has(t)) return "active";
  if (CANCELLED_NOTIF.has(t)) return "cancelled";
  if (REVENUE_NOTIF.has(t)) return "revenue";
  if (CONFIRMED_NOTIF.has(t)) return "confirmed";
  return "pending";
}

export type NotifFilter = SpaceTab | "all" | "unread";

export function parseNotifFilter(value: string | null | undefined): NotifFilter {
  if (value === "all" || value === "unread") return value;
  if (value && (SPACE_TABS as readonly string[]).includes(value)) {
    return value as SpaceTab;
  }
  return "all";
}

export function notificationMatchesFilter(
  item: { type?: string | null; readAt?: string | Date | null },
  filter: NotifFilter
) {
  if (filter === "all") return true;
  if (filter === "unread") return !item.readAt;
  return classifyNotificationType(item.type) === filter;
}
