import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n";
import { formatDate } from "@/lib/format";
import {
  Badge,
  Button,
  Card,
  ErrorText,
  Muted,
  Screen,
  Title,
} from "@/components/ui";
import { colors } from "@/lib/theme";
import { publicListingNotes } from "@/lib/encoded-notes";

type RequestDetail = {
  id: string;
  userId: string;
  fromCity: string;
  toCity: string;
  fromCountry: string;
  toCountry: string;
  weightKg: number;
  description: string;
  urgency: string;
  status: string;
  desiredDate?: string | null;
  user: { displayName: string };
};

export default function RequestDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const [request, setRequest] = useState<RequestDetail | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const reqData = await api<{ request: RequestDetail }>(
        `/api/requests/${id}`
      );
      setRequest(reqData.request);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function carry() {
    if (!request) return;
    setApplying(true);
    setError("");
    try {
      const data = await api<{ booking: { id: string } }>(
        `/api/requests/${request.id}/carry`,
        { method: "POST" }
      );
      router.push(`/booking/${data.booking.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossible de transporter");
    } finally {
      setApplying(false);
    }
  }

  if (loading) {
    return (
      <Screen>
        <ActivityIndicator color={colors.accent} />
      </Screen>
    );
  }

  if (!request) {
    return (
      <Screen>
        <ErrorText>{error || "Demande introuvable"}</ErrorText>
      </Screen>
    );
  }

  const isOwner = user?.id === request.userId;

  return (
    <Screen>
      <ScrollView>
        <Title>
          {request.fromCity} → {request.toCity}
        </Title>
        <Card>
          <Muted>
            {request.weightKg} kg
            {request.desiredDate
              ? ` · souhaité ${formatDate(request.desiredDate)}`
              : ""}
          </Muted>
          <Muted>Expéditeur : {request.user.displayName}</Muted>
          <Badge>
            {request.status === "OPEN"
              ? "Ouvert"
              : request.status === "CANCELLED"
                ? "Annulé"
                : request.status}
          </Badge>
          <Text
            style={{ marginTop: 10, color: colors.foreground, lineHeight: 22 }}
          >
            {publicListingNotes(request.description)}
          </Text>
        </Card>

        {!isOwner ? (
          <Card>
            <Text style={{ fontWeight: "700", color: colors.foreground }}>
              {t("parcel_carry")}
            </Text>
            <Muted>{t("parcel_carry_hint")}</Muted>
            <ErrorText>{error}</ErrorText>
            <Button
              label={t("parcel_carry")}
              onPress={carry}
              loading={applying}
            />
          </Card>
        ) : (
          <View>
            <Muted>{t("parcel_owner_wait")}</Muted>
            <Button
              label={t("edit")}
              variant="outline"
              onPress={() => router.push(`/request/${id}/edit`)}
            />
            <ErrorText>{error}</ErrorText>
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}
