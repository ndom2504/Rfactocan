import Ionicons from "@expo/vector-icons/Ionicons";
import { type Href, useFocusEffect, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, mediaUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  DM_REACTION_EMOJIS,
  type ReactionSummary,
} from "@/lib/dm-reactions";
import { formatChatListTime } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { formatStoryViews, isStatusVideoUrl } from "@/lib/member-status";
import {
  clearStoryFeed,
  getStoryFeed,
  type StoryFeedItem,
} from "@/lib/story-feed";

const PHOTO_MS = 5200;
const { width: W, height: H } = Dimensions.get("window");

type StoryViewerRow = {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  viewedAt: string;
  emoji: string | null;
};

function StoryVideo({
  uri,
  paused,
  onEnded,
}: {
  uri: string;
  paused: boolean;
  onEnded: () => void;
}) {
  const player = useVideoPlayer({ uri }, (p) => {
    p.loop = false;
    p.muted = false;
    p.volume = 1;
    p.audioMixingMode = "doNotMix";
  });

  useEffect(() => {
    if (paused) player.pause();
    else player.play();
  }, [paused, player]);

  useEffect(() => {
    const sub = player.addListener("playToEnd", () => onEnded());
    return () => sub.remove();
  }, [player, onEnded]);

  return (
    <VideoView
      player={player}
      style={{ position: "absolute", width: W, height: H }}
      contentFit="contain"
      nativeControls={false}
    />
  );
}

function Avatar({
  url,
  name,
  size = 36,
}: {
  url?: string | null;
  name: string;
  size?: number;
}) {
  if (url) {
    return (
      <Image
        source={{ uri: mediaUrl(url) }}
        style={{ width: size, height: size, borderRadius: size / 2 }}
      />
    );
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: "#5D8443",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: "#fff", fontWeight: "800", fontSize: size * 0.38 }}>
        {name.slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}

