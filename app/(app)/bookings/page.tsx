import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getRequestLocale } from "@/lib/locale";
import { t, bookingStatusLabel } from "@/lib/i18n";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SpaceTabs } from "@/components/space-tabs";
import {
  classifyBookingStatus,
  parseSpaceTab,
  sumPartnerEarns,
  type SpaceTab,
} from "@/lib/booking-space";
import { formatDate, formatKg, formatMoney } from "@/lib/utils";

type Props = {
  searchParams: Promise<{ as?: string; tab?: string }>;
};

export default async function BookingsPage({ searchParams }: Props) {
  const user = await getSessionUser();
  if (!user) return null;
  const locale = await getRequestLocale();
  const { as: asRaw, tab: tabRaw } = await searchParams;
  const as =
    asRaw === "sender" || asRaw === "traveler" ? asRaw : "all";
  const tab = parseSpaceTab(tabRaw);

  const bookings = await prisma.booking.findMany({
    where: {
      OR: [
        ...(as === "sender" || as === "all" ? [{ senderId: user.id }] : []),
        ...(as === "traveler" || as === "all"
          ? [{ trip: { userId: user.id } }]
          : []),
      ],
    },
    include: {
      request: true,
      payment: true,
      trip: {
        include: {
          user: { select: { displayName: true } },
        },
      },
      sender: { select: { displayName: true } },
    },
    orderBy: { updatedAt: "desc" },
  });

  const [pendingRequests, earnRows] = await Promise.all([
    prisma.booking.count({
      where: { status: "PROPOSED", trip: { userId: user.id } },
    }),
    prisma.booking.findMany({
      where: {
        trip: { userId: user.id },
        status: { notIn: ["REFUSED", "CANCELLED"] },
      },
      select: { fareSnapshotJson: true },
    }),
  ]);
  const revenue = sumPartnerEarns(earnRows.map((row) => row.fareSnapshotJson));

  const counts: Partial<Record<SpaceTab, number>> = {
    pending: pendingRequests,
  };
  const visible = bookings.filter((b) => {
    const bucket = classifyBookingStatus(b.status);
    if (tab === "revenue") {
      return (
        b.trip.userId === user.id &&
        bucket !== "cancelled" &&
        Boolean(b.fareSnapshotJson)
      );
    }
    return bucket === tab;
  });

  function href(next: { as?: string; tab?: SpaceTab }) {
    const params = new URLSearchParams();
    const nextAs = next.as ?? as;
    const nextTab = next.tab ?? tab;
    if (nextAs !== "all") params.set("as", nextAs);
    if (nextTab !== "pending") params.set("tab", nextTab);
    const q = params.toString();
    return q ? `/bookings?${q}` : "/bookings";
  }

  return (
    <div className="space-y-6" data-tour="bookings">
      <div>
        <h1 className="font-[family-name:var(--font-display)] text-3xl font-semibold">
          {t(locale, "bookings_title")}
        </h1>
        <p className="text-[var(--muted)]">{t(locale, "bookings_subtitle")}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Link href={href({ as: "all" })}>
          <Badge
            className={
              as === "all"
                ? "bg-[var(--accent)] text-white"
                : "bg-[var(--surface-2)] text-[var(--foreground)]"
            }
          >
            {t(locale, "space_all")}
          </Badge>
        </Link>
        <Link href={href({ as: "traveler" })}>
          <Badge
            className={
              as === "traveler"
                ? "bg-[var(--accent)] text-white"
                : "bg-[var(--surface-2)] text-[var(--foreground)]"
            }
          >
            {t(locale, "space_driver")}
          </Badge>
        </Link>
        <Link href={href({ as: "sender" })}>
          <Badge
            className={
              as === "sender"
                ? "bg-[var(--accent)] text-white"
                : "bg-[var(--surface-2)] text-[var(--foreground)]"
            }
          >
            {t(locale, "space_client")}
          </Badge>
        </Link>
        {pendingRequests > 0 ? (
          <Badge className="bg-[var(--highlight)] text-white">
            {t(locale, "space_pending_requests")} · {pendingRequests}
          </Badge>
        ) : null}
      </div>

      <SpaceTabs
        locale={locale}
        current={tab}
        hrefFor={(nextTab) => href({ tab: nextTab })}
        counts={counts}
      />

      {revenue.length > 0 ? (
        <Card>
          <CardTitle className="text-base">{t(locale, "space_revenue")}</CardTitle>
          <CardDescription>{t(locale, "space_revenue_hint")}</CardDescription>
          <div className="mt-2 flex flex-wrap gap-2">
            {revenue.map((row) => (
              <Badge key={row.currency}>
                {formatMoney(row.partnerEarns, row.currency)}
              </Badge>
            ))}
          </div>
        </Card>
      ) : null}

      <div className="space-y-3">
        {visible.map((b) => {
          const role =
            b.senderId === user.id
              ? t(locale, "sender")
              : t(locale, "traveler");
          return (
            <Card key={b.id}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">
                    {b.request?.fromCity ?? b.trip.fromCity} →{" "}
                    {b.request?.toCity ?? b.trip.toCity}
                  </CardTitle>
                  <CardDescription>
                    {role} · {formatKg(b.request?.weightKg ?? b.seatsCount ?? 1)} ·{" "}
                    {t(locale, "departure_date")} {formatDate(b.trip.departAt)}
                  </CardDescription>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Badge>{bookingStatusLabel(locale, b.status)}</Badge>
                    {b.status === "AWAITING_PAYMENT" &&
                      b.senderId === user.id && (
                        <Badge className="bg-[var(--accent-soft)] text-[var(--foreground)]">
                          {t(locale, "to_pay")}
                        </Badge>
                      )}
                    {b.payment?.status === "AUTHORIZED" && (
                      <Badge className="bg-[var(--accent-soft)] text-[var(--foreground)]">
                        {t(locale, "funds_held")}
                      </Badge>
                    )}
                    {b.payment?.status === "CAPTURED" && (
                      <Badge className="bg-[var(--accent-soft)] text-[var(--foreground)]">
                        {t(locale, "paid")}
                      </Badge>
                    )}
                  </div>
                </div>
                <Link href={`/bookings/${b.id}`}>
                  <Button variant="outline" size="sm">
                    {b.status === "AWAITING_PAYMENT" && b.senderId === user.id
                      ? t(locale, "pay")
                      : t(locale, "open")}
                  </Button>
                </Link>
              </div>
            </Card>
          );
        })}
        {visible.length === 0 && (
          <p className="text-sm text-[var(--muted)]">
            {bookings.length === 0
              ? t(locale, "no_bookings")
              : t(locale, "space_no_tab_items")}
          </p>
        )}
      </div>
    </div>
  );
}
