"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { UserAvatar } from "@/components/user-avatar";
import { mapsPreviewPath } from "@/lib/route-geo";
import { TrackingSosPanel } from "@/components/tracking-sos-panel";
import { TrackingTrustCard } from "@/components/tracking-trust-card";
import { useI18n } from "@/components/locale-provider";
import {
  LIVE_STATUS_LABEL_EN,
  LIVE_STATUS_LABEL_FR,
} from "@/lib/trip-tracking-labels";
import type { TrackingTrust } from "@/lib/trip-tracking-trust";

export type LiveSnapshot = {
  tripId: string;
  kind: "course" | "colis";
  status: string;
  canStart: boolean;
  canPing: boolean;
  canEnd: boolean;
  driver: { id: string; displayName: string; avatarUrl: string | null };
  fromCity: string;
  toCity: string;
  from: {
    address: string;
    city: string;
    country: string;
    lng: number;
    lat: number;
  } | null;
  to: {
    address: string;
    city: string;
    country: string;
    lng: number;
    lat: number;
  } | null;
  plannedDepartAt: string;
  plannedArriveAt: string | null;
  etaAt: string | null;
  remainingKm: number | null;
  remainingMin: number | null;
  delayMin: number;
  lastLat: number | null;
  lastLng: number | null;
  lastFixAt: string | null;
  lastFixStale: boolean;
  passengerCount: number;
  parcelCount: number;
  helpBookingId: string | null;
  atPickup?: boolean;
  boarded?: boolean;
  canMarkAtPickup?: boolean;
  canMarkBoarded?: boolean;
  viewerBookingStatus?: string | null;
  trust?: TrackingTrust;
};

function clock(iso: string | null, locale: string) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat(
    locale.toLowerCase().startsWith("en") ? "en-CA" : "fr-CA",
    {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function LiveTripTracker({ tripId }: { tripId: string }) {
  const { locale } = useI18n();
  const [data, setData] = useState<LiveSnapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const watchRef = useRef<number | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/trips/${tripId}/tracking`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || "Impossible de charger le suivi");
      return;
    }
    setError("");
    setData(json as LiveSnapshot);
  }, [tripId]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 4000);
    return () => clearInterval(t);
  }, [load]);

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/trips/${tripId}/tracking`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Action impossible");
        return;
      }
      setData(json as LiveSnapshot);
    } finally {
      setBusy(false);
    }
  }

  function coords(): Promise<GeolocationPosition> {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error("GPS indisponible"));
        return;
      }
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 5000,
      });
    });
  }

  async function start() {
    try {
      const pos = await coords();
      await post({
        action: "start",
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracyM: pos.coords.accuracy,
      });
    } catch {
      setError(
        "Une position GPS valide est requise pour démarrer le suivi."
      );
    }
  }

  useEffect(() => {
    if (!data?.canPing) {
      if (watchRef.current != null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
      }
      return;
    }
    if (!navigator.geolocation || watchRef.current != null) return;
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        void fetch(`/api/trips/${tripId}/tracking`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "ping",
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracyM: pos.coords.accuracy,
            heading: pos.coords.heading,
            speedMps: pos.coords.speed,
          }),
        });
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 4000, timeout: 20000 }
    );
    return () => {
      if (watchRef.current != null) {
        navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
      }
    };
  }, [data?.canPing, tripId]);

  if (!data) {
    return (
      <Card className="p-5">
        <p className="text-sm text-[var(--muted)]">Chargement du suivi…</p>
        {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}
      </Card>
    );
  }

  const labels =
    locale.toLowerCase().startsWith("en")
      ? LIVE_STATUS_LABEL_EN
      : LIVE_STATUS_LABEL_FR;
  const label = labels[data.status] ?? data.status;
  const mapSrc =
    data.from && data.to
      ? `${mapsPreviewPath({ from: data.from, to: data.to })}${
          data.lastLng != null && data.lastLat != null && !data.lastFixStale
            ? `&liveLng=${data.lastLng}&liveLat=${data.lastLat}`
            : ""
        }`
      : "";

  return (
    <div className="space-y-4">
      {mapSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={mapSrc}
          alt=""
          className="h-[min(52vh,420px)] w-full rounded-2xl border border-[var(--border)] object-cover"
        />
      ) : (
        <div className="flex h-56 items-center justify-center rounded-2xl bg-[var(--surface-2)] text-sm text-[var(--muted)]">
          Itinéraire en attente
        </div>
      )}

      <Card className="p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
          {label}
        </p>
        <div className="mt-3 flex items-center gap-3">
          <UserAvatar
            name={data.driver.displayName}
            avatarUrl={data.driver.avatarUrl}
            size="md"
          />
          <div>
            <p className="font-semibold">{data.driver.displayName}</p>
            <p className="text-sm text-[var(--muted)]">
              {data.fromCity} → {data.toCity}
            </p>
          </div>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-[var(--muted)]">Distance restante</dt>
            <dd className="font-medium">
              {data.remainingKm != null ? `${data.remainingKm} km` : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--muted)]">Arrivée estimée</dt>
            <dd className="font-medium">{clock(data.etaAt, locale)}</dd>
          </div>
          <div>
            <dt className="text-[var(--muted)]">
              {data.kind === "colis" ? "Colis" : "Passagers"}
            </dt>
            <dd className="font-medium">
              {data.kind === "colis" ? data.parcelCount : data.passengerCount}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--muted)]">Dernière position</dt>
            <dd className="font-medium">
              {data.lastFixStale
                ? `Ancienne · ${clock(data.lastFixAt, locale)}`
                : clock(data.lastFixAt, locale)}
            </dd>
          </div>
        </dl>
        {data.lastFixStale ? (
          <p className="mt-3 text-sm text-amber-800">
            Signal GPS coupé ou trop ancien. Le chauffeur est relancé ; la
            dernière position connue reste affichée.
          </p>
        ) : null}
        {error ? <p className="mt-3 text-sm text-red-700">{error}</p> : null}
        <div className="mt-4 flex flex-wrap gap-2">
          {data.canMarkAtPickup ? (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                void post({ action: "milestone", milestone: "AT_PICKUP" })
              }
            >
              Arrivé au point de départ
            </Button>
          ) : null}
          {data.canMarkBoarded ? (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                void post({ action: "milestone", milestone: "BOARDED" })
              }
            >
              Passager embarqué
            </Button>
          ) : null}
          {data.atPickup ? (
            <p className="w-full text-xs text-[var(--muted)]">
              Point de départ : conducteur sur place
              {data.boarded ? " · passager à bord" : ""}.
            </p>
          ) : null}
          {data.canStart ? (
            <Button disabled={busy} onClick={() => void start()}>
              Démarrer le trajet
            </Button>
          ) : null}
          {data.canEnd ? (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void post({ action: "end" })}
            >
              Terminer le suivi
            </Button>
          ) : null}
          <Link
            href="/bookings"
            className="inline-flex h-10 items-center rounded-[10px] border border-[var(--border)] px-4 text-sm font-medium"
          >
            Messagerie
          </Link>
        </div>
        <div className="mt-4">
          <TrackingSosPanel tripId={tripId} bookingId={data.helpBookingId} />
        </div>
      </Card>
      {data.trust ? (
        <Card className="p-5">
          <TrackingTrustCard trust={data.trust} locale={locale} />
        </Card>
      ) : null}
    </div>
  );
}
