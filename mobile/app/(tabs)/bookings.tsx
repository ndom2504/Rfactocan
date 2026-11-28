import { Link, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  SPACE_TABS,
  classifyBookingStatus,
  type SpaceTab,
} from "@/lib/booking-space";
import { formatDate, formatMoney } from "@/lib/format";
import { bookingStatusLabel, useI18n } from "@/lib/i18n";
import { Badge, Card, ErrorText, Muted, Screen } from "@/components/ui";
import { colors } from "@/lib/theme";

type Booking = {
  id: string;
  status: string;
  senderId?: string;
  seatsCount?: number;
  fareSnapshotJson?: string | null;
  request: { fromCity: string; toCity: string; weightKg: number } | null;
  trip: {
    fromCity?: string;
    toCity?: string;
    departAt: string;
    userId?: string;
    user: { id?: string; displayName: string };
  };
  sender: { displayName: string };
};

type RoleFilter = "all" | "traveler" | "sender";

export default function BookingsScreen() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const [items, setItems] = useState<Booking[]>([]);
  const [pendingRequests, setPendingRequests] = useState(0);
  const [revenue, setRevenue] = useState<
    { currency: string; partnerEarns: number }[]
  >([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<RoleFilter>("all");
  const [tab, setTab] = useState<SpaceTab>("pending");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api<{
        bookings: Booking[];
        space?: {
          pendingRequests?: number;
          revenue?: { currency: string; partnerEarns: number }[];
        };
      }>("/api/bookings");
      setItems(data.bookings ?? []);
      setPendingRequests(data.space?.pendingRequests ?? 0);
      setRevenue(data.space?.revenue ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const visible = useMemo(() => {
    const uid = user?.id;
    return items.filter((item) => {
      if (uid && role === "traveler" && item.trip.userId !== uid && item.trip.user.id !== uid) {
        return false;
      }
      if (uid && role === "sender" && item.senderId !== uid) return false;
      const bucket = classifyBookingStatus(item.status);
      if (tab === "revenue") {
        return (
          Boolean(item.fareSnapshotJson) &&
          bucket !== "cancelled" &&
          (!uid || item.trip.userId === uid || item.trip.user.id === uid)
        );
      }
      return bucket === tab;
    });
  }, [items, role, tab, user?.id]);

  const tabLabel: Record<SpaceTab, string> = {
    active: t("space_tab_active"),
    pending: t("space_tab_pending"),
    confirmed: t("space_tab_confirmed"),
    cancelled: t("space_tab_cancelled"),
    revenue: t("space_tab_revenue"),
  };

  function Chip({
    selected,
    label,
    onPress,
  }: {
    selected: boolean;
    label: string;
    onPress: () => void;
  }) {
    return (
      <Pressable
        onPress={onPress}
        style={{
          paddingVertical: 8,
          paddingHorizontal: 12,
          borderRadius: 999,
          backgroundColor: selected ? colors.accent : colors.surface2,
        }}
      >
        <Text style={{ color: selected ? "#fff" : colors.foreground, fontWeight: "600" }}>
          {label}
        </Text>
      </Pressable>
    );
  }

  return (
    <Screen style={{ paddingBottom: 0 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingBottom: 10 }}
      >
        <Chip
          selected={role === "all"}
          label={t("space_all")}
          onPress={() => setRole("all")}
        />
        <Chip
          selected={role === "traveler"}
          label={t("space_driver")}
          onPress={() => setRole("traveler")}
        />
        <Chip
          selected={role === "sender"}
          label={t("space_client")}
          onPress={() => setRole("sender")}
        />
      </ScrollView>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingBottom: 10 }}
      >
        {SPACE_TABS.map((key) => (
          <Chip
            key={key}
            selected={tab === key}
            label={
              key === "pending" && pendingRequests > 0
                ? `${tabLabel[key]} · ${pendingRequests}`
                : tabLabel[key]
            }
            onPress={() => setTab(key)}
          />
        ))}
      </ScrollView>
      {revenue.length > 0 ? (
        <Muted>
          {t("space_revenue")}:{" "}
          {revenue
            .map((row) => formatMoney(row.partnerEarns, row.currency))
            .join(" · ")}
        </Muted>
      ) : null}
      <ErrorText>{error}</ErrorText>
      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 24 }} />
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(item) => item.id}
          refreshing={loading}
          onRefresh={load}
          ListEmptyComponent={
            <Muted>
              {items.length === 0 ? t("no_bookings_yet") : t("space_no_tab_items")}
            </Muted>
          }
          renderItem={({ item }) => (
            <Link href={`/booking/${item.id}`} asChild>
              <Pressable>
                <Card>
                  <Text
                    style={{
                      fontWeight: "700",
                      fontSize: 16,
                      color: colors.foreground,
                    }}
                  >
                    {item.request?.fromCity ?? item.trip.fromCity} →{" "}
                    {item.request?.toCity ?? item.trip.toCity}
                  </Text>
                  <Muted>
                    Départ {formatDate(item.trip.departAt)} ·{" "}
                    {item.request?.weightKg ?? item.seatsCount ?? 1}{" "}
                    {item.request ? "kg" : "pl."}
                  </Muted>
                  <Muted>
                    {item.sender.displayName} ↔ {item.trip.user.displayName}
                  </Muted>
                  <Badge>{bookingStatusLabel(locale, item.status)}</Badge>
                </Card>
              </Pressable>
            </Link>
          )}
        />
      )}
    </Screen>
  );
}
