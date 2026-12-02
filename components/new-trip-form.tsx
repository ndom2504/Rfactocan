"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CorridorFields, DateField, combineDateAndTime } from "@/components/corridor-fields";
import { TransportFields } from "@/components/transport-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import {
  CURRENCY_OPTIONS,
  currencyForUser,
  type MoneyCurrency,
} from "@/lib/currency";
import {
  maxWeightForMode,
  roadTypesForLyft,
  type TransportMode,
} from "@/lib/transport";
import { useI18n } from "@/components/locale-provider";
import {
  loadUserIntent,
  saveUserIntent,
  type CarrierType,
} from "@/lib/user-intent";
import { encodeNotesWithVehicle, encodeNotesWithCommercial } from "@/lib/vehicle-notes";
import { encodeLyftText, withListingPitch } from "@/lib/lyft";
import { RouteMapPicker } from "@/components/route-map-picker";
import {
  encodeNotesWithRoute,
  withRouteMetrics,
  type RoutePath,
} from "@/lib/route-geo";
import { encodeNotesWithQuote } from "@/lib/quote";
import { QuoteCard } from "@/components/quote-card";
import { useServerQuote } from "@/components/use-server-quote";

export function NewTripForm({ lyftKind }: { lyftKind?: "colis" | "course" } = {}) {
  const router = useRouter();
  const params = useSearchParams();
  const { t, locale } = useI18n();
  const isRide =
    lyftKind === "course" || params.get("lyft") === "course";
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [fromCountry, setFromCountry] = useState("CA");
  const [toCountry, setToCountry] = useState("FR");
  const [currency, setCurrency] = useState<MoneyCurrency>("CAD");
  const [transportMode, setTransportMode] = useState<TransportMode>("ROAD");
  const [carrierType, setCarrierType] = useState<CarrierType>("particulier");
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [vehicleLicense, setVehicleLicense] = useState("");
  const [vehiclePhotoUrl, setVehiclePhotoUrl] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState("");
  const [companyMatricule, setCompanyMatricule] = useState("");
  const [companyInsurance, setCompanyInsurance] = useState("");
  const [companyBase, setCompanyBase] = useState("");
  const [route, setRoute] = useState<RoutePath | null>(null);
  const [notes, setNotes] = useState("");
  const lyftMeta = {
    kind: (isRide ? "course" : "colis") as const,
    role: isRide ? ("driver" as const) : ("carry" as const),
  };
  const [transportType, setTransportType] = useState("CAR");
  const [units, setUnits] = useState(isRide ? "1" : "5");
  const [listedPrice, setListedPrice] = useState("");
  const [priceTouched, setPriceTouched] = useState(false);
  const useExactRoute = true;
  const lyftVehicleTypes = roadTypesForLyft(isRide ? "course" : "colis").map(
    (opt) => opt.code
  );
  const measured = route ? withRouteMetrics(route) : null;
  const quote = useServerQuote(
    measured
      ? {
          kind: isRide ? "course" : "colis",
          carrierType,
          transportType,
          fromCountry: measured.from.country,
          toCountry: measured.to.country,
          currency,
          distanceKm: measured.distanceKm ?? 0,
          durationMin: measured.durationMin ?? 1,
          units: Number(units.replace(",", ".")) || 1,
        }
      : null
  );

  const needsVehicle =
    carrierType === "particulier" && transportMode === "ROAD";
  const needsCommercial = carrierType === "commercial";

  useEffect(() => {
    setCarrierType(loadUserIntent().carrierType);
  }, []);

  useEffect(() => {
    const fromCity = route?.from.city?.trim() ?? "";
    const toCity = route?.to.city?.trim() ?? "";
    setNotes((current) =>
      withListingPitch(
        current,
        fromCity,
        toCity,
        lyftMeta,
        locale === "en" ? "en" : "fr"
      )
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route?.from.city, route?.to.city, isRide, locale]);

  useEffect(() => {
    if (!priceTouched && quote?.listedUnitPrice) {
      setListedPrice(String(quote.listedUnitPrice));
    }
  }, [quote?.listedUnitPrice, priceTouched]);

  useEffect(() => {
    void fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (data: {
          user?: { preferredCurrency?: string; country?: string | null };
        } | null) => {
          if (!data?.user) return;
          setCurrency(
            currencyForUser(data.user.preferredCurrency, data.user.country)
          );
        }
      )
      .catch(() => {});
  }, []);

  async function onUploadVehiclePhoto(file: File) {
    setUploading(true);
    setError("");
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/upload", { method: "POST", body: fd });
    const data = await res.json();
    setUploading(false);
    if (!res.ok) {
      setError(data.error ?? "Upload échoué");
      return;
    }
    setVehiclePhotoUrl(data.url as string);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");
    saveUserIntent({ carrierType });
    const fd = new FormData(e.currentTarget);
    const departDate = String(fd.get("departDate") || "").trim();
    const departTime = String(fd.get("departTime") || "").trim();
    const arriveDate = String(fd.get("arriveDate") || "").trim();
    const arriveTime = String(fd.get("arriveTime") || "").trim();
    const fromCountryValue = (
      useExactRoute
        ? route?.from.country ?? ""
        : String(fd.get("fromCountry") || "")
    )
      .trim()
      .toUpperCase();
    const toCountryValue = (
      useExactRoute ? route?.to.country ?? "" : String(fd.get("toCountry") || "")
    )
      .trim()
      .toUpperCase();
    const fromCity = (
      useExactRoute ? route?.from.city ?? "" : String(fd.get("fromCity") || "")
    ).trim();
    const toCity = (
      useExactRoute ? route?.to.city ?? "" : String(fd.get("toCity") || "")
    ).trim();
    const weightKg = Number(units.replace(",", "."));
    const pricePerKgCad = Number(String(listedPrice).replace(",", ".")) ||
      quote?.listedUnitPrice ||
      0;
    const acceptedGoods = String(fd.get("acceptedGoods") || "").trim();
    const mode = (String(fd.get("transportMode") || transportMode) ||
      "ROAD") as TransportMode;
    const currencyValue =
      String(fd.get("currency") || currency || "").trim() || "CAD";

    if (useExactRoute && !route) {
      setLoading(false);
      setError(t("map_need_route"));
      return;
    }
    if (!fromCountryValue || !toCountryValue) {
      setLoading(false);
      setError("Sélectionnez les pays de départ et d'arrivée.");
      return;
    }
    if (!fromCity || !toCity) {
      setLoading(false);
      setError("Indiquez les villes de départ et d'arrivée.");
      return;
    }
    const departAt = combineDateAndTime(departDate, departTime);
    if (!departAt) {
      setLoading(false);
      setError("Indiquez la date et l'heure de départ.");
      return;
    }
    const arriveAt = combineDateAndTime(arriveDate, arriveTime);
    if (!arriveAt) {
      setLoading(false);
      setError("Indiquez la date et l'heure d'arrivée.");
      return;
    }
    if (arriveAt.getTime() < departAt.getTime()) {
      setLoading(false);
      setError("La date d'arrivée doit être après le départ.");
      return;
    }
    if (!Number.isFinite(weightKg) || weightKg <= 0) {
      setLoading(false);
      setError(
        isRide
          ? "Indiquez le nombre de places."
          : "Indiquez un poids disponible valide."
      );
      return;
    }
    if (isRide && weightKg > 8) {
      setLoading(false);
      setError("Maximum 8 places.");
      return;
    }
    const maxKg = maxWeightForMode(mode);
    if (!isRide && weightKg > maxKg) {
      setLoading(false);
      setError(`Poids max ${maxKg} kg pour ce mode de transport.`);
      return;
    }
    if (!quote || !Number.isFinite(pricePerKgCad) || pricePerKgCad <= 0) {
      setLoading(false);
      setError(t("quote_need_route"));
      return;
    }
    if (!isRide && acceptedGoods.length < 2) {
      setLoading(false);
      setError("Décrivez les objets acceptés.");
      return;
    }

    const needsVehicleNow =
      carrierType === "particulier" && mode === "ROAD";
    if (needsVehicleNow) {
      if (
        !vehiclePlate.trim() ||
        !vehicleLicense.trim() ||
        !vehiclePhotoUrl
      ) {
        setLoading(false);
        setError(t("vehicle_required"));
        return;
      }
    }

    if (carrierType === "commercial") {
      if (
        !companyName.trim() ||
        !companyMatricule.trim() ||
        !companyBase.trim()
      ) {
        setLoading(false);
        setError(t("commercial_required"));
        return;
      }
    }

    const userNotes = withListingPitch(
      notes,
      fromCity,
      toCity,
      lyftMeta,
      locale === "en" ? "en" : "fr"
    );
    let notes = encodeNotesWithVehicle(
      userNotes,
      needsVehicleNow
        ? {
            plate: vehiclePlate,
            licenseNumber: vehicleLicense,
            photoUrl: vehiclePhotoUrl!,
          }
        : null
    );
    notes = encodeNotesWithCommercial(
      notes,
      carrierType === "commercial"
        ? {
            company: companyName,
            matricule: companyMatricule,
            insurance: companyInsurance,
            base: companyBase,
          }
        : null
    );
    notes = encodeLyftText(notes, {
      kind: isRide ? "course" : "colis",
      role: isRide ? "driver" : "carry",
    });
    notes =
      encodeNotesWithRoute(
        notes,
        useExactRoute && route ? withRouteMetrics(route) : null
      ) ?? notes;
    notes = encodeNotesWithQuote(notes, quote) ?? notes;

    const payload = {
      fromCountry: fromCountryValue,
      fromCity,
      toCountry: toCountryValue,
      toCity,
      departAt: departAt.toISOString(),
      arriveAt: arriveAt.toISOString(),
      weightKg,
      pricePerKgCad,
      currency: currencyValue,
      transportMode: mode,
      transportType,
      acceptedGoods: isRide ? acceptedGoods || "Passagers" : acceptedGoods,
      notes,
      airline: String(fd.get("airline") || "").trim() || undefined,
      flightNumber: String(fd.get("flightNumber") || "").trim() || undefined,
      fromAirportCode:
        String(fd.get("fromAirportCode") || "").trim() || undefined,
      toAirportCode: String(fd.get("toAirportCode") || "").trim() || undefined,
      priceNegotiable: true,
    };

    try {
      const res = await fetch("/api/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      setLoading(false);
      if (!res.ok) {
        setError(data.error ?? "Erreur lors de la publication");
        return;
      }
      router.push(`/trips/${data.trip.id}`);
      router.refresh();
    } catch {
      setLoading(false);
      setError("Erreur réseau. Réessayez.");
    }
  }

  return (
    <Card className="max-w-2xl">
      <CardTitle>
        {isRide ? t("new_trip_course_title") : t("new_trip_title")}
      </CardTitle>
      <CardDescription>
        {isRide ? t("new_trip_course_subtitle") : t("new_trip_subtitle")}
      </CardDescription>
      <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="carrierType">{t("carrier_type")}</Label>
          <Select
            id="carrierType"
            value={carrierType}
            onChange={(e) =>
              setCarrierType(e.target.value as CarrierType)
            }
          >
            <option value="particulier">{t("carrier_particulier")}</option>
            <option value="commercial">{t("carrier_commercial")}</option>
          </Select>
          <p className="text-xs text-[var(--muted)]">{t("carrier_hint")}</p>
        </div>

        <TransportFields
          fromCountry={fromCountry}
          toCountry={toCountry}
          transportMode="ROAD"
          transportType={transportType}
          onModeChange={setTransportMode}
          onTypeChange={setTransportType}
          allowedModes={["ROAD"]}
          allowedTypes={lyftVehicleTypes}
          hideModeSelect
          showCarrierDetails={false}
        />

        {needsVehicle && (
          <fieldset className="space-y-3 rounded-lg border border-[var(--border)] p-4">
            <legend className="px-1 text-sm font-medium">
              {t("vehicle_section")}
            </legend>
            <div className="space-y-2">
              <Label htmlFor="vehiclePlate">{t("vehicle_plate")}</Label>
              <Input
                id="vehiclePlate"
                value={vehiclePlate}
                onChange={(e) => setVehiclePlate(e.target.value)}
                required={needsVehicle}
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="vehicleLicense">{t("vehicle_license")}</Label>
              <Input
                id="vehicleLicense"
                value={vehicleLicense}
                onChange={(e) => setVehicleLicense(e.target.value)}
                required={needsVehicle}
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="vehiclePhoto">{t("vehicle_photo")}</Label>
              <Input
                id="vehiclePhoto"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void onUploadVehiclePhoto(file);
                  e.target.value = "";
                }}
              />
              {uploading && (
                <p className="text-xs text-[var(--muted)]">{t("uploading")}</p>
              )}
              {vehiclePhotoUrl && (
                <div className="mt-2 flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={vehiclePhotoUrl}
                    alt={t("vehicle_photo")}
                    className="h-20 w-28 rounded-md border border-[var(--border)] object-cover"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setVehiclePhotoUrl(null)}
                  >
                    {t("remove_photo")}
                  </Button>
                </div>
              )}
            </div>
          </fieldset>
        )}

        {needsCommercial && (
          <fieldset className="space-y-3 rounded-lg border border-[var(--border)] p-4">
            <legend className="px-1 text-sm font-medium">
              {t("commercial_section")}
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="companyName">{t("commercial_company")}</Label>
                <Input
                  id="companyName"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="companyMatricule">
                  {t("commercial_matricule")}
                </Label>
                <Input
                  id="companyMatricule"
                  value={companyMatricule}
                  onChange={(e) => setCompanyMatricule(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="companyInsurance">
                  {t("commercial_insurance")}
                </Label>
                <Input
                  id="companyInsurance"
                  value={companyInsurance}
                  onChange={(e) => setCompanyInsurance(e.target.value)}
                  placeholder={t("optional")}
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="companyBase">{t("commercial_base")}</Label>
                <Input
                  id="companyBase"
                  value={companyBase}
                  onChange={(e) => setCompanyBase(e.target.value)}
                  placeholder={t("commercial_base_ph")}
                  required
                />
              </div>
            </div>
          </fieldset>
        )}

        {useExactRoute ? (
          <RouteMapPicker onChange={setRoute} />
        ) : (
        <CorridorFields
          onFromCountryChange={setFromCountry}
          onToCountryChange={setToCountry}
        />
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <DateField
            name="departDate"
            label={t("departure_date")}
            type="date"
            required
          />
          <DateField
            name="departTime"
            label={t("departure_time")}
            type="time"
            required
          />
          <DateField
            name="arriveDate"
            label={t("arrival_date")}
            type="date"
            required
          />
          <DateField
            name="arriveTime"
            label={t("arrival_time")}
            type="time"
            required
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="weightKg">
              {isRide ? t("lyft_seats") : t("weight_available")}
            </Label>
            <Input
              id="weightKg"
              name="weightKg"
              type="number"
              step={isRide ? "1" : "0.5"}
              min={isRide ? "1" : "0.5"}
              max={isRide ? 8 : maxWeightForMode(transportMode)}
              value={units}
              onChange={(e) => setUnits(e.target.value)}
              required
            />
            <p className="text-xs text-[var(--muted)]">
              {isRide
                ? "1 à 8 places"
                : `Max ${maxWeightForMode(transportMode)} kg`}
            </p>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <QuoteCard
              quote={quote}
              perspective="partner"
              kind={isRide ? "course" : "colis"}
            />
            <div className="space-y-2">
              <Label htmlFor="listedPrice">{t("quote_your_price")}</Label>
              <Input
                id="listedPrice"
                name="pricePerKgCad"
                type="number"
                step="0.01"
                min="0.5"
                value={listedPrice}
                onChange={(e) => {
                  setPriceTouched(true);
                  setListedPrice(e.target.value);
                }}
                disabled={!quote}
                required
              />
              <p className="text-xs text-[var(--muted)]">
                {t("quote_your_price_hint")}
              </p>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="currency">{t("currency")}</Label>
            <Select
              id="currency"
              name="currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as MoneyCurrency)}
            >
              {CURRENCY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </Select>
            <p className="text-xs text-[var(--muted)]">
              {t("currency_from_user")} {t("trip_currency_hint")}
            </p>
          </div>
        </div>
        <input type="hidden" name="priceNegotiable" value="true" />
        {isRide ? (
          <input type="hidden" name="acceptedGoods" value="Passagers" />
        ) : (
        <div className="space-y-2">
          <Label htmlFor="acceptedGoods">{t("accepted_goods")}</Label>
          <Textarea
            id="acceptedGoods"
            name="acceptedGoods"
            placeholder={t("goods_placeholder")}
            required
          />
        </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="notes">{t("notes")}</Label>
          <Textarea
            id="notes"
            name="notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <p className="text-xs text-[var(--muted)]">{t("listing_pitch_hint")}</p>
        </div>
        {error && <p className="text-sm text-red-700">{error}</p>}
        <Button type="submit" disabled={loading || uploading}>
          {loading ? t("loading") : t("publish")}
        </Button>
      </form>
    </Card>
  );
}
