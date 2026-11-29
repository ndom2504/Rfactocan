"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  emergencyDialHref,
  formatSosDetails,
  SOS_CATEGORIES,
  sosToDisputeReason,
  type SosCategory,
} from "@/lib/tracking-sos";

const LABELS: Record<SosCategory, string> = {
  ACCIDENT: "Accident",
  BREAKDOWN: "Panne",
  SAFETY: "Problème de sécurité",
  BEHAVIOR: "Comportement inapproprié",
  MEDICAL: "Problème médical",
  OTHER: "Autre urgence",
};

export function TrackingSosPanel({
  tripId,
  bookingId,
}: {
  tripId: string;
  bookingId: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<SosCategory>("OTHER");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [error, setError] = useState("");

  async function submit() {
    if (!bookingId) {
      setError("Aucune réservation liée pour ouvrir une assistance.");
      return;
    }
    if (details.trim().length < 10) {
      setError("Décrivez la situation (au moins 10 caractères).");
      return;
    }
    setBusy(true);
    setError("");
    let latitude: number | null = null;
    let longitude: number | null = null;
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        if (!navigator.geolocation) {
          reject(new Error("no-geo"));
          return;
        }
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          timeout: 8000,
          maximumAge: 30000,
        });
      });
      latitude = pos.coords.latitude;
      longitude = pos.coords.longitude;
    } catch {
      /* GPS optional */
    }
    const res = await fetch("/api/disputes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bookingId,
        reason: sosToDisputeReason(category),
        details: formatSosDetails({
          category,
          details,
          tripId,
          latitude,
          longitude,
        }),
      }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) {
      setError(json.error || "Impossible d’envoyer l’alerte");
      return;
    }
    setDone("Alerte envoyée au support Rfacto. Composez le 911 si vous êtes en danger.");
    setOpen(false);
  }

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="danger"
        className="w-full"
        onClick={() => {
          setOpen((v) => !v);
          setError("");
        }}
      >
        Assistance / SOS
      </Button>
      {open ? (
        <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3">
          <p className="text-xs text-red-900">
            Rfacto n’appelle pas les secours à votre place. En danger immédiat,
            composez le 911.
          </p>
          <a
            href={emergencyDialHref()}
            className="inline-flex h-10 items-center rounded-[10px] border border-red-300 px-4 text-sm font-medium"
          >
            Appeler le 911
          </a>
          <select
            className="h-10 w-full rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm"
            value={category}
            onChange={(e) => setCategory(e.target.value as SosCategory)}
          >
            {SOS_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {LABELS[c]}
              </option>
            ))}
          </select>
          <textarea
            className="min-h-[80px] w-full rounded-[10px] border border-[var(--border)] p-2 text-sm"
            placeholder="Décrivez la situation…"
            value={details}
            onChange={(e) => setDetails(e.target.value)}
          />
          <Button disabled={busy} onClick={() => void submit()}>
            Envoyer l’alerte au support
          </Button>
        </div>
      ) : null}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {done ? <p className="text-sm text-[var(--foreground)]">{done}</p> : null}
    </div>
  );
}
