import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useOptionalTheme } from "@/lib/theme-context";
import { colors as lightColors } from "@/lib/theme";
import type { QuoteBreakdown } from "@/lib/quote";

function money(n: number, currency: string) {
  const code = currency || "CAD";
  try {
    return new Intl.NumberFormat("fr-CA", {
      style: "currency",
      currency: code,
      maximumFractionDigits: code === "XOF" || code === "XAF" ? 0 : 2,
    }).format(n);
  } catch {
    return `${n} ${code}`;
  }
}

export function QuoteCard({
  quote,
  perspective,
  kind,
}: {
  quote: QuoteBreakdown | null;
  perspective: "partner" | "client";
  kind: "colis" | "course";
}) {
  const { t } = useI18n();
  const colors = useOptionalTheme()?.colors ?? lightColors;
  const [admin, setAdmin] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void api<{ user?: { role?: string } }>("/api/profile")
      .then((data) => {
        if (!cancelled) setAdmin(data.user?.role === "ADMIN");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!quote) {
    return (
      <Text style={{ color: colors.muted, marginTop: 8 }}>
        {t("quote_need_route")}
      </Text>
    );
  }
  const takePct = Math.round(quote.takeRate * 100);
  const mine = perspective === "partner" ? quote.partnerEarns : quote.clientPays;
  const mineLabel =
    perspective === "partner"
      ? kind === "course"
        ? t("quote_you_earn_driver")
        : t("quote_you_earn_carry")
      : t("quote_you_pay");

  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface2,
        borderRadius: 12,
        padding: 12,
        gap: 4,
        marginTop: 8,
      }}
    >
      <Text style={{ color: colors.foreground, fontWeight: "700" }}>
        {t("quote_title")}
      </Text>
      {admin ? (
        <>
          {quote.contribution != null ? (
            <Text style={{ color: colors.muted }}>
              {t("quote_contribution")}
              {": "}
              {money(quote.contribution, quote.currency)}
            </Text>
          ) : null}
          <Text style={{ color: colors.muted }}>
            {t("quote_client_pays")}
            {": "}
            {money(quote.clientPays, quote.currency)}
          </Text>
          {(quote.bookingFee ?? 0) > 0 ? (
            <Text style={{ color: colors.muted }}>
              {t("quote_booking_fee")}
              {": "}
              {money(quote.bookingFee ?? 0, quote.currency)}
            </Text>
          ) : null}
          <Text style={{ color: colors.muted }}>
            {kind === "course"
              ? t("quote_you_earn_driver")
              : t("quote_you_earn_carry")}
            {": "}
            {money(quote.partnerEarns, quote.currency)}
          </Text>
          <Text style={{ color: colors.muted }}>
            {t("quote_rfacto").replace("{pct}", String(takePct))}
            {": "}
            {money(quote.rfactoFee, quote.currency)}
          </Text>
          <Text style={{ color: colors.muted, fontSize: 12 }}>
            {t("quote_hint_admin")}
          </Text>
        </>
      ) : (
        <>
          <Text style={{ color: colors.muted }}>{mineLabel}</Text>
          <Text
            style={{ color: colors.foreground, fontSize: 22, fontWeight: "700" }}
          >
            {money(mine, quote.currency)}
          </Text>
          {kind === "course" ? (
            <>
              <Text style={{ color: colors.muted, fontSize: 13 }}>
                {t("quote_per_seat")}
                {": "}
                {money(quote.perSeatClient ?? quote.listedUnitPrice, quote.currency)}
              </Text>
              {perspective === "partner" ? (
                <Text style={{ color: colors.muted, fontSize: 13 }}>
                  {t("quote_net_per_seat")}
                  {": "}
                  {money(
                    quote.perSeatPartner ??
                      quote.partnerEarns / Math.max(1, quote.units),
                    quote.currency
                  )}
                </Text>
              ) : null}
            </>
          ) : null}
          {kind === "colis" && quote.category ? (
            <Text style={{ color: colors.muted, fontSize: 12 }}>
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
            </Text>
          ) : null}
          <Text style={{ color: colors.muted, fontSize: 12 }}>
            {t("quote_hint")}
          </Text>
        </>
      )}
    </View>
  );
}
