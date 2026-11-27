"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/components/locale-provider";

export function BookSeatsPanel({
  tripId,
  remaining,
}: {
  tripId: string;
  remaining: number;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [seats, setSeats] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function book() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/trips/${tripId}/seats`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seats }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.code === "DUPLICATE"
            ? t("book_seats_duplicate")
            : data.code === "LAST_SEAT"
              ? t("book_seats_last")
              : (data.error || t("retry"))
        );
      }
      router.push(`/bookings/${data.booking.id}`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("retry"));
    } finally {
      setBusy(false);
    }
  }

  if (remaining <= 0) {
    return (
      <Card id="book-seats">
        <CardTitle>{t("book_seats")}</CardTitle>
        <CardDescription>{t("book_seats_none")}</CardDescription>
      </Card>
    );
  }

  return (
    <Card id="book-seats">
      <CardTitle>{t("book_seats")}</CardTitle>
      <CardDescription>
        {t("book_seats_remaining").replace("{n}", String(remaining))}
      </CardDescription>
      <div className="mt-4 space-y-3">
        <div>
          <Label htmlFor="seat-count">{t("book_seats_count")}</Label>
          <Select
            id="seat-count"
            value={String(seats)}
            onChange={(e) => setSeats(Number(e.target.value))}
          >
            {Array.from({ length: remaining }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
        </div>
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        <Button disabled={busy} onClick={() => void book()}>
          {busy ? t("loading") : t("book_seats_confirm")}
        </Button>
      </div>
    </Card>
  );
}
