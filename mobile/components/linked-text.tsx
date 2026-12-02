import { type Href, useRouter } from "expo-router";
import { Linking, Text } from "react-native";
import { getApiUrl } from "@/lib/api";
import { splitLinkify } from "@/lib/linkify";

export function LinkedText({
  text,
  color,
  style,
}: {
  text: string;
  color: string;
  style?: { fontSize?: number; marginTop?: number };
}) {
  const router = useRouter();
  const parts = splitLinkify(text);

  async function open(href: string) {
    if (href.startsWith("mailto:")) {
      await Linking.openURL(href).catch(() => undefined);
      return;
    }
    if (href.startsWith("/")) {
      try {
        router.push(href as Href);
        return;
      } catch {
        await Linking.openURL(`${getApiUrl()}${href}`).catch(() => undefined);
        return;
      }
    }
    await Linking.openURL(href).catch(() => undefined);
  }

  return (
    <Text style={[{ color }, style]}>
      {parts.map((part, i) =>
        part.type === "text" ? (
          part.value
        ) : (
          <Text
            key={`${part.type}-${i}`}
            onPress={() => void open(part.href)}
            style={{ color, textDecorationLine: "underline", fontWeight: "600" }}
          >
            {part.value}
          </Text>
        )
      )}
    </Text>
  );
}
