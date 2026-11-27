import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { Chip, ChipRow } from "@/components/chip";
import { PublishServiceIntents } from "@/components/publish-service-intents";
import { Button, ErrorText, Field, Muted, Title } from "@/components/ui";
import { TripForm } from "@/components/trip-form";
import { api, mediaUrl, uploadFile } from "@/lib/api";
import { prepareImageUpload } from "@/lib/prepare-image";
import { type CommunityAttachment, type CommunityKind } from "@/lib/community";
import { useI18n } from "@/lib/i18n";
import { colors } from "@/lib/theme";

type AnnounceMode = "colis" | "course";

export function AnnounceComposer({
  onPublished,
}: {
  onPublished: () => void;
}) {
  const router = useRouter();
  const { t } = useI18n();
  const [mode, setMode] = useState<AnnounceMode>("colis");
  const [colisAction, setColisAction] = useState<"carry" | "send" | "receive">(
    "carry"
  );
  const [courseAction, setCourseAction] = useState<"driver" | "passenger">(
    "driver"
  );
  const [kind] = useState<CommunityKind>("OPPORTUNITY");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [attachments, setAttachments] = useState<CommunityAttachment[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [tripLoading, setTripLoading] = useState(false);

  async function pickAttachments() {
    const remaining = 10 - attachments.length;
    if (remaining <= 0) {
      setError("Maximum 10 fichiers par publication.");
      return;
    }
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError("Autorisez l’accès aux photos pour joindre une image ou une vidéo.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      quality: 0.7,
      allowsMultipleSelection: true,
      selectionLimit: remaining,
    });
    if (result.canceled) return;
    setUploading(true);
    setError("");
    try {
      const next = [...attachments];
      for (const [index, asset] of (result.assets ?? []).entries()) {
        const name = asset.fileName || `media-${index + 1}.jpg`;
        const isVideo =
          /\.(mp4|mov|webm|m4v)$/i.test(name) ||
          (asset.mimeType || "").startsWith("video/");
        const file = isVideo
          ? {
              uri: asset.uri,
              name,
              type: asset.mimeType || "video/mp4",
            }
          : await prepareImageUpload(asset);
        const uploaded = await uploadFile("/api/community/upload", file);
        next.push({
          url: uploaded.url,
          name: uploaded.name || name,
          contentType: uploaded.contentType || file.type,
          size: 0,
        });
      }
      setAttachments(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload échoué");
    } finally {
      setUploading(false);
    }
  }

  async function publish() {
    const text = body.trim();
    if (text.length < 10) {
      setError("Décrivez l’annonce (au moins 10 caractères).");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("/api/community/posts", {
        method: "POST",
        body: JSON.stringify({
          kind,
          title: title.trim() || undefined,
          body: text,
          attachments: attachments.length ? attachments : undefined,
        }),
      });
      setTitle("");
      setBody("");
      setAttachments([]);
      onPublished();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Publication impossible");
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1 }}
    >
      <ScrollView keyboardShouldPersistTaps="handled">
        <Title>Annoncer</Title>
        <Muted>{t("community_announce_prompt")}</Muted>
        <View style={{ marginTop: 16 }}>
          <ChipRow>
            <Chip
              label={t("announce_mode_colis")}
              selected={mode === "colis"}
              onPress={() => setMode("colis")}
            />
            <Chip
              label={t("announce_mode_course")}
              selected={mode === "course"}
              onPress={() => setMode("course")}
            />
          </ChipRow>
        </View>
        {mode === "colis" ? (
          <View style={{ marginTop: 12 }}>
            <ChipRow>
              <Chip
                label={t("home_colis_carry")}
                selected={colisAction === "carry"}
                onPress={() => setColisAction("carry")}
              />
              <Chip
                label={t("home_colis_send")}
                selected={colisAction === "send"}
                onPress={() => setColisAction("send")}
              />
              <Chip
                label={t("home_colis_receive")}
                selected={colisAction === "receive"}
                onPress={() => setColisAction("receive")}
              />
            </ChipRow>
          </View>
        ) : (
          <View style={{ marginTop: 12 }}>
            <ChipRow>
              <Chip
                label={t("home_course_driver")}
                selected={courseAction === "driver"}
                onPress={() => setCourseAction("driver")}
              />
              <Chip
                label={t("home_course_passenger")}
                selected={courseAction === "passenger"}
                onPress={() => setCourseAction("passenger")}
              />
            </ChipRow>
          </View>
        )}
        {(mode === "colis" && colisAction === "carry") ||
        (mode === "course" && courseAction === "driver") ? (
          <>
            <ErrorText>{error}</ErrorText>
            <TripForm
              mode="create"
              lyftKind={mode === "course" ? "course" : "colis"}
              submitting={tripLoading}
              onSubmit={async (payload) => {
                setTripLoading(true);
                setError("");
                try {
                  await api("/api/trips", {
                    method: "POST",
                    body: JSON.stringify(payload),
                  });
                  onPublished();
                } catch (e) {
                  setError(e instanceof Error ? e.message : t("retry"));
                } finally {
                  setTripLoading(false);
                }
              }}
            />
          </>
        ) : (
          <>
            <Muted>
              {mode === "course"
                ? t("new_request_course_subtitle")
                : colisAction === "receive"
                  ? t("home_colis_receive")
                  : t("home_colis_send")}
            </Muted>
            <Button
              label={t("community_announce")}
              onPress={() =>
                router.push(
                  mode === "course"
                    ? "/request/new?need=PARCEL&intent=course"
                    : colisAction === "receive"
                      ? "/request/new?need=PARCEL&intent=recevoir"
                      : "/request/new?need=PARCEL&intent=envoyer"
                )
              }
            />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
