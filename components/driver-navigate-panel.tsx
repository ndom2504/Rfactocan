"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/components/locale-provider";

export type NavigatePayload = {
  phase: "pickup" | "dropoff" | null;
  status: string;
  instruction?: string | null;
  hint?: string | null;
  confirmLabel?: string | null;
  confirmStatus?: "HANDED_OVER" | "IN_TRANSIT" | "DELIVERED";
  destination?: {
    address: string;
    city: string;
    lng: number;
    lat: number;
  } | null;
  origin?: { lng: number; lat: number } | null;
  distanceKm?: number | null;
  durationMin?: number | null;
  mapsUrl?: string | null;
  previewUrl?: string | null;
  needLocation?: boolean;
};

type Props = {
  bookingId: string;
  enabled: boolean;
  loading?: boolean;
  onConfirm: (status: string) => void;
};

function readBrowserFix(): Promise<{ lng: number; lat: number } | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lng: pos.coords.longitude,
          lat: pos.coords.latitude,
        }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 }
    );
  });
}

export function DriverNavigatePanel({
  bookingId,
  enabled,
  loading,
  onConfirm,
}: Props) {
  const { t } = useI18n();
  const [data, setData] = useState<NavigatePayload | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!enabled || !bookingId) return;
    const fix = await readBrowserFix();
    const q = new URLSearchParams();
    if (fix) {
      q.set("fromLng", String(fix.lng));
      q.set("fromLat", String(fix.lat));
    }
    const qs = q.toString();
    const res = await fetch(
      `/api/bookings/${bookingId}/navigate${qs ? `?${qs}` : ""}`
    );
    const json = (await res.json()) as NavigatePayload & { error?: string };
    if (!res.ok) {
      setError(json.error ?? t("map_unavailable"));
      return;
    }
    setError("");
    setData(json);
  }, [bookingId, enabled, t]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!enabled || !data?.phase) {
    return error ? (
      <p className="mt-2 text-sm text-red-700">{error}</p>
    ) : null;
  }

  const eta =
    data.distanceKm != null && data.durationMin != null
      ? t("map_eta")
          .replace("{km}", String(data.distanceKm))
          .replace("{min}", String(data.durationMin))
      : null;

  return (
    <div className="space-y-3">
      <p className="text-base font-semibold">{data.instruction}</p>
      {data.destination ? (
        <p className="text-sm font-medium">{data.destination.address}</p>
      ) : null}
      {eta ? (
        <p className="text-sm font-semibold text-[var(--accent)]">{eta}</p>
      ) : data.needLocation ? (
        <p className="text-xs text-[var(--muted)]">
          Autorisez la localisation pour calculer distance et temps depuis votre
          position.
        </p>
      ) : null}
      {data.hint ? (
        <p className="text-xs text-[var(--muted)]">{data.hint}</p>
      ) : null}
      {data.previewUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={data.previewUrl}
          alt=""
          className="h-48 w-full rounded-xl object-cover"
        />
      ) : null}
      <div className="flex flex-col gap-2">
        {data.mapsUrl ? (
          <a
            href={data.mapsUrl}
            target="_blank"
            rel="noreferrer"
            className={cn(buttonVariants({ variant: "outline" }), "w-full")}
          >
            Ouvrir l’itinéraire
          </a>
        ) : null}
        {data.confirmStatus && data.confirmLabel ? (
          <Button
            className="w-full"
            disabled={loading}
            onClick={() => {
              if (data.confirmStatus === "IN_TRANSIT" && data.mapsUrl) {
                window.open(data.mapsUrl, "_blank", "noopener,noreferrer");
              }
              onConfirm(data.confirmStatus!);
            }}
          >
            {data.confirmLabel}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
