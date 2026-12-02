import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Chip, ChipRow } from "@/components/chip";
import { api, mediaUrl, uploadFile } from "@/lib/api";
import { IOS_IMAGE_PICKER, prepareImageUpload } from "@/lib/prepare-image";
import { encodeLyftText, withListingPitch } from "@/lib/lyft";
import { RouteMapPicker } from "@/components/route-map-picker";
import {
  encodeNotesWithRoute,
  withRouteMetrics,
  type RoutePath,
} from "@/lib/route-geo";
import { currencyForUser, type MoneyCurrency } from "@/lib/currency";
import { encodeNotesWithQuote, parcelCategoryFromKg } from "@/lib/quote";
import { QuoteCard } from "@/components/quote-card";
import { useServerQuote } from "@/lib/use-server-quote";
import { roadTypesForLyft } from "@/lib/transport";
import { useI18n } from "@/lib/i18n";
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
  const [parcelUrgency, setParcelUrgency] = useState<
    "LOW" | "NORMAL" | "HIGH" | "URGENT"
  >("NORMAL");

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
  const unitCount = Number(weightKg.replace(",", ".")) || 1;
  const parcelCategory = !isRide
    ? parcelCategoryFromKg(unitCount) ?? undefined
    : undefined;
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
          units: unitCount,
          listedSeats: isRide ? unitCount : undefined,
          parcelCategory,
          extras: isRide
            ? undefined
            : {
                urgent:
                  parcelUrgency === "URGENT" || parcelUrgency === "HIGH",
              },
        }
      : null
  );
  const [declaredValue, setDeclaredValue] = useState("");
  const [description, setDescription] = useState("");
  const lyftMeta = {
    kind: (isRide ? "course" : "colis") as const,
    role: (orderSide === "ride"
      ? "passenger"
      : orderSide === "receive"
        ? "receive"
        : "send") as const,
  };

  useEffect(() => {
    const fromCity = route?.from.city?.trim() ?? "";
    const toCity = route?.to.city?.trim() ?? "";
    setDescription((current) =>
      withListingPitch(current, fromCity, toCity, lyftMeta, locale)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route?.from.city, route?.to.city, isRide, orderSide, locale]);
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function pickParcelPhoto() {
    if (photos.length >= 5) return;
    setError("");
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError(t("vehicle_photo_denied"));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync(IOS_IMAGE_PICKER);
    if (result.canceled) return;
    const asset = result.assets[0];
    setUploading(true);
    try {
      const uploaded = await uploadFile(
        "/api/upload",
        await prepareImageUpload({
          ...asset,
          fileName: asset.fileName || `colis-${Date.now()}.jpg`,
        })
      );
      setPhotos((current) => [...current, uploaded.url].slice(0, 5));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("retry"));
    } finally {
      setUploading(false);
    }
  }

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
                  withListingPitch(
                    description,
                    route.from.city,
                    route.to.city,
                    lyftMeta,
                    locale
                  ),
                  lyftMeta
                ),
                withRouteMetrics(route)
              ),
              requestQuote
            ) ?? "",
          urgency: isRide ? "NORMAL" : parcelUrgency,
          photos: isRide ? [] : photos,
          declaredValue: (() => {
            if (isRide) return undefined;
            const n = Number(declaredValue.replace(",", "."));
            return Number.isFinite(n) && n >= 0 ? n : undefined;
          })(),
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
              <Field
                label={isRide ? t("lyft_seats") : "Poids (kg)"}
                keyboardType="decimal-pad"
                value={weightKg}
                onChangeText={setWeightKg}
              />
              {!isRide ? (
                <Field
                  label={t("declared_value")}
                  keyboardType="decimal-pad"
                  value={declaredValue}
                  onChangeText={setDeclaredValue}
                />
              ) : null}
              {!isRide ? (
                <>
                  <Muted>
                    {parcelCategory === "small"
                      ? t("listing_cat_small")
                      : parcelCategory === "medium"
                        ? t("listing_cat_medium")
                        : parcelCategory === "large"
                          ? t("listing_cat_large")
                          : parcelCategory === "xl"
                            ? t("listing_cat_xl")
                            : parcelCategory === "heavy"
                              ? t("listing_cat_heavy")
                              : parcelCategory === "bulk"
                                ? t("listing_cat_bulk")
                                : parcelCategory === "pallet"
                                  ? t("listing_cat_pallet")
                                  : parcelCategory === "freight"
                                    ? t("listing_cat_freight")
                                    : "Poids max 1000 kg pour l’estimation automatique."}
                  </Muted>
                  <ChipRow>
                    {(
                      [
                        ["LOW", "Normal"],
                        ["HIGH", "Urgent"],
                      ] as const
                    ).map(([code, label]) => (
                      <Chip
                        key={code}
                        label={label}
                        selected={
                          code === "LOW"
                            ? parcelUrgency === "LOW" ||
                              parcelUrgency === "NORMAL"
                            : parcelUrgency === "HIGH" ||
                              parcelUrgency === "URGENT"
                        }
                        onPress={() =>
                          setParcelUrgency(code === "LOW" ? "NORMAL" : "HIGH")
                        }
                      />
                    ))}
                  </ChipRow>
                </>
              ) : null}
              <QuoteCard
                quote={requestQuote}
                perspective="client"
                kind={isRide ? "course" : "colis"}
              />
              <Field
                label="Description"
                value={description}
                onChangeText={setDescription}
                multiline
                placeholder={
                  isRide
                    ? "Heure souhaitée, bagages, précisions pour le conducteur…"
                    : "Documents, vêtements, dimensions approximatives…"
                }
              />
              <Muted>{t("listing_pitch_hint")}</Muted>
              {!isRide ? (
                <View style={{ marginBottom: 12, gap: 8 }}>
                  <Text
                    style={{
                      color: colors.foreground,
                      fontWeight: "700",
                      fontSize: 14,
                    }}
                  >
                    {t("parcel_photos")}
                  </Text>
                  <Button
                    label={
                      uploading
                        ? t("uploading")
                        : photos.length >= 5
                          ? t("parcel_photos")
                          : t("add_photo")
                    }
                    variant="outline"
                    onPress={() => void pickParcelPhoto()}
                    loading={uploading}
                    disabled={uploading || photos.length >= 5}
                  />
                  {photos.length > 0 ? (
                    <View
                      style={{
                        flexDirection: "row",
                        flexWrap: "wrap",
                        gap: 8,
                      }}
                    >
                      {photos.map((url) => (
                        <View key={url} style={{ width: 88 }}>
                          <Image
                            source={{ uri: mediaUrl(url) }}
                            style={{
                              width: 88,
                              height: 88,
                              borderRadius: 10,
                            }}
                          />
                          <Pressable
                            onPress={() =>
                              setPhotos((current) =>
                                current.filter((item) => item !== url)
                              )
                            }
                            style={{ marginTop: 4 }}
                          >
                            <Text
                              style={{
                                color: colors.danger,
                                fontWeight: "700",
                                fontSize: 12,
                              }}
                            >
                              {t("remove_photo")}
                            </Text>
                          </Pressable>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
              ) : null}
              <ErrorText>{error}</ErrorText>
              <Button label="Publier" onPress={submitParcel} loading={loading} />
            </>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
