"use client";

import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/components/locale-provider";
import { mapsSuggestSearchParams } from "@/lib/map-suggest";
import { withRouteMetrics, type RoutePath, type RouteStop } from "@/lib/route-geo";

type Suggestion = RouteStop & { id: string };

type Props = {
  pickupLabel?: string;
  dropoffLabel?: string;
  onChange: (route: RoutePath | null) => void;
};

export function RouteMapPicker({
  pickupLabel,
  dropoffLabel,
  onChange,
}: Props) {
  const { t } = useI18n();
  const [fromQuery, setFromQuery] = useState("");
  const [toQuery, setToQuery] = useState("");
  const [from, setFrom] = useState<RouteStop | null>(null);
  const [to, setTo] = useState<RouteStop | null>(null);
  const [fromHits, setFromHits] = useState<Suggestion[]>([]);
  const [toHits, setToHits] = useState<Suggestion[]>([]);
  const [eta, setEta] = useState<{ km: number; min: number } | null>(null);
  const [mapFailed, setMapFailed] = useState(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const q = fromQuery.trim();
    if (q.length < 3) {
      setFromHits([]);
      return;
    }
    const handle = window.setTimeout(() => {
      const params = mapsSuggestSearchParams({ q });
      void fetch(`/api/maps/suggest?${params}`)
        .then((r) => r.json())
        .then((data) => setFromHits(data.suggestions ?? []))
        .catch(() => setFromHits([]));
    }, 280);
    return () => window.clearTimeout(handle);
  }, [fromQuery]);

  useEffect(() => {
    const q = toQuery.trim();
    if (q.length < 3) {
      setToHits([]);
      return;
    }
    const handle = window.setTimeout(() => {
      const params = mapsSuggestSearchParams({
        q,
        proximity: from,
        country: from?.country,
        anchor: from
          ? { city: from.city, country: from.country }
          : null,
      });
      void fetch(`/api/maps/suggest?${params}`)
        .then((r) => r.json())
        .then((data) => setToHits(data.suggestions ?? []))
        .catch(() => setToHits([]));
    }, 280);
    return () => window.clearTimeout(handle);
  }, [toQuery, from]);

  useEffect(() => {
    if (!from || !to) {
      setEta(null);
      onChangeRef.current(null);
      return;
    }
    let cancelled = false;
    const fallback = withRouteMetrics({ from, to });
    setEta({ km: fallback.distanceKm ?? 0, min: fallback.durationMin ?? 1 });
    onChangeRef.current(fallback);
    const params = new URLSearchParams({
      fromLng: String(from.lng),
      fromLat: String(from.lat),
      toLng: String(to.lng),
      toLat: String(to.lat),
    });
    void fetch(`/api/maps/directions?${params}`)
      .then((r) => r.json())
      .then(
        (data: {
          distanceKm?: number;
          durationMin?: number;
          coordinates?: [number, number][];
        }) => {
        if (cancelled || !data.distanceKm) return;
        setEta({ km: data.distanceKm, min: data.durationMin ?? 1 });
        onChangeRef.current({
          from,
          to,
          distanceKm: data.distanceKm,
          durationMin: data.durationMin ?? 1,
          coordinates:
            data.coordinates && data.coordinates.length >= 2
              ? data.coordinates
              : undefined,
        });
      }
      )
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [from, to]);

  function pick(side: "from" | "to", hit: Suggestion) {
    if (side === "from") {
      setFrom(hit);
      setFromQuery(hit.address);
      setFromHits([]);
    } else {
      setTo(hit);
      setToQuery(hit.address);
      setToHits([]);
    }
  }

  const preview =
    from && to
      ? `/api/maps/preview?fromLng=${from.lng}&fromLat=${from.lat}&toLng=${to.lng}&toLat=${to.lat}`
      : "";

  useEffect(() => {
    setMapFailed(false);
  }, [preview]);

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="relative space-y-1.5">
          <Label htmlFor="map-from">{pickupLabel ?? t("map_pickup")}</Label>
          <Input
            id="map-from"
            value={fromQuery}
            onChange={(e) => {
              setFromQuery(e.target.value);
              setFrom(null);
            }}
            placeholder={t("map_pickup_ph")}
            autoComplete="off"
          />
          {fromHits.length > 0 && (
            <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] shadow-lg">
              {fromHits.map((hit) => (
                <li key={hit.id}>
                  <button
                    type="button"
                    className="w-full px-3 py-2 text-left text-sm hover:bg-[var(--accent-soft)]"
                    onClick={() => pick("from", hit)}
                  >
                    {hit.address}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="relative space-y-1.5">
          <Label htmlFor="map-to">{dropoffLabel ?? t("map_dropoff")}</Label>
          <Input
            id="map-to"
            value={toQuery}
            onChange={(e) => {
              setToQuery(e.target.value);
              setTo(null);
            }}
            placeholder={t("map_dropoff_ph")}
            autoComplete="off"
          />
          {toHits.length > 0 && (
            <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] shadow-lg">
              {toHits.map((hit) => (
                <li key={hit.id}>
                  <button
                    type="button"
                    className="w-full px-3 py-2 text-left text-sm hover:bg-[var(--accent-soft)]"
                    onClick={() => pick("to", hit)}
                  >
                    {hit.address}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="h-64 w-full overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-2)] sm:h-80">
        {preview && !mapFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={preview}
            src={preview}
            alt=""
            className="h-full w-full object-cover"
            onError={() => setMapFailed(true)}
          />
        ) : preview && mapFailed ? (
          <p className="flex h-full items-center justify-center px-4 text-center text-sm text-[var(--muted)]">
            {t("map_unavailable")}
          </p>
        ) : (
          <p className="flex h-full items-center justify-center px-4 text-center text-sm text-[var(--muted)]">
            {t("map_need_both")}
          </p>
        )}
      </div>
      {eta ? (
        <p className="text-sm text-[var(--muted)]">
          {t("map_eta")
            .replace("{km}", String(eta.km))
            .replace("{min}", String(eta.min))}
        </p>
      ) : null}
    </div>
  );
}
