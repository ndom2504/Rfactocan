import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text } from "react-native";
import { Chip, ChipRow } from "@/components/chip";
import { CountryCityFields } from "@/components/geo-fields";
import { api } from "@/lib/api";
import { encodeLyftText } from "@/lib/lyft";
import { RouteMapPicker } from "@/components/route-map-picker";
import {
  encodeNotesWithRoute,
  withRouteMetrics,
  type RoutePath,
} from "@/lib/route-geo";
import { currencyForUser, type MoneyCurrency } from "@/lib/currency";
import { encodeNotesWithQuote } from "@/lib/quote";
import { QuoteCard } from "@/components/quote-card";
import { useServerQuote } from "@/lib/use-server-quote";
import { roadTypesForLyft } from "@/lib/transport";
import { useI18n } from "@/lib/i18n";
import {
  JOB_EXPERIENCE_LEVELS,
  JOB_SECTORS,
} from "@/lib/jobs-catalog";
import { useOptionalTheme } from "@/lib/theme-context";
import { colors as lightColors } from "@/lib/theme";
import {
  Button,
  ErrorText,
  Field,
  Muted,
  Screen,
  Title,
} from "@/components/ui";

export default function NewRequestScreen() {
  const router = useRouter();
  const { t, locale } = useI18n();
  const colors = useOptionalTheme()?.colors ?? lightColors;
  const params = useLocalSearchParams<{ need?: string; intent?: string }>();
  const isJobOffer = String(params.need || "").toUpperCase() === "JOB_OFFER";
  const intent = String(params.intent || "");
  const isRide = intent === "course";
  const orderSide =
    intent === "course"
      ? "ride"
      : intent === "recevoir"
        ? "receive"
        : "send";

  const [route, setRoute] = useState<RoutePath | null>(null);
  const [quoteCurrency, setQuoteCurrency] = useState<MoneyCurrency>("CAD");
  const [weightKg, setWeightKg] = useState(isRide ? "1" : "5");

  useEffect(() => {
    void api<{
      user?: { preferredCurrency?: string; country?: string | null };
    }>("/api/profile")
      .then((data) => {
        setQuoteCurrency(
          currencyForUser(data.user?.preferredCurrency, data.user?.country)
        );
      })
      .catch(() => {});
  }, []);
  const [transportType, setTransportType] = useState("CAR");
  const typeOptions = roadTypesForLyft(isRide ? "course" : "colis");
  const measured = route ? withRouteMetrics(route) : null;
  const requestQuote = useServerQuote(
    measured
      ? {
          kind: isRide ? "course" : "colis",
          carrierType: "particulier",
          transportType,
          fromCountry: measured.from.country,
          toCountry: measured.to.country,
          currency: quoteCurrency,
          distanceKm: measured.distanceKm ?? 0,
          durationMin: measured.durationMin ?? 1,
          units: Number(weightKg.replace(",", ".")) || 1,
        }
      : null
  );
  const [description, setDescription] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [jobSector, setJobSector] = useState<(typeof JOB_SECTORS)[number]["id"]>(
    JOB_SECTORS[0].id
  );
  const [jobExperience, setJobExperience] = useState<
    (typeof JOB_EXPERIENCE_LEVELS)[number]["id"]
  >(JOB_EXPERIENCE_LEVELS[0].id);
  const [jobDiploma, setJobDiploma] = useState("");
  const [jobCountry, setJobCountry] = useState("CA");
  const [jobCity, setJobCity] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submitParcel() {
    setLoading(true);
    setError("");
    try {
      if (!route) {
        setError(t("map_need_route"));
        setLoading(false);
        return;
      }
      if (!requestQuote) {
        setError(t("quote_need_route"));
        setLoading(false);
        return;
      }
      const data = await api<{ request: { id: string } }>("/api/requests", {
        method: "POST",
        body: JSON.stringify({
          needType: "PARCEL",
          orderSide,
          fromCountry: route.from.country,
          fromCity: route.from.city,
          toCountry: route.to.country,
          toCity: route.to.city,
          weightKg: Number(weightKg),
          transportMode: "ROAD",
          transportType,
          description:
            encodeNotesWithQuote(
              encodeNotesWithRoute(
                encodeLyftText(
                  description.trim() || (isRide ? "Course passager" : "Colis"),
                  {
                    kind: isRide ? "course" : "colis",
                    role:
                      orderSide === "ride"
                        ? "passenger"
                        : orderSide === "receive"
                          ? "receive"
                          : "send",
                  }
                ),
                withRouteMetrics(route)
              ),
              requestQuote
            ) ?? "",
          urgency: "NORMAL",
        }),
      });
      router.replace(`/request/${data.request.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    } finally {
      setLoading(false);
    }
  }

  async function submitJobOffer() {
    if (jobTitle.trim().length < 2) {
      setError("Indiquez l’intitulé du poste.");
      return;
    }
    if (!jobCountry.trim() || jobCity.trim().length < 2) {
      setError("Indiquez le pays et la ville.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await api<{ request: { id: string } }>("/api/requests", {
        method: "POST",
        body: JSON.stringify({
          needType: "JOB_OFFER",
          jobTitle: jobTitle.trim(),
          jobSector,
          jobExperience,
          jobDiploma: jobDiploma.trim() || undefined,
          country: jobCountry.trim().toUpperCase(),
          city: jobCity.trim(),
          description: description.trim(),
          urgency: "NORMAL",
        }),
      });
      router.replace(`/request/${data.request.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView keyboardShouldPersistTaps="handled">
          {isJobOffer ? (
            <>
              <Title>{t("order_need_job_offer")}</Title>
              <Muted>{t("order_need_job_offer_hint")}</Muted>
              <Field
                label={t("job_title_offer")}
                value={jobTitle}
                onChangeText={(v) => setJobTitle(v.slice(0, 120))}
                placeholder="Ex. Développeur full-stack"
              />
              <Text
                style={{
                  fontWeight: "700",
                  color: colors.foreground,
                  marginTop: 6,
                  marginBottom: 8,
                }}
              >
                {t("job_sector")}
              </Text>
              <ChipRow>
                {JOB_SECTORS.map((item) => (
                  <Chip
                    key={item.id}
                    label={locale === "en" ? item.labelEn : item.labelFr}
                    selected={jobSector === item.id}
                    onPress={() => setJobSector(item.id)}
                  />
                ))}
              </ChipRow>
              <Text
                style={{
                  fontWeight: "700",
                  color: colors.foreground,
                  marginTop: 10,
                  marginBottom: 8,
                }}
              >
                {t("job_experience")}
              </Text>
              <ChipRow>
                {JOB_EXPERIENCE_LEVELS.map((item) => (
                  <Chip
                    key={item.id}
                    label={locale === "en" ? item.labelEn : item.labelFr}
                    selected={jobExperience === item.id}
                    onPress={() => setJobExperience(item.id)}
                  />
                ))}
              </ChipRow>
              <Field
                label={t("job_diploma")}
                value={jobDiploma}
                onChangeText={(v) => setJobDiploma(v.slice(0, 160))}
                placeholder={t("job_diploma_placeholder")}
              />
              <CountryCityFields
                country={jobCountry}
                city={jobCity}
                onCountry={setJobCountry}
                onCity={setJobCity}
              />
              <Field
                label={t("description")}
                value={description}
                onChangeText={setDescription}
                multiline
                placeholder="Missions, profil recherché…"
              />
              <ErrorText>{error}</ErrorText>
              <Button
                label={t("publish")}
                onPress={() => void submitJobOffer()}
                loading={loading}
              />
            </>
          ) : (
            <>
              <Title>
                {isRide
                  ? t("new_request_course_title")
                  : intent === "recevoir"
                    ? t("home_colis_receive")
                    : t("home_colis_send")}
              </Title>
              <Muted>
                {isRide
                  ? t("new_request_course_subtitle")
                  : "Décrivez le colis à envoyer ou à recevoir."}
              </Muted>
              <ChipRow>
                {typeOptions.map((opt) => (
                  <Chip
                    key={opt.code}
                    label={locale === "en" ? opt.labelEn : opt.labelFr}
                    selected={transportType === opt.code}
                    onPress={() => setTransportType(opt.code)}
                  />
                ))}
              </ChipRow>
              <RouteMapPicker
                onChange={setRoute}
                pickupLabel={
                  intent === "recevoir" && !isRide
                    ? t("map_dropoff")
                    : t("map_pickup")
                }
              />
              <QuoteCard
                quote={requestQuote}
                perspective="client"
                kind={isRide ? "course" : "colis"}
              />
              <Field
                label={isRide ? t("lyft_seats") : "Poids (kg)"}
                keyboardType="decimal-pad"
                value={weightKg}
                onChangeText={setWeightKg}
              />
              <Field
                label="Description"
                value={description}
                onChangeText={setDescription}
                multiline
                placeholder="Documents et vêtements pour la famille…"
              />
              <ErrorText>{error}</ErrorText>
              <Button label="Publier" onPress={submitParcel} loading={loading} />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
