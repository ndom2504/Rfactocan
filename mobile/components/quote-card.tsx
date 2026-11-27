import { Text, View } from "react-native";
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
  if (!quote) {
    return (
      <Text style={{ color: colors.muted, marginTop: 8 }}>
        {t("quote_need_route")}
      </Text>
    );
  }
  const takePct = Math.round(quote.takeRate * 100);
  const partnerLabel =
    perspective === "partner"
      ? kind === "course"
        ? t("quote_you_earn_driver")
        : t("quote_you_earn_carry")
      : kind === "course"
        ? t("quote_driver_gets")
        : t("quote_carrier_gets");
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
      <Text style={{ color: colors.foreground, fontSize: 22, fontWeight: "700" }}>
        {money(quote.clientPays, quote.currency)}
      </Text>
      <Text style={{ color: colors.muted }}>
        {perspective === "partner" ? t("quote_client_pays") : t("quote_you_pay")}
        {": "}
        {money(quote.clientPays, quote.currency)}
      </Text>
      <Text style={{ color: colors.muted }}>
        {partnerLabel}
        {": "}
        {money(quote.partnerEarns, quote.currency)}
      </Text>
      <Text style={{ color: colors.muted }}>
        {t("quote_rfacto").replace("{pct}", String(takePct))}
        {": "}
        {money(quote.rfactoFee, quote.currency)}
      </Text>
      <Text style={{ color: colors.muted, fontSize: 12 }}>
        {t("quote_hint")}
      </Text>
    </View>
  );
}