export default function StoryViewerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { user } = useAuth();
  const initial = useMemo(() => getStoryFeed(), []);
  const [items, setItems] = useState<StoryFeedItem[]>(initial?.items ?? []);
  const [index, setIndex] = useState(initial?.startIndex ?? 0);
  const [progress, setProgress] = useState(0);
  const [holdPaused, setHoldPaused] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [viewers, setViewers] = useState<StoryViewerRow[] | null>(null);
  const [reactions, setReactions] = useState<ReactionSummary[]>([]);
  const [myEmoji, setMyEmoji] = useState<string | null>(
    initial?.items?.[initial.startIndex ?? 0]?.myEmoji ?? null
  );
  const authorUserId = initial?.userId || initial?.author?.id || "";
  const mine =
    Boolean(initial?.mine) ||
    Boolean(user?.id && authorUserId && user.id === authorUserId);
  const authorName = initial?.author?.displayName || "Rfacto";
  const authorAvatar = initial?.author?.avatarUrl;
  const paused = holdPaused || sheetOpen || inputFocused || sending;
  const viewed = useRef(new Set<string>());
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  function openAuthorProfile() {
    if (!authorUserId) return;
    if (mine) {
      router.push("/profile" as Href);
      return;
    }
    router.push(`/member/${authorUserId}` as Href);
  }

  const close = useCallback(() => {
    clearStoryFeed();
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/messages");
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      if (!initial?.items?.length) close();
      return () => {
        if (timerRef.current) clearInterval(timerRef.current);
      };
    }, [initial, close])
  );

  const current = items[index];
  const currentIsVideo = current
    ? isStatusVideoUrl(current.mediaUrl, current.mediaType)
    : false;

  const goNext = useCallback(() => {
    if (sheetOpen || inputFocused) return;
    setIndex((i) => {
      if (i >= items.length - 1) {
        setTimeout(close, 0);
        return i;
      }
      return i + 1;
    });
  }, [items.length, close, sheetOpen, inputFocused]);

  const goPrev = useCallback(() => {
    if (sheetOpen || inputFocused) return;
    setIndex((i) => (i <= 0 ? 0 : i - 1));
  }, [sheetOpen, inputFocused]);

  const loadEngagement = useCallback(
    async (statusId: string) => {
      try {
        const load = (path: string) =>
          api<{
            viewCount?: number;
            myEmoji?: string | null;
            reactions?: ReactionSummary[];
            viewers?: StoryViewerRow[] | null;
          }>(`/api/member-status/${statusId}/${path}`);
        let data: {
          viewCount?: number;
          myEmoji?: string | null;
          reactions?: ReactionSummary[];
          viewers?: StoryViewerRow[] | null;
        };
        try {
          data = await load("engagement");
        } catch {
          data = await load("view");
        }
        setReactions(data.reactions ?? []);
        setMyEmoji(data.myEmoji ?? null);
        setViewers(data.viewers ?? null);
        if (typeof data.viewCount === "number") {
          setItems((prev) =>
            prev.map((it) =>
              it.id === statusId ? { ...it, viewCount: data.viewCount } : it
            )
          );
        }
      } catch {
        /* optional tables */
      }
    },
    []
  );

  useEffect(() => {
    if (!current) return;
    setReply("");
    setReactions([]);
    setViewers(null);
    setMyEmoji(current.myEmoji ?? null);
    if (!viewed.current.has(current.id) && !mine) {
      viewed.current.add(current.id);
      void api(`/api/member-status/${current.id}/view`, { method: "POST" })
        .then(() => loadEngagement(current.id))
        .catch(() => null);
    } else {
      void loadEngagement(current.id);
    }
  }, [current?.id, mine, loadEngagement]);

  useEffect(() => {
    if (!current || paused || currentIsVideo) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }
    setProgress(0);
    const started = Date.now();
    timerRef.current = setInterval(() => {
      const p = Math.min(1, (Date.now() - started) / PHOTO_MS);
      setProgress(p);
      if (p >= 1) {
        if (timerRef.current) clearInterval(timerRef.current);
        goNext();
      }
    }, 32);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [current?.id, paused, currentIsVideo, goNext]);

  useEffect(() => {
    if (!current || !currentIsVideo || paused) return;
    setProgress(0);
    const started = Date.now();
    const maxMs = 60_000;
    timerRef.current = setInterval(() => {
      setProgress(Math.min(0.95, (Date.now() - started) / maxMs));
    }, 200);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [current?.id, currentIsVideo, paused]);

  async function deleteCurrent() {
    if (!current || !mine) return;
    Alert.alert(t("story_delete"), t("story_delete_confirm"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("community_delete"),
        style: "destructive",
        onPress: () => {
          void (async () => {
            setBusy(true);
            try {
              await api(
                `/api/member-status?id=${encodeURIComponent(current.id)}`,
                { method: "DELETE" }
              );
              const nextItems = items.filter((it) => it.id !== current.id);
              if (!nextItems.length) {
                close();
                return;
              }
              setItems(nextItems);
              setIndex((i) => Math.min(i, nextItems.length - 1));
            } catch (e) {
              Alert.alert(
                t("messages_title"),
                e instanceof Error ? e.message : t("messages_status_failed")
              );
            } finally {
              setBusy(false);
            }
          })();
        },
      },
    ]);
  }

  async function toggleReaction(emoji: string) {
    if (!current || mine) return;
    const prev = myEmoji;
    setMyEmoji(prev === emoji ? null : emoji);
    try {
      const data = await api<{
        myEmoji?: string | null;
        reactions?: ReactionSummary[];
      }>(`/api/member-status/${current.id}/reaction`, {
        method: "PUT",
        body: JSON.stringify({ emoji }),
      });
      setMyEmoji(data.myEmoji ?? null);
      setReactions(data.reactions ?? []);
    } catch (e) {
      setMyEmoji(prev);
      Alert.alert(
        t("messages_title"),
        e instanceof Error ? e.message : t("messages_status_failed")
      );
    }
  }

  async function sendReply() {
    if (!current || mine) return;
    const text = reply.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await api(`/api/member-status/${current.id}/reply`, {
        method: "POST",
        body: JSON.stringify({ body: text }),
      });
      setReply("");
      setInputFocused(false);
      Alert.alert(t("messages_title"), t("story_reply_sent"));
    } catch (e) {
      Alert.alert(
        t("messages_title"),
        e instanceof Error ? e.message : t("messages_status_failed")
      );
    } finally {
      setSending(false);
    }
  }

  if (!current) {
    return <View style={{ flex: 1, backgroundColor: "#0a0a0a" }} />;
  }

  const viewLabel = t("messages_story_views").replace(
    "{n}",
    formatStoryViews(current.viewCount || viewers?.length || 0)
  );

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: "#0a0a0a" }}
      behavior="padding"
      keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
    >
      {currentIsVideo ? (
        <StoryVideo
          key={current.id}
          uri={mediaUrl(current.mediaUrl)}
          paused={paused}
          onEnded={() => {
            setProgress(1);
            goNext();
          }}
        />
      ) : (
        <Image
          source={{ uri: mediaUrl(current.mediaUrl) }}
          style={{ position: "absolute", width: W, height: H }}
          resizeMode="contain"
        />
      )}
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "rgba(0,0,0,0.12)",
        }}
        pointerEvents="none"
      />

      <View style={{ flex: 1, flexDirection: "row" }}>
        <Pressable
          onPress={goPrev}
          onLongPress={() => setHoldPaused(true)}
          onPressOut={() => setHoldPaused(false)}
          style={{ flex: 1 }}
        />
        <Pressable
          onPress={goNext}
          onLongPress={() => setHoldPaused(true)}
          onPressOut={() => setHoldPaused(false)}
          style={{ flex: 1 }}
        />
      </View>

      <View
        style={{
          position: "absolute",
          top: insets.top + 8,
          left: 10,
          right: 10,
          gap: 10,
        }}
      >
        <View style={{ flexDirection: "row", gap: 3 }}>
          {items.map((it, i) => (
            <View
              key={it.id}
              style={{
                flex: 1,
                height: 2.5,
                borderRadius: 2,
                backgroundColor: "rgba(255,255,255,0.28)",
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  height: "100%",
                  width:
                    i < index
                      ? "100%"
                      : i === index
                        ? `${Math.round(progress * 100)}%`
                        : "0%",
                  backgroundColor: "#fff",
                  borderRadius: 2,
                }}
              />
            </View>
          ))}
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Pressable
            onPress={openAuthorProfile}
            disabled={!authorUserId}
            hitSlop={6}
            style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}
          >
            <Avatar url={authorAvatar} name={authorName} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>
                {mine ? t("messages_my_status") : authorName}
              </Text>
              <Pressable
              onPress={() => {
                if (mine) setSheetOpen(true);
              }}
              disabled={!mine}
            >
              <Text style={{ color: "rgba(255,255,255,0.75)", fontSize: 12 }}>
                {mine ? viewLabel : `${index + 1}/${items.length}`}
                {mine ? ` · ${index + 1}/${items.length}` : ""}
              </Text>
            </Pressable>
            </View>
          </Pressable>
          {mine ? (
            <Pressable
              onPress={() => void deleteCurrent()}
              disabled={busy}
              hitSlop={10}
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: "rgba(0,0,0,0.35)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="trash-outline" size={20} color="#fff" />
            </Pressable>
          ) : null}
          <Pressable
            onPress={close}
            hitSlop={10}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: "rgba(0,0,0,0.35)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="close" size={22} color="#fff" />
          </Pressable>
        </View>
      </View>

      {current.caption ? (
        <View
          style={{
            position: "absolute",
            left: 16,
            right: 16,
            bottom: insets.bottom + (mine ? 72 : 118),
            backgroundColor: "rgba(0,0,0,0.45)",
            borderRadius: 14,
            paddingHorizontal: 14,
            paddingVertical: 12,
          }}
          pointerEvents="none"
        >
          <Text style={{ color: "#fff", fontSize: 15, lineHeight: 21 }}>
            {current.caption}
          </Text>
        </View>
      ) : null}

      <View
        style={{
          position: "absolute",
          left: 10,
          right: 10,
          bottom: insets.bottom + 10,
          gap: 8,
        }}
      >
        {mine ? (
          <Pressable
            onPress={() => setSheetOpen(true)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              alignSelf: "flex-start",
              backgroundColor: "rgba(0,0,0,0.5)",
              borderRadius: 999,
              paddingHorizontal: 12,
              paddingVertical: 8,
            }}
          >
            <Ionicons name="eye-outline" size={18} color="#fff" />
            <Text style={{ color: "#fff", fontWeight: "700" }}>{viewLabel}</Text>
            {(viewers ?? []).slice(0, 3).map((row) =>
              row.avatarUrl ? (
                <Image
                  key={row.userId}
                  source={{ uri: mediaUrl(row.avatarUrl) }}
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 11,
                    borderWidth: 1,
                    borderColor: "#fff",
                    marginLeft: -6,
                  }}
                />
              ) : (
                <View
                  key={row.userId}
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 11,
                    backgroundColor: "#8BC34A",
                    alignItems: "center",
                    justifyContent: "center",
                    marginLeft: -6,
                  }}
                >
                  <Text style={{ color: "#11320a", fontSize: 10, fontWeight: "800" }}>
                    {(row.displayName || "?").slice(0, 1).toUpperCase()}
                  </Text>
                </View>
              )
            )}
            {reactions.length ? (
              <Text style={{ color: "rgba(255,255,255,0.85)" }}>
                {reactions.map((r) => `${r.emoji}${r.count > 1 ? r.count : ""}`).join(" ")}
              </Text>
            ) : null}
          </Pressable>
        ) : (
          <>
            <View style={{ flexDirection: "row", justifyContent: "center", gap: 6 }}>
              {DM_REACTION_EMOJIS.map((emoji) => {
                const selected = myEmoji === emoji;
                return (
                  <Pressable
                    key={emoji}
                    onPress={() => void toggleReaction(emoji)}
                    accessibilityLabel={`${t("story_react")} ${emoji}`}
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: selected
                        ? "rgba(139,195,74,0.95)"
                        : "rgba(0,0,0,0.45)",
                    }}
                  >
                    <Text style={{ fontSize: 22 }}>{emoji}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                backgroundColor: "#fff",
                borderRadius: 24,
                paddingLeft: 14,
                paddingRight: 6,
                paddingVertical: 6,
              }}
            >
              <TextInput
                value={reply}
                onChangeText={setReply}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                placeholder={t("story_reply_placeholder").replace("{name}", authorName)}
                placeholderTextColor="#6b7280"
                style={{
                  flex: 1,
                  color: "#111827",
                  fontSize: 15,
                  paddingVertical: 8,
                }}
                maxLength={4000}
                returnKeyType="send"
                onSubmitEditing={() => void sendReply()}
              />
              <Pressable
                onPress={() => void sendReply()}
                disabled={sending || !reply.trim()}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: reply.trim() ? "#8BC34A" : "rgba(255,255,255,0.12)",
                }}
              >
                {sending ? (
                  <ActivityIndicator color="#11320a" size="small" />
                ) : (
                  <Ionicons
                    name="send"
                    size={18}
                    color={reply.trim() ? "#11320a" : "rgba(255,255,255,0.5)"}
                  />
                )}
              </Pressable>
            </View>
          </>
        )}
      </View>

      <Modal
        visible={sheetOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setSheetOpen(false)}
      >
        <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" }}>
          <Pressable style={{ flex: 1 }} onPress={() => setSheetOpen(false)} />
          <View
            style={{
              maxHeight: "62%",
              backgroundColor: "#121212",
              borderTopLeftRadius: 18,
              borderTopRightRadius: 18,
              paddingBottom: insets.bottom + 12,
            }}
          >
          <View
            style={{
              alignSelf: "center",
              width: 40,
              height: 4,
              borderRadius: 2,
              backgroundColor: "rgba(255,255,255,0.28)",
              marginTop: 10,
              marginBottom: 8,
            }}
          />
          <Text
            style={{
              color: "#fff",
              fontWeight: "800",
              fontSize: 16,
              paddingHorizontal: 16,
              marginBottom: 8,
            }}
          >
            {t("story_viewers")} · {viewLabel}
          </Text>
          <FlatList
            data={viewers ?? []}
            keyExtractor={(row) => row.userId}
            ListEmptyComponent={
              <Text
                style={{
                  color: "rgba(255,255,255,0.65)",
                  paddingHorizontal: 16,
                  paddingVertical: 20,
                }}
              >
                {t("story_no_viewers")}
              </Text>
            }
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  setSheetOpen(false);
                  router.push(`/member/${item.userId}` as Href);
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  paddingHorizontal: 16,
                  paddingVertical: 10,
                }}
              >
                <Avatar url={item.avatarUrl} name={item.displayName} size={42} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: "#fff", fontWeight: "700", fontSize: 15 }}>
                    {item.displayName}
                  </Text>
                  <Text style={{ color: "rgba(255,255,255,0.55)", fontSize: 12 }}>
                    {formatChatListTime(item.viewedAt)}
                  </Text>
                </View>
                {item.emoji ? (
                  <Text style={{ fontSize: 22 }}>{item.emoji}</Text>
                ) : null}
              </Pressable>
            )}
          />
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}
