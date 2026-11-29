import { useState } from "react";
import { Text, View } from "react-native";
import { type Href, useRouter } from "expo-router";
import { Button } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { useOptionalTheme } from "@/lib/theme-context";
import { colors as lightColors } from "@/lib/theme";

export function HomeTransportCtas() {
  const { t } = useI18n();
  const router = useRouter();
  const colors = useOptionalTheme()?.colors ?? lightColors;
  const [open, setOpen] = useState<null | "colis" | "course">(null);

  return (
    <View style={{ gap: 10 }}>
      <Button
        label={t("home_cta_colis")}
        variant="outline"
        onPress={() => setOpen(open === "colis" ? null : "colis")}
      />
      {open === "colis" ? (
        <View
          style={{
            gap: 8,
            padding: 12,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 12,
            backgroundColor: colors.surface,
          }}
        >
          <Text style={{ color: colors.muted, fontSize: 13 }}>
            {t("home_colis_hint")}
          </Text>
          <Button
            label={t("home_colis_carry")}
            onPress={() => router.push("/trip/new?lyft=colis" as Href)}
          />
          <Button
            label={t("home_colis_send")}
            variant="outline"
            onPress={() =>
              router.push("/request/new?need=PARCEL&intent=envoyer" as Href)
            }
          />
          <Button
            label={t("home_colis_receive")}
            variant="outline"
            onPress={() =>
              router.push("/request/new?need=PARCEL&intent=recevoir" as Href)
            }
          />
        </View>
      ) : null}
      <Button
        label={t("home_cta_course")}
        variant="outline"
        onPress={() => setOpen(open === "course" ? null : "course")}
      />
      {open === "course" ? (
        <View
          style={{
            gap: 8,
            padding: 12,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 12,
            backgroundColor: colors.surface,
          }}
        >
          <Text style={{ color: colors.muted, fontSize: 13 }}>
            {t("home_course_hint")}
          </Text>
          <Button
            label={t("home_course_driver")}
            onPress={() => router.push("/trip/new?lyft=course" as Href)}
          />
          <Button
            label={t("home_course_passenger")}
            variant="outline"
            onPress={() =>
              router.push("/request/new?need=PARCEL&intent=course" as Href)
            }
          />
        </View>
      ) : null}
    </View>
  );
}
