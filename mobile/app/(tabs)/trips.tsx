import { Link, useFocusEffect, useRouter } from "expo-router";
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
import {
  SPACE_TABS,
  classifyTripStatus,
  type SpaceTab,
} from "@/lib/booking-space";
import { formatDate, formatMoney } from "@/lib/format";
import { bookingStatusLabel, useI18n } from "@/lib/i18n";
import { Badge, Card, ErrorText, Muted, Screen } from "@/components/ui";
import { colors } from "@/lib/theme";

type Trip = {
  id: string;
  fromCity: string;
  toCity: string;
  fromCountry: string;
  toCountry: string;
  departAt: string;
  weightKg: number;
  pricePerKgCad: number;
  currency?: string;
  status: string;
  archivedAt?: string | null;
  pendingCount?: number;
  discussionCount?: number;
  user?: { displayName: string };
};

export default function TripsScreen() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [mine, setMine] = useState(false);
  const [tab, setTab] = useState<SpaceTab>("pending");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const q = mine ? "?mine=1&space=1" : "";
      const data = await api<{ trips: Trip[] }>(`/api/trips${q}`);
      setTrips(data.trips ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    } finally {
      setLoading(false);
    }
  }, [mine]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const visible = useMemo(() => {
    if (!mine) return trips;
    return trips.filter((trip) => {
      const bucket = classifyTripStatus({
        status: trip.status,
        archivedAt: trip.archivedAt,
        pendingCount: trip.pendingCount ?? trip.discussionCount ?? 0,
      });
      if (tab === "revenue") return bucket !== "cancelled";
      return bucket === tab;
    });
  }, [mine, tab, trips]);

  const pendingRequests = trips.reduce(
    (sum, trip) => sum + (trip.pendingCount ?? 0),
    0
  );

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

  const tabLabel: Record<SpaceTab, string> = {
    active: t("space_tab_active"),
    pending: t("space_tab_pending"),
    confirmed: t("space_tab_confirmed"),
    cancelled: t("space_tab_cancelled"),
    revenue: t("space_tab_revenue"),
  };

  return (
    <Screen style={{ paddingBottom: 0 }}>
      <View
        style={{
          flexDirection: "row",
          gap: 8,
          marginBottom: 12,
          alignItems: "center",
        }}
      >
        <Chip selected={!mine} label={t("space_all")} onPress={() => setMine(false)} />
        <Chip
          selected={mine}
          label={t("space_driver")}
          onPress={() => setMine(true)}
        />
        <View style={{ flex: 1 }} />
        <Pressable
          onPress={() => router.push("/trip/new")}
          style={{
            backgroundColor: colors.accent,
            width: 40,
            height: 40,
            borderRadius: 20,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ color: "#fff", fontSize: 22, fontWeight: "700" }}>
            +
          </Text>
        </Pressable>
      </View>
      {mine ? (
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
              {trips.length === 0
                ? "Aucun voyage pour le moment."
                : t("space_no_tab_items")}
            </Muted>
          }
          renderItem={({ item }) => (
            <Link href={`/trip/${item.id}`} asChild>
              <Pressable>
                <Card>
                  <Text
                    style={{
                      fontWeight: "700",
                      fontSize: 16,
                      color: colors.foreground,
                    }}
                  >
                    {item.fromCity} → {item.toCity}
                  </Text>
                  <Muted>
                    {formatDate(item.departAt)} · {item.weightKg} kg ·{" "}
                    {formatMoney(item.pricePerKgCad, item.currency || "CAD")}
                    /kg
                  </Muted>
                  {item.user?.displayName ? (
                    <Muted>{item.user.displayName}</Muted>
                  ) : null}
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
