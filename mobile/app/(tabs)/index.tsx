import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { type Href, useFocusEffect, useRouter } from "expo-router";
import { AccountMenu } from "@/components/account-menu";
import { CoverBanner } from "@/components/cover-banner";
import { Button, Card, ErrorText } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { bookingStatusLabel, useI18n } from "@/lib/i18n";
import { useOptionalTheme } from "@/lib/theme-context";
import { colors as lightColors } from "@/lib/theme";
import { showIdentityVerified } from "@/lib/kyc";

type Booking = {
  id: string;
  status: string;
  request?: { fromCity?: string | null; toCity?: string | null; weightKg?: number | null } | null;
  trip?: { fromCity?: string | null; toCity?: string | null; weightKg?: number | null } | null;
};

export default function HomeScreen() {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const colors = useOptionalTheme()?.colors ?? lightColors;
  const router = useRouter();
  const [tripsCount, setTripsCount] = useState(0);
  const [requestsCount, setRequestsCount] = useState(0);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setError("");
    try {
      const [tripsRes, requestsRes, bookingsRes] = await Promise.all([
        api<{ trips?: { id: string }[] }>("/api/trips?mine=1"),
        api<{ requests?: { id: string }[] }>("/api/requests?mine=1"),
        api<{ bookings?: Booking[] }>("/api/bookings"),
      ]);
      setTripsCount(tripsRes.trips?.length ?? 0);
      setRequestsCount(requestsRes.requests?.length ?? 0);
      const recent = (bookingsRes.bookings ?? [])
        .filter((b) => b.status !== "CANCELLED" && b.status !== "REFUSED")
        .slice(0, 5);
      setBookings(recent);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("retry"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const rating =
    user?.ratingCount && user.ratingCount > 0 && user.ratingAvg != null
      ? user.ratingAvg.toFixed(1)
      : "—";

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 20, paddingBottom: 40, gap: 24 }}
    >
      <View style={{ alignItems: "center" }}>
        <CoverBanner customUrl={user?.bannerUrl} />
        <View style={{ marginTop: 16, alignItems: "center" }}>
          <AccountMenu size={56} />
        </View>
        <Text
          style={{
            marginTop: 12,
            fontSize: 14,
            color: colors.muted,
            textAlign: "center",
          }}
        >
          {t("hello")},
        </Text>
        <Text
          style={{
            marginTop: 2,
            fontSize: 24,
            fontWeight: "800",
            color: colors.foreground,
            textAlign: "center",
          }}
        >
          {user?.displayName ?? ""}
        </Text>
        {showIdentityVerified(
          user?.identityVerified || user?.kycStatus === "VERIFIED"
        ) ? (
          <Text style={{ marginTop: 4, color: colors.muted, fontWeight: "600" }}>
            {t("verified")}
          </Text>
        ) : null}
      </View>

      <HomeTransportButtons />

      {error ? <ErrorText>{error}</ErrorText> : null}
      {loading ? (
        <View style={{ alignItems: "center", paddingVertical: 16 }}>
          <ActivityIndicator color={colors.accent} />
          <Text style={{ color: colors.muted, marginTop: 8 }}>{t("dashboard_loading")}</Text>
        </View>
      ) : (
        <View style={{ flexDirection: "row", gap: 10, alignItems: "stretch" }}>
          <KpiCard
            label={t("open_trips")}
            value={String(tripsCount)}
            onPress={() => router.push("/(tabs)/trips")}
          />
          <KpiCard
            label={t("open_requests")}
            value={String(requestsCount)}
            onPress={() => router.push("/(tabs)/requests")}
          />
          <KpiCard label={t("avg_rating")} value={rating} />
        </View>
      )}

      <View>
        <Text
          style={{
            fontSize: 20,
            fontWeight: "700",
            color: colors.foreground,
            marginBottom: 12,
          }}
        >
          {t("recent_activity")}
        </Text>
        {bookings.length === 0 ? (
          <Text style={{ color: colors.muted, fontSize: 14 }}>
            {t("no_recent_activity")}
          </Text>
        ) : (
          bookings.map((booking) => {
            const from =
              booking.request?.fromCity || booking.trip?.fromCity || "?";
            const to = booking.request?.toCity || booking.trip?.toCity || "?";
            const weight = booking.request?.weightKg ?? booking.trip?.weightKg;
            return (
              <Card key={booking.id}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        fontWeight: "700",
                        fontSize: 16,
                        color: colors.foreground,
                      }}
                    >
                      {from} → {to}
                    </Text>
                    <Text style={{ color: colors.muted, marginTop: 4 }}>
                      {[
                        weight != null ? `${weight}kg` : null,
                        bookingStatusLabel(locale, booking.status),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => router.push(`/booking/${booking.id}`)}
                    style={{
                      backgroundColor: colors.accent,
                      borderRadius: 8,
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                    }}
                  >
                    <Text style={{ color: colors.white, fontWeight: "700", fontSize: 12 }}>
                      {t("open")}
                    </Text>
                  </Pressable>
                </View>
              </Card>
            );
          })
        )}
      </View>
    </ScrollView>
  );
}

