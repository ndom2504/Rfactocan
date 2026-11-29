import { Text, View } from "react-native";
import {
  trustCopy,
  type TrackingTrust,
  type TrustTone,
} from "@/lib/trip-tracking-trust";
import { colors } from "@/lib/theme";

const TONE: Record<TrustTone, string> = {
  ok: colors.foreground,
  wait: colors.muted,
  warn: "#b45309",
  done: colors.muted,
};

export function TrackingTrustCard({
  trust,
  locale,
}: {
  trust: TrackingTrust;
  locale: string;
}) {
  const en = locale.toLowerCase().startsWith("en");
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ fontWeight: "800", fontSize: 16, color: colors.foreground }}>
        {en ? "Clear answers, in real time" : "Réponses claires, en temps réel"}
      </Text>
      {trust.answers.map((item) => {
        const copy = trustCopy(item, locale);
        return (
          <View key={item.id} style={{ gap: 4 }}>
            <Text style={{ fontWeight: "700", color: TONE[item.tone] }}>
              {copy.question}
            </Text>
            <Text style={{ color: colors.foreground, lineHeight: 20 }}>
              {copy.answer}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
