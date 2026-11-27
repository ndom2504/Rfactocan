import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { isIdentityVerificationEnabled, userSatisfiesKyc } from "@/lib/kyc-policy";
import { prisma } from "@/lib/prisma";
import { getRequestLocale } from "@/lib/locale";
import { t, bookingStatusLabel } from "@/lib/i18n";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AmbassadorEarnPanel } from "@/components/ambassador-earn-panel";
import { DashboardWelcomeBanner } from "@/components/dashboard-welcome-banner";
import { HomeTransportCtas } from "@/components/home-transport-ctas";
import { DashboardAppTest } from "@/components/dashboard-app-test";
import { getAmbassadorKpis } from "@/lib/ambassador-stats";
import { formatDate, formatKg } from "@/lib/utils";
import { getCountryName } from "@/lib/corridors";
import { androidTesterUrl, iosTesterUrl } from "@/lib/store-testing";
import { ensureMemberCode, publicDisplayName } from "@/lib/member-code";

export default async function DashboardPage() {
  const user = await getSessionUser();
  if (!user) return null;
  const locale = await getRequestLocale();

  const showAmbassadorEarn =
    user.isAmbassador && Boolean(user.agentCode);

  const [trips, requests, bookings, ambassadorKpis, ambProfile] =
    await Promise.all([
      prisma.trip.count({ where: { userId: user.id, status: "OPEN" } }),
      prisma.parcelRequest.count({
        where: { userId: user.id, status: "OPEN" },
      }),
      prisma.booking.findMany({
        where: {
          OR: [{ senderId: user.id }, { trip: { userId: user.id } }],
          status: { notIn: ["CANCELLED", "REFUSED"] },
        },
        include: {
          request: true,
          trip: true,
        },
        orderBy: { updatedAt: "desc" },
        take: 5,
      }),
      showAmbassadorEarn
        ? getAmbassadorKpis(user.id).catch((e) => {
            console.error("Dashboard ambassador KPIs failed:", e);
            return null;
          })
        : Promise.resolve(null),
      prisma.user.findUnique({
        where: { id: user.id },
        select: { memberCode: true, displayName: true },
      }),
    ]);

  const memberCode =
    ambProfile?.memberCode ?? (await ensureMemberCode(user.id));
  const homeName = publicDisplayName(
    ambProfile?.displayName || user.displayName,
    memberCode
  );

  return (
    <div>
      <DashboardWelcomeBanner
        userId={user.id}
        displayName={homeName}
        avatarUrl={user.avatarUrl}
        bannerUrl={user.bannerUrl}
        kycVerified={isIdentityVerificationEnabled() && userSatisfiesKyc(user)}
      />

      <div className="mx-auto max-w-6xl space-y-8 px-6 py-8">
      <DashboardAppTest
        locale={locale}
        iosUrl={iosTesterUrl()}
        androidUrl={androidTesterUrl()}
      />

      {showAmbassadorEarn && user.agentCode ? (
        <AmbassadorEarnPanel
          agentCode={user.agentCode}
          displayName={user.displayName}
          initialKpis={ambassadorKpis ?? undefined}
          collapsedByDefault
        />
      ) : null}

      <HomeTransportCtas />

      <div className="grid gap-4 sm:grid-cols-3" data-tour="stats">
        <Card className="text-center">
          <CardDescription>{t(locale, "open_trips")}</CardDescription>
          <CardTitle className="mt-2 text-3xl">{trips}</CardTitle>
        </Card>
        <Card className="text-center">
          <CardDescription>{t(locale, "open_requests")}</CardDescription>
          <CardTitle className="mt-2 text-3xl">{requests}</CardTitle>
        </Card>
        <Card className="text-center">
          <CardDescription>{t(locale, "avg_rating")}</CardDescription>
          <CardTitle className="mt-2 text-3xl">
            {user.ratingCount ? user.ratingAvg.toFixed(1) : "—"}
          </CardTitle>
        </Card>
      </div>

      <section data-tour="activity">
        <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold">
          {t(locale, "recent_activity")}
        </h2>
        <div className="mt-4 space-y-3">
          {bookings.length === 0 && (
            <p className="text-sm text-[var(--muted)]">
              {t(locale, "no_bookings_yet")}
            </p>
          )}
          {bookings.map((b) => (
            <Link key={b.id} href={`/bookings/${b.id}`}>
              <Card className="mb-3 transition hover:border-[var(--accent)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">
                      {b.request?.fromCity ?? b.trip.fromCity} →{" "}
                      {b.request?.toCity ?? b.trip.toCity} (
                      {getCountryName(b.request?.toCountry ?? b.trip.toCountry)})
                    </CardTitle>
                    <CardDescription>
                      {formatKg(b.request?.weightKg ?? b.seatsCount ?? 1)} ·{" "}
                      {formatDate(b.trip.departAt)} ·{" "}
                      {bookingStatusLabel(locale, b.status)}
                    </CardDescription>
                  </div>
                  <Button variant="outline" size="sm">
                    {t(locale, "open")}
                  </Button>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      </section>
      </div>
    </div>
  );
}