function HomeTransportButtons() {
  const { t } = useI18n();
  const router = useRouter();
  const colors = useOptionalTheme()?.colors ?? lightColors;
  const [open, setOpen] = useState<null | "colis" | "course">(null);

  return (
    <View style={{ gap: 10 }}>
      <Button
        label={t("home_cta_colis")}
        variant="outline"
        onPress={() => setOpen(open === "colis" ? null : "colis")}
      />
      {open === "colis" ? (
        <View
          style={{
            gap: 8,
            padding: 12,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 12,
            backgroundColor: colors.surface,
          }}
        >
          <Text style={{ color: colors.muted, fontSize: 13 }}>
            {t("home_colis_hint")}
          </Text>
          <Button
            label={t("home_colis_carry")}
            onPress={() => router.push("/trip/new?lyft=colis" as Href)}
          />
          <Button
            label={t("home_colis_send")}
            variant="outline"
            onPress={() =>
              router.push("/request/new?need=PARCEL&intent=envoyer" as Href)
            }
          />
          <Button
            label={t("home_colis_receive")}
            variant="outline"
            onPress={() =>
              router.push("/request/new?need=PARCEL&intent=recevoir" as Href)
            }
          />
        </View>
      ) : null}
      <Button
        label={t("home_cta_course")}
        variant="outline"
        onPress={() => setOpen(open === "course" ? null : "course")}
      />
      {open === "course" ? (
        <View
          style={{
            gap: 8,
            padding: 12,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 12,
            backgroundColor: colors.surface,
          }}
        >
          <Text style={{ color: colors.muted, fontSize: 13 }}>
            {t("home_course_hint")}
          </Text>
          <Button
            label={t("home_course_driver")}
            onPress={() => router.push("/trip/new?lyft=course" as Href)}
          />
          <Button
            label={t("home_course_passenger")}
            variant="outline"
            onPress={() =>
              router.push("/request/new?need=PARCEL&intent=course" as Href)
            }
          />
        </View>
      ) : null}
    </View>
  );
}

function KpiCard({
  label,
  value,
  onPress,
}: {
  label: string;
  value: string;
  onPress?: () => void;
}) {
  const colors = useOptionalTheme()?.colors ?? lightColors;
  const inner = (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.surface,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: colors.border,
        padding: 12,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ fontSize: 11, color: colors.muted, textAlign: "center" }}>
        {label}
      </Text>
      <Text
        style={{
          fontSize: 24,
          fontWeight: "800",
          color: colors.foreground,
          marginTop: 4,
          textAlign: "center",
        }}
      >
        {value}
      </Text>
    </View>
  );
  if (!onPress) return inner;
  return (
    <Pressable onPress={onPress} style={{ flex: 1 }}>
      {inner}
    </Pressable>
  );
}
