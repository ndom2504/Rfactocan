"use client";

import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/utils";
import { useI18n } from "@/components/locale-provider";
import type { QuoteBreakdown } from "@/lib/quote";

export function QuoteCard({
  quote,
  perspective,
  kind,
  isAdmin,
}: {
  quote: QuoteBreakdown | null;
  perspective: "partner" | "client";
  kind: "colis" | "course";
  isAdmin?: boolean;
}) {
  const { t, locale } = useI18n();
  const [admin, setAdmin] = useState(Boolean(isAdmin));

  useEffect(() => {
    if (isAdmin != null) {
      setAdmin(isAdmin);
      return;
    }
    let cancelled = false;
    void fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { user?: { role?: string } } | null) => {
        if (!cancelled) setAdmin(data?.user?.role === "ADMIN");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  if (!quote) {
    return (
      <p className="rounded-lg border border-dashed border-[var(--border)] px-3 py-3 text-sm text-[var(--muted)]">
        {t("quote_need_route")}
      </p>
    );
  }
  const loc = locale === "en" ? "en-CA" : "fr-CA";
  const money = (n: number) => formatMoney(n, quote.currency, loc);
  const takePct = Math.round(quote.takeRate * 100);
  const mine = perspective === "partner" ? quote.partnerEarns : quote.clientPays;
  const mineLabel =
    perspective === "partner"
      ? kind === "course"
        ? t("quote_you_earn_driver")
        : t("quote_you_earn_carry")
      : t("quote_you_pay");

  return (
    <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
      <p className="text-sm font-semibold">{t("quote_title")}</p>
      {admin ? (
        <>
          <p className="text-2xl font-semibold tracking-tight">
            {money(quote.clientPays)}
          </p>
          <ul className="space-y-1 text-sm text-[var(--muted)]">
            {quote.contribution != null ? (
              <li>
                {t("quote_contribution")}
                {": "}
                <strong className="text-[var(--foreground)]">
                  {money(quote.contribution)}
                </strong>
              </li>
            ) : null}
            <li>
              {t("quote_client_pays")}
              {": "}
              <strong className="text-[var(--foreground)]">
                {money(quote.clientPays)}
              </strong>
            </li>
            {(quote.bookingFee ?? 0) > 0 ? (
              <li>
                {t("quote_booking_fee")}
                {": "}
                <strong className="text-[var(--foreground)]">
                  {money(quote.bookingFee ?? 0)}
                </strong>
              </li>
            ) : null}
            <li>
              {kind === "course"
                ? t("quote_you_earn_driver")
                : t("quote_you_earn_carry")}
              {": "}
              <strong className="text-[var(--foreground)]">
                {money(quote.partnerEarns)}
              </strong>
            </li>
            <li>
              {t("quote_rfacto").replace("{pct}", String(takePct))}
              {": "}
              <strong className="text-[var(--foreground)]">
                {money(quote.rfactoFee)}
              </strong>
            </li>
          </ul>
          <p className="text-xs text-[var(--muted)]">{t("quote_hint_admin")}</p>
        </>
      ) : (
        <>
          <p className="text-xs text-[var(--muted)]">{mineLabel}</p>
          <p className="text-2xl font-semibold tracking-tight">{money(mine)}</p>
          {kind === "course" ? (
            <ul className="space-y-1 text-sm text-[var(--muted)]">
              <li>
                {t("quote_per_seat")}
                {": "}
                <strong className="text-[var(--foreground)]">
                  {money(quote.perSeatClient ?? quote.listedUnitPrice)}
                </strong>
              </li>
              {perspective === "partner" ? (
                <>
                  <li>
                    {t("quote_net_per_seat")}
                    {": "}
                    <strong className="text-[var(--foreground)]">
                      {money(
                        quote.perSeatPartner ??
                          quote.partnerEarns / Math.max(1, quote.units)
                      )}
                    </strong>
                  </li>
                  {(quote.listedSeats ?? quote.units) > 1 ? (
                    <li>
                      {t("quote_if_all_booked")}
                      {": "}
                      <strong className="text-[var(--foreground)]">
                        {money(
                          (quote.perSeatPartner ??
                            quote.partnerEarns / Math.max(1, quote.units)) *
                            (quote.listedSeats ?? quote.units)
                        )}
                      </strong>
                    </li>
                  ) : null}
                </>
              ) : null}
            </ul>
          ) : null}
          {kind === "colis" && quote.category ? (
            <p className="text-xs text-[var(--muted)]">
              {quote.category === "small"
                ? t("listing_cat_small")
                : quote.category === "medium"
                  ? t("listing_cat_medium")
                  : quote.category === "large"
                    ? t("listing_cat_large")
                    : quote.category === "xl"
                      ? t("listing_cat_xl")
                      : quote.category === "heavy"
                        ? t("listing_cat_heavy")
                        : quote.category === "bulk"
                          ? t("listing_cat_bulk")
                          : quote.category === "pallet"
                            ? t("listing_cat_pallet")
                            : quote.category === "freight"
                              ? t("listing_cat_freight")
                              : quote.category}
              {quote.units ? ` · ${quote.units} kg` : ""}
              {quote.distanceKm
                ? ` · ${Math.round(quote.distanceKm)} km`
                : ""}
            </p>
          ) : null}
          <p className="text-xs text-[var(--muted)]">{t("quote_hint")}</p>
        </>
      )}
    </div>
  );
}
