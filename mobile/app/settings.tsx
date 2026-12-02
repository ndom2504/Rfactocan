import { useCallback, useState } from "react";
import {
  Alert,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { type Href, useFocusEffect, useRouter } from "expo-router";
import { Chip, ChipRow } from "@/components/chip";
import {
  PaymentSetupCard,
  type ProfileUser,
} from "@/components/payment-setup-card";
import {
  Button,
  Card,
  ErrorText,
  Muted,
  Screen,
  Title,
} from "@/components/ui";
import { api, getApiUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { requestTourStart } from "@/lib/guided-tour";
import { useI18n, type Locale } from "@/lib/i18n";
import { useOptionalTheme } from "@/lib/theme-context";
import { colors as lightColors } from "@/lib/theme";
import { testPushNotification } from "@/lib/push";
import { IOS_TESTER_URL, PLAY_STORE_URL } from "@/lib/store-testing";

export default function SettingsScreen() {
  const router = useRouter();
  const { user: sessionUser, logout, refresh } = useAuth();
  const { t, setLocale } = useI18n();
  const theme = useOptionalTheme();
  const colors = theme?.colors ?? lightColors;
  const [profile, setProfile] = useState<ProfileUser | null>(null);
  const [language, setLanguage] = useState<Locale>("fr");
  const [preferredCurrency, setPreferredCurrency] = useState("CAD");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showLiability, setShowLiability] = useState(false);
  const [pushTesting, setPushTesting] = useState(false);
  const [courseOptedIn, setCourseOptedIn] = useState(false);
  const [colisOptedIn, setColisOptedIn] = useState(false);
  const [courseAvailable, setCourseAvailable] = useState(false);
  const [colisAvailable, setColisAvailable] = useState(false);
  const [availabilityBusy, setAvailabilityBusy] = useState<
    "course" | "colis" | null
  >(null);

  async function load() {
    try {
      const data = await api<{ user: ProfileUser }>("/api/profile");
      const u = data.user;
      setProfile({ ...u, kycRequired: sessionUser?.kycRequired ?? u.kycRequired });
      setLanguage(u.language === "en" ? "en" : "fr");
      setPreferredCurrency(u.preferredCurrency ?? "CAD");
      try {
        const avail = await api<{
          availability?: {
            courseOptedIn?: boolean;
            colisOptedIn?: boolean;
            courseAvailable?: boolean;
            colisAvailable?: boolean;
          };
        }>("/api/availability");
        const a = avail.availability;
        setCourseOptedIn(Boolean(a?.courseOptedIn));
        setColisOptedIn(Boolean(a?.colisOptedIn));
        setCourseAvailable(Boolean(a?.courseAvailable));
        setColisAvailable(Boolean(a?.colisAvailable));
      } catch {
        /* availability is optional until SQL is applied */
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("retry"));
    } finally {
      setLoading(false);
    }
  }

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        try {
          await api("/api/kyc");
        } catch {
          /* Stripe sync is best-effort */
        }
        await refresh();
        await load();
      })();
    }, [refresh])
  );

  async function patchAccount(partial: Record<string, unknown>) {
    const data = await api<{ user: ProfileUser }>("/api/profile", {
      method: "PATCH",
      body: JSON.stringify(partial),
    });
    setProfile(data.user);
    await refresh();
    setMessage(t("profile_saved"));
  }

  async function setLane(lane: "course" | "colis", on: boolean) {
    setAvailabilityBusy(lane);
    setError("");
    try {
      const data = await api<{
        availability?: {
          courseOptedIn?: boolean;
          colisOptedIn?: boolean;
          courseAvailable?: boolean;
          colisAvailable?: boolean;
        };
      }>("/api/availability", {
        method: "POST",
        body: JSON.stringify({ [lane]: on }),
      });
      const a = data.availability;
      setCourseOptedIn(Boolean(a?.courseOptedIn));
      setColisOptedIn(Boolean(a?.colisOptedIn));
      setCourseAvailable(Boolean(a?.courseAvailable));
      setColisAvailable(Boolean(a?.colisAvailable));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("retry"));
    } finally {
      setAvailabilityBusy(null);
    }
  }

  async function onLanguage(next: Locale) {
    setLanguage(next);
    setLocale(next);
    setError("");
    try {
      await patchAccount({ language: next });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("retry"));
    }
  }

  async function acceptCharter() {
    setSaving(true);
    setError("");
    try {
      await patchAccount({ acceptPublicationCharter: true });
      setMessage(t("pub_charter_accepted"));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("retry"));
    } finally {
      setSaving(false);
    }
  }

  function confirmDeleteAccount() {
    if (Platform.OS === "ios" && typeof Alert.prompt === "function") {
      Alert.prompt(
        t("delete_account_profile_title"),
        t("delete_account_profile_confirm_prompt"),
        [
          { text: t("cancel"), style: "cancel" },
          {
            text: t("delete_account_profile_cta"),
            style: "destructive",
            onPress: (value?: string) => {
              if (value !== "SUPPRIMER") {
                Alert.alert(t("delete_account_profile_confirm_mismatch"));
                return;
              }
              void deleteAccount();
            },
          },
        ],
        "plain-text"
      );
      return;
    }
    Alert.alert(t("delete_account_profile_title"), t("delete_account_profile_desc"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("delete_account_profile_cta"),
        style: "destructive",
        onPress: () => void deleteAccount(),
      },
    ]);
  }

  async function deleteAccount() {
    setSaving(true);
    setError("");
    try {
      await api("/api/profile", {
        method: "DELETE",
        body: JSON.stringify({ confirm: "SUPPRIMER" }),
      });
      await logout();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("delete_account_profile_error"));
    } finally {
      setSaving(false);
    }
  }

  const site = getApiUrl();
  const year = String(new Date().getFullYear());

  if (loading) {
    return (
      <Screen>
        <Title>{t("settings_title")}</Title>
        <Muted>{t("loading")}</Muted>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <Title>{t("settings_title")}</Title>
        <Muted>{t("settings_subtitle")}</Muted>

        {profile ? (
          <PaymentSetupCard
            user={{ ...profile }}
            onUserUpdated={(next) => {
              setProfile(next);
              void refresh();
            }}
          />
        ) : null}

        <Text style={{ fontWeight: "700", marginBottom: 8, color: colors.foreground }}>
          {t("theme_mode")}
        </Text>
        <ChipRow>
          <Chip
            label={t("theme_system")}
            selected={theme?.mode === "system"}
            onPress={() => theme?.setMode("system")}
          />
          <Chip
            label={t("theme_light")}
            selected={theme?.mode === "light"}
            onPress={() => theme?.setMode("light")}
          />
          <Chip
            label={t("theme_dark")}
            selected={theme?.mode === "dark"}
            onPress={() => theme?.setMode("dark")}
          />
        </ChipRow>

        <Text
          style={{
            fontWeight: "700",
            marginTop: 16,
            marginBottom: 8,
            color: colors.foreground,
          }}
        >
          {t("dispatch_availability_title")}
        </Text>
        <Muted>{t("dispatch_availability_hint")}</Muted>
        <Text style={{ color: colors.muted, marginTop: 8, marginBottom: 4 }}>
          {t("dispatch_course")}
          {": "}
          {!courseOptedIn
            ? t("dispatch_off")
            : courseAvailable
              ? t("dispatch_on")
              : t("dispatch_stale")}
        </Text>
        <ChipRow>
          <Chip
            label={t("dispatch_on")}
            selected={courseOptedIn}
            onPress={() => void setLane("course", true)}
          />
          <Chip
            label={t("dispatch_off")}
            selected={!courseOptedIn}
            onPress={() => void setLane("course", false)}
          />
        </ChipRow>
        <Text style={{ color: colors.muted, marginTop: 8, marginBottom: 4 }}>
          {t("dispatch_colis")}
          {": "}
          {!colisOptedIn
            ? t("dispatch_off")
            : colisAvailable
              ? t("dispatch_on")
              : t("dispatch_stale")}
        </Text>
        <ChipRow>
          <Chip
            label={t("dispatch_on")}
            selected={colisOptedIn}
            onPress={() => void setLane("colis", true)}
          />
          <Chip
            label={t("dispatch_off")}
            selected={!colisOptedIn}
            onPress={() => void setLane("colis", false)}
          />
        </ChipRow>
        {availabilityBusy ? (
          <Muted>{t("loading")}</Muted>
        ) : null}

        <Text style={{ fontWeight: "700", marginTop: 16, marginBottom: 8, color: colors.foreground }}>
          {t("language")}
        </Text>
        <ChipRow>
          <Chip
            label={t("lang_fr")}
            selected={language === "fr"}
            onPress={() => void onLanguage("fr")}
          />
          <Chip
            label={t("lang_en")}
            selected={language === "en"}
            onPress={() => void onLanguage("en")}
          />
        </ChipRow>

        <Text style={{ fontWeight: "700", marginTop: 16, marginBottom: 8, color: colors.foreground }}>
          {t("preferred_currency")}
        </Text>
        <Text style={{ fontWeight: "700", color: colors.foreground, marginBottom: 4 }}>
          {preferredCurrency}
        </Text>
        <Muted>{t("preferred_currency_hint")}</Muted>

        <ErrorText>{error}</ErrorText>
        {message ? (
          <Text style={{ color: colors.foreground, marginTop: 8 }}>{message}</Text>
        ) : null}

        <View style={{ height: 8 }} />
        <Button
          label={t("push_test_cta")}
          variant="outline"
          loading={pushTesting}
          onPress={() => {
            void (async () => {
              setPushTesting(true);
              setError("");
              setMessage("");
              const res = await testPushNotification();
              if (res.ok) setMessage(res.message || t("push_test_ok"));
              else setError(res.message || t("push_test_failed"));
              setPushTesting(false);
            })();
          }}
        />
        {sessionUser?.role === "ADMIN" ? (
          <Button
            label={t("admin_open_cta")}
            onPress={() => router.push("/admin" as Href)}
          />
        ) : null}
        <Button
          label={t("tour_replay")}
          variant="outline"
          onPress={() => {
            requestTourStart();
            router.push("/(tabs)" as Href);
          }}
        />
        <Button
          label={
            profile?.isAmbassador
              ? t("ambassador_open_cta")
              : profile?.ambassadorRequestStatus === "PENDING"
                ? t("ambassador_apply_pending_cta")
                : t("ambassador_become_cta")
          }
          onPress={() => router.push("/herald" as Href)}
        />
        <Button
          label={t("trust_program_cta")}
          variant="outline"
          onPress={() => void Linking.openURL(`${site}/trust`)}
        />
        <Muted>{t("trust_program_hint")}</Muted>

        <Card>
          <Text style={{ fontWeight: "700", color: colors.foreground }}>
            {t("pub_charter_profile_title")}
          </Text>
          <Button
            label={t("pub_charter_cta")}
            variant="outline"
            onPress={() => void Linking.openURL(`${site}/publication-charter`)}
          />
          {profile?.publicationCharterAcceptedAt ? (
            <Text style={{ color: colors.foreground, marginTop: 8 }}>{t("pub_charter_accepted")}</Text>
          ) : (
            <Button
              label={t("pub_charter_accept")}
              onPress={() => void acceptCharter()}
              loading={saving}
            />
          )}
        </Card>

        <Button label={t("liability_title")} variant="outline" onPress={() => setShowLiability(true)} />
        <Button
          label={t("nav_terms")}
          variant="outline"
          onPress={() => void Linking.openURL(`${site}/terms`)}
        />
        <Button
          label={t("privacy_title")}
          variant="outline"
          onPress={() => void Linking.openURL(`${site}/privacy`)}
        />
        <Button
          label={t("cta_about_us")}
          variant="outline"
          onPress={() => void Linking.openURL(`${site}/about`)}
        />

        <Text
          style={{
            fontWeight: "700",
            color: colors.foreground,
            marginTop: 16,
            marginBottom: 6,
          }}
        >
          {t("tester_apps_title")}
        </Text>
        <Muted>{t("tester_apps_desc")}</Muted>
        <Button
          label={t("tester_ios_cta")}
          onPress={() => void Linking.openURL(IOS_TESTER_URL)}
        />
        <Button
          label={t("tester_android_cta")}
          variant="outline"
          onPress={() => void Linking.openURL(PLAY_STORE_URL)}
        />
        <Muted>{t("tester_apps_hint")}</Muted>

        <Text style={{ color: colors.muted, fontSize: 12, marginTop: 16 }}>
          {t("copyright_line").replace("{year}", year)}
        </Text>
        <Text style={{ color: colors.muted, fontSize: 11, marginTop: 4, marginBottom: 12 }}>
          {t("copyright_ip_note")}
        </Text>

        <Button
          label={t("delete_account_profile_cta")}
          variant="danger"
          onPress={confirmDeleteAccount}
          loading={saving}
        />
        <Button
          label={t("delete_account_profile_info")}
          variant="outline"
          onPress={() => void Linking.openURL(`${site}/delete-account`)}
        />
        <Button
          label={t("logout")}
          variant="outline"
          onPress={() => {
            void logout()
              .catch(() => {})
              .finally(() => router.replace("/"));
          }}
        />
      </ScrollView>

      <Modal visible={showLiability} animationType="slide" onRequestClose={() => setShowLiability(false)}>
        <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: 48, paddingHorizontal: 20 }}>
          <Text style={{ fontSize: 22, fontWeight: "800", color: colors.foreground, marginBottom: 12 }}>
            {t("liability_title")}
          </Text>
          <ScrollView>
            <Text style={{ color: colors.foreground, marginBottom: 12 }}>{t("liability_intro")}</Text>
            <Text style={{ fontWeight: "700", color: colors.foreground }}>{t("liability_we_do")}</Text>
            <Text style={{ color: colors.foreground }}>· {t("liability_we_do_1")}</Text>
            <Text style={{ color: colors.foreground }}>· {t("liability_we_do_2")}</Text>
            <Text style={{ color: colors.foreground, marginBottom: 12 }}>· {t("liability_we_do_3")}</Text>
            <Text style={{ fontWeight: "700", color: colors.foreground }}>{t("liability_you_do")}</Text>
            <Text style={{ color: colors.foreground }}>· {t("liability_you_do_1")}</Text>
            <Text style={{ color: colors.foreground }}>· {t("liability_you_do_2")}</Text>
            <Text style={{ color: colors.foreground, marginBottom: 12 }}>· {t("liability_you_do_3")}</Text>
            <Text style={{ fontWeight: "700", color: colors.danger }}>{t("liability_we_dont")}</Text>
            <Text style={{ color: colors.foreground }}>· {t("liability_we_dont_1")}</Text>
            <Text style={{ color: colors.foreground }}>· {t("liability_we_dont_2")}</Text>
            <Text style={{ color: colors.foreground }}>· {t("liability_we_dont_3")}</Text>
            <Pressable
              onPress={() => void Linking.openURL(`${site}/responsibility`)}
              style={{ marginTop: 16 }}
            >
              <Text style={{ color: colors.foreground, fontWeight: "700" }}>{t("trust_program_cta")}</Text>
            </Pressable>
          </ScrollView>
          <Button label={t("close")} onPress={() => setShowLiability(false)} />
        </View>
      </Modal>
    </Screen>
  );
}
