"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/components/locale-provider";

type AvailabilityState = {
  courseOptedIn: boolean;
  colisOptedIn: boolean;
  courseAvailable: boolean;
  colisAvailable: boolean;
};

const empty: AvailabilityState = {
  courseOptedIn: false,
  colisOptedIn: false,
  courseAvailable: false,
  colisAvailable: false,
};

export function AvailabilityToggles() {
  const { t } = useI18n();
  const [state, setState] = useState<AvailabilityState>(empty);
  const [busy, setBusy] = useState<"course" | "colis" | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/availability");
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? t("retry"));
      return;
    }
    setState(data.availability ?? empty);
    setError("");
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(lane: "course" | "colis", on: boolean) {
    setBusy(lane);
    setError("");
    try {
      const res = await fetch("/api/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [lane]: on }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? t("retry"));
        return;
      }
      setState(data.availability ?? empty);
    } catch {
      setError(t("retry"));
    } finally {
      setBusy(null);
    }
  }

  function laneStatus(optedIn: boolean, live: boolean) {
    if (!optedIn) return t("dispatch_off");
    if (!live) return t("dispatch_stale");
    return t("dispatch_on");
  }

  return (
    <div className="space-y-3 rounded-lg border border-[var(--border)] p-4">
      <p className="text-sm font-medium">{t("dispatch_availability_title")}</p>
      <p className="text-xs text-[var(--muted)]">
        {t("dispatch_availability_hint")}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <p className="text-sm font-medium">{t("dispatch_course")}</p>
          <p className="text-xs text-[var(--muted)]">
            {laneStatus(state.courseOptedIn, state.courseAvailable)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={state.courseOptedIn ? "default" : "outline"}
              disabled={busy !== null}
              onClick={() => void toggle("course", true)}
            >
              {t("dispatch_on")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={!state.courseOptedIn ? "secondary" : "outline"}
              disabled={busy !== null}
              onClick={() => void toggle("course", false)}
            >
              {t("dispatch_off")}
            </Button>
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">{t("dispatch_colis")}</p>
          <p className="text-xs text-[var(--muted)]">
            {laneStatus(state.colisOptedIn, state.colisAvailable)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={state.colisOptedIn ? "default" : "outline"}
              disabled={busy !== null}
              onClick={() => void toggle("colis", true)}
            >
              {t("dispatch_on")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={!state.colisOptedIn ? "secondary" : "outline"}
              disabled={busy !== null}
              onClick={() => void toggle("colis", false)}
            >
              {t("dispatch_off")}
            </Button>
          </div>
        </div>
      </div>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
    </div>
  );
}
