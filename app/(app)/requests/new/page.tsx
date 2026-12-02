"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { DateField } from "@/components/corridor-fields";
import { TransportFields } from "@/components/transport-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/components/locale-provider";
import {
  loadUserIntent,
  saveUserIntent,
  type OrderIntent,
} from "@/lib/user-intent";
import { roadTypesForLyft, type TransportMode } from "@/lib/transport";
import { currencyForUser, type MoneyCurrency } from "@/lib/currency";
import { encodeNotesWithQuote, type QuoteUrgency } from "@/lib/quote";
import { QuoteCard } from "@/components/quote-card";
import { useServerQuote } from "@/components/use-server-quote";
import { encodeLyftText, withListingPitch } from "@/lib/lyft";
import {
  parcelCategoryFromKg,
  parcelCategoryLabelKey,
} from "@/lib/listing-card";
import { RouteMapPicker } from "@/components/route-map-picker";
import {
  encodeNotesWithRoute,
  withRouteMetrics,
  type RoutePath,
} from "@/lib/route-geo";

export default function NewRequestPage() {
  return (
    <Suspense>
      <NewRequestForm />
    </Suspense>
  );
}

function NewRequestForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { t, urgency, locale } = useI18n();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [orderIntent, setOrderIntent] = useState<OrderIntent>(() =>
    params.get("intent") === "recevoir" ? "recevoir" : "envoyer"
  );
  const isRide = params.get("intent") === "course";
  const [transportMode, setTransportMode] = useState<TransportMode>("ROAD");
  const [transportType, setTransportType] = useState("CAR");
  const [units, setUnits] = useState(isRide ? "1" : "5");
  const [quoteCurrency, setQuoteCurrency] = useState<MoneyCurrency>("CAD");
  const [parcelUrgency, setParcelUrgency] = useState<QuoteUrgency>("NORMAL");
  const [route, setRoute] = useState<RoutePath | null>(null);
  const [description, setDescription] = useState("");
  const lyftMeta = {
    kind: (isRide ? "course" : "colis") as const,
    role: isRide
      ? ("passenger" as const)
      : orderIntent === "recevoir"
        ? ("receive" as const)
        : ("send" as const),
  };
  const lyftVehicleTypes = roadTypesForLyft(isRide ? "course" : "colis").map(
    (opt) => opt.code
  );
  const measured = route ? withRouteMetrics(route) : null;
  const unitCount = Number(units.replace(",", ".")) || 1;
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
                urgent: parcelUrgency === "URGENT" || parcelUrgency === "HIGH",
              },
        }
      : null
  );

  useEffect(() => {
    void fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (data: {
          user?: { preferredCurrency?: string; country?: string | null };
        } | null) => {
          if (!data?.user) return;
          setQuoteCurrency(
            currencyForUser(data.user.preferredCurrency, data.user.country)
          );
        }
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    const intent = params.get("intent");
    if (intent === "recevoir" || intent === "envoyer") {
      setOrderIntent(intent);
      return;
    }
    if (intent !== "course") {
      setOrderIntent(loadUserIntent().orderIntent);
    }
  }, [params]);

  useEffect(() => {
    const fromCity = route?.from.city?.trim() ?? "";
    const toCity = route?.to.city?.trim() ?? "";
    setDescription((current) =>
      withListingPitch(
        current,
        fromCity,
        toCity,
        lyftMeta,
        locale === "en" ? "en" : "fr"
      )
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route?.from.city, route?.to.city, isRide, orderIntent, locale]);

  async function onUpload(file: File) {
    setUploading(true);
    setError("");
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/upload", { method: "POST", body: fd });
    const data = await res.json();
    setUploading(false);
    if (res.ok) setPhotos((p) => [...p, data.url].slice(0, 5));
    else setError(data.error ?? "Upload échoué");
  }

  function removePhoto(url: string) {
    setPhotos((p) => p.filter((x) => x !== url));
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");
    if (!isRide) saveUserIntent({ orderIntent });
    const fd = new FormData(e.currentTarget);
    const desired = String(fd.get("desiredDate") || "");

    if (!route) {
      setLoading(false);
      setError(t("map_need_route"));
      return;
    }
    if (!requestQuote) {
      setLoading(false);
      setError(t("quote_need_route"));
      return;
    }
    const encodedDescription =
      encodeNotesWithQuote(
        encodeNotesWithRoute(
          encodeLyftText(
            withListingPitch(
              description,
              route.from.city,
              route.to.city,
              lyftMeta,
              locale === "en" ? "en" : "fr"
            ),
            lyftMeta
          ),
          withRouteMetrics(route)
        ),
        requestQuote
      ) ?? "";
    const payload = {
      needType: "PARCEL",
      orderSide: isRide
        ? "ride"
        : orderIntent === "recevoir"
          ? "receive"
          : "send",
      fromCountry: route.from.country,
      fromCity: route.from.city,
      toCountry: route.to.country,
      toCity: route.to.city,
      weightKg: Number(units.replace(",", ".")),
      description: encodedDescription,
      urgency: parcelUrgency,
      declaredValue: fd.get("declaredValue")
        ? Number(fd.get("declaredValue"))
        : undefined,
      desiredDate: desired ? new Date(desired).toISOString() : undefined,
      transportMode: String(fd.get("transportMode") || transportMode),
      transportType: String(fd.get("transportType") || "").trim() || undefined,
      photos,
    };

    const res = await fetch("/api/requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(data.error ?? "Erreur");
      return;
    }
    router.push(`/requests/${data.request.id}`);
    router.refresh();
  }

  const subtitle = isRide
    ? t("new_request_course_subtitle")
    : orderIntent === "recevoir"
      ? t("order_receive_hint")
      : t("new_request_subtitle");

  return (
    <Card className="max-w-2xl">
      <CardTitle>
        {isRide ? t("new_request_course_title") : t("new_request_title")}
      </CardTitle>
      <CardDescription>{subtitle}</CardDescription>
      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        {!isRide ? (
          <p className="text-xs text-[var(--muted)]">{t("order_need_parcel_hint")}</p>
        ) : null}
        {!isRide ? (
          <div className="space-y-2">
            <Label htmlFor="orderIntent">{t("order_intent")}</Label>
            <Select
              id="orderIntent"
              value={orderIntent}
              onChange={(e) => setOrderIntent(e.target.value as OrderIntent)}
            >
              <option value="envoyer">{t("order_send")}</option>
              <option value="recevoir">{t("order_receive")}</option>
            </Select>
            <p className="text-xs text-[var(--muted)]">
              {orderIntent === "recevoir"
                ? t("order_receive_hint")
                : t("order_send_hint")}
            </p>
          </div>
        ) : null}
        <TransportFields
          transportMode="ROAD"
          transportType={transportType}
          onModeChange={setTransportMode}
          onTypeChange={setTransportType}
          allowedModes={["ROAD"]}
          allowedTypes={lyftVehicleTypes}
          hideModeSelect
          showCarrierDetails={false}
        />
        <RouteMapPicker
          onChange={setRoute}
          pickupLabel={
            orderIntent === "recevoir" && !isRide
              ? t("map_dropoff")
              : t("map_pickup")
          }
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="weightKg">
              {isRide ? t("lyft_seats") : t("weight_kg")}
            </Label>
            <Input
              id="weightKg"
              name="weightKg"
              type="number"
              step={isRide ? "1" : "0.5"}
              min={isRide ? "1" : "0.5"}
              max={isRide ? 8 : 1000}
              value={units}
              onChange={(e) => setUnits(e.target.value)}
              required
            />
            {!isRide ? (
              <p className="text-xs text-[var(--muted)]">
                {parcelCategory
                  ? t(parcelCategoryLabelKey(parcelCategory)!)
                  : "Poids max 1000 kg pour l’estimation automatique."}
              </p>
            ) : null}
          </div>
          {isRide ? null : (
            <div className="space-y-2">
              <Label htmlFor="urgency">{t("urgency")}</Label>
              <Select
                id="urgency"
                name="urgency"
                value={parcelUrgency}
                onChange={(e) =>
                  setParcelUrgency(e.target.value as QuoteUrgency)
                }
              >
                <option value="LOW">{urgency("LOW")}</option>
                <option value="NORMAL">{urgency("NORMAL")}</option>
                <option value="HIGH">{urgency("HIGH")}</option>
                <option value="URGENT">{urgency("URGENT")}</option>
              </Select>
            </div>
          )}
        </div>
        <DateField name="desiredDate" label={t("desired_date")} type="date" />
        {isRide ? null : (
          <div className="space-y-2">
            <Label htmlFor="declaredValue">{t("declared_value")}</Label>
            <Input
              id="declaredValue"
              name="declaredValue"
              type="number"
              min="0"
            />
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="description">{t("description")}</Label>
          <Textarea
            id="description"
            name="description"
            required
            minLength={5}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={
              isRide
                ? "Heure souhaitée, bagages, précisions pour le conducteur…"
                : "Documents, vêtements, dimensions approximatives…"
            }
          />
          <p className="text-xs text-[var(--muted)]">{t("listing_pitch_hint")}</p>
        </div>
        {isRide ? null : (
          <div className="space-y-2">
            <Label htmlFor="photos">{t("parcel_photos")}</Label>
            <Input
              id="photos"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              disabled={uploading || photos.length >= 5}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file && photos.length < 5) void onUpload(file);
                e.target.value = "";
              }}
            />
            {uploading && (
              <p className="text-xs text-[var(--muted)]">{t("uploading")}</p>
            )}
            {photos.length > 0 && (
              <div className="grid grid-cols-3 gap-3 pt-2 sm:grid-cols-5">
                {photos.map((url, index) => (
                  <div
                    key={url}
                    className="group relative aspect-square overflow-hidden rounded-lg border border-[var(--border)]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt={`${index + 1}`}
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removePhoto(url)}
                      className="absolute right-1 top-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white opacity-90 hover:bg-red-700"
                    >
                      {t("remove_photo")}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <QuoteCard
          quote={requestQuote}
          perspective="client"
          kind={isRide ? "course" : "colis"}
        />
        {error && <p className="text-sm text-red-700">{error}</p>}
        <Button type="submit" disabled={loading || uploading}>
          {loading ? t("loading") : t("publish")}
        </Button>
      </form>
    </Card>
  );
}
