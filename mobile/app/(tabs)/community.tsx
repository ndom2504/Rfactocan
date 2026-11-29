import { type Href, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Image,
  Pressable,
  Share,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type ViewToken,
} from "react-native";
import { Button, ErrorText, Screen } from "@/components/ui";
import { CommunityVideoPlayer } from "@/components/community-video-player";
import { api, getApiUrl, getToken, mediaUrl } from "@/lib/api";
import {
  attachmentIsImage,
  attachmentIsVideo,
  FILTERS,
  isNativeCommunityPostId,
  type CommunityFilter,
  type CommunityPost,
  KIND_LABELS,
} from "@/lib/community";
import {
  collectCommunityVideos,
  setCommunityVideoFeed,
} from "@/lib/community-video-feed";
import { startDirectChat } from "@/lib/dm";
import { formatRelativeTime } from "@/lib/format";
import { showIdentityVerified } from "@/lib/kyc";
import { useI18n } from "@/lib/i18n";
import { useOptionalTheme } from "@/lib/theme-context";
import { colors as lightColors } from "@/lib/theme";
import { ListingAvatars, ListingFacts } from "@/components/listing-meta";
import { CourseRideCard } from "@/components/course-ride-card";
import { communityListingCta } from "@/lib/lyft-cta";

function firstPathId(href: string, prefix: string) {
  if (!href.startsWith(prefix)) return "";
  return href.slice(prefix.length).split(/[/?#]/)[0] ?? "";
}

function listingHref(item: CommunityPost): Href | null {
  const href = item.href ?? "";
  const tripId = firstPathId(href, "/trips/");
  if (tripId) return `/trip/${tripId}`;
  const requestId = firstPathId(href, "/requests/");
  if (requestId) return `/request/${requestId}`;
  if (href.startsWith("/shops") || href.startsWith("/services")) {
    return "/(tabs)" as Href;
  }
  const communityId = firstPathId(href, "/community/");
  if (communityId) return `/community/${communityId}`;
  const memberId = firstPathId(href, "/member/");
  if (memberId) return `/member/${memberId}` as Href;
  if (href.includes("/ambassador") || href.startsWith("/herald")) {
    return "/herald" as Href;
  }

  if (item.id.startsWith("trip:")) return `/trip/${item.id.slice(5)}`;
  if (item.id.startsWith("parcel:")) return `/request/${item.id.slice(7)}`;
  if (item.id.startsWith("job:")) return `/request/${item.id.slice(4)}`;
  if (item.id.startsWith("shop:") || item.id.startsWith("svc:")) {
    return "/(tabs)" as Href;
  }
  if (item.id.startsWith("meet:")) return "/(tabs)" as Href;
  if (isNativeCommunityPostId(item.id)) return `/community/${item.id}`;
  return null;
}

function isMapsPreviewUrl(url: string) {
  return url.includes("/api/maps/preview");
}

function isLyftCard(item: CommunityPost) {
  return (
    item.kind === "PARCEL" ||
    item.kind === "RIDE" ||
    item.source === "trip" ||
    item.source === "parcel"
  );
}

function FeedImage({ url }: { url: string }) {
  const colors = useOptionalTheme()?.colors ?? lightColors;
  const [ratio, setRatio] = useState<number | null>(null);
  const [headers, setHeaders] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!isMapsPreviewUrl(url)) return;
    void getToken().then((token) => {
      if (!token) return;
      const bearer = `Bearer ${token}`;
      setHeaders({
        Authorization: bearer,
        "X-Rfacto-Authorization": bearer,
      });
    });
  }, [url]);
  return (
    <Image
      source={{
        uri: url,
        headers: isMapsPreviewUrl(url) ? headers : undefined,
      }}
      onLoad={(e) => {
        const { width, height } = e.nativeEvent.source;
        if (width > 0 && height > 0) setRatio(width / height);
      }}
      style={{
        width: "100%",
        aspectRatio: ratio ?? 2,
        backgroundColor: colors.surface2,
      }}
      resizeMode="cover"
    />
  );
}

function Avatar({ name, url }: { name: string; url?: string | null }) {
  const colors = useOptionalTheme()?.colors ?? lightColors;
  const src = url ? mediaUrl(url) : "";
  if (src) {
    return (
      <Image
        source={{ uri: src }}
        style={{
          width: 48,
          height: 48,
          borderRadius: 24,
          backgroundColor: colors.accentSoft,
        }}
      />
    );
  }
  return (
    <View
      style={{
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: colors.accentSoft,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 18 }}>
        {(name || "R").slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}

function ActionCell({
  label,
  onPress,
  disabled,
  active,
  busy,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  active?: boolean;
  busy?: boolean;
}) {
  const colors = useOptionalTheme()?.colors ?? lightColors;
  const locked = Boolean(disabled || busy);
  return (
    <View style={{ flex: 1 }} collapsable={false}>
      <TouchableOpacity
        accessibilityRole="button"
        activeOpacity={0.65}
        disabled={locked}
        onPress={onPress}
        style={{
          minHeight: 48,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 2,
          paddingVertical: 6,
          opacity: locked ? 0.4 : 1,
        }}
      >
        {busy ? (
          <ActivityIndicator size="small" color={colors.accent} />
        ) : (
          <Text
            numberOfLines={2}
            style={{
              fontSize: 11,
              lineHeight: 14,
              fontWeight: "700",
              textAlign: "center",
              color: active ? colors.accent : colors.muted,
            }}
          >
            {label}
          </Text>
        )}
      </TouchableOpacity>
    </View>
  );
}

export default function CommunityScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const colors = useOptionalTheme()?.colors ?? lightColors;
  const params = useLocalSearchParams<{ annoncer?: string }>();
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [filter, setFilter] = useState<CommunityFilter>("");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [inViewIds, setInViewIds] = useState<Record<string, boolean>>({});
  const [soundPostId, setSoundPostId] = useState<string | null>(null);
  const actionLock = useRef(false);
  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 45,
  }).current;
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const next: Record<string, boolean> = {};
      let best: { id: string; pct: number } | null = null;
      for (const token of viewableItems) {
        const post = token.item as CommunityPost | undefined;
        if (!post?.id) continue;
        next[post.id] = true;
        const hasVideo = (post.attachments ?? []).some(attachmentIsVideo);
        const pct = token.percentVisible ?? 0;
        if (hasVideo && (!best || pct > best.pct)) {
          best = { id: post.id, pct };
        }
      }
      setInViewIds(next);
      setSoundPostId(best?.id ?? null);
    }
  ).current;

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 350);
    return () => clearTimeout(t);
  }, [query]);

  const load = useCallback(async () => {
    setError("");
    setLoading(true);
    try {
      const q = debouncedQuery.trim();
      const params = new URLSearchParams({ limit: "80" });
      if (filter) params.set("kind", filter);
      if (q) params.set("q", q);
      const path = `/api/community/posts?${params.toString()}`;
      const wantPeople = filter === "PEOPLE" || Boolean(q);
      const [feed, members] = await Promise.all([
        api<{ posts: CommunityPost[] }>(path),
        wantPeople
          ? api<{ posts?: CommunityPost[] }>(
              `/api/members/search?${new URLSearchParams({
                q,
                limit: "80",
              }).toString()}`
            ).catch(() => ({ posts: [] as CommunityPost[] }))
          : Promise.resolve({ posts: [] as CommunityPost[] }),
      ]);
      const byId = new Map<string, CommunityPost>();
      for (const post of members.posts ?? []) byId.set(post.id, post);
      for (const post of feed.posts ?? []) {
        if (!byId.has(post.id)) byId.set(post.id, post);
      }
      const merged = [...byId.values()];
      setPosts(
        filter === "PEOPLE"
          ? merged.filter((post) => post.kind === "PEOPLE" || post.id.startsWith("member:"))
          : merged
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    } finally {
      setLoading(false);
    }
  }, [filter, debouncedQuery]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  useEffect(() => {
    if (params.annoncer === "1") {
      router.replace("/(tabs)/announce");
    }
  }, [params.annoncer, router]);

  const visible = posts;

  function filterLabel(id: CommunityFilter) {
    switch (id) {
      case "PARCEL":
        return t("community_kind_parcel");
      case "RIDE":
        return t("community_kind_ride");
      case "PEOPLE":
        return t("community_kind_people");
      default:
        return t("filter_all");
    }
  }

  function kindLabel(kind: string) {
    const keys: Record<string, "community_kind_announce" | "community_kind_trip" | "community_kind_parcel" | "community_kind_ride" | "community_kind_people" | "community_kind_service" | "community_kind_product" | "community_kind_gift" | "community_kind_business" | "community_kind_opportunity" | "community_kind_community"> = {
      ANNOUNCE: "community_kind_announce",
      TRIP: "community_kind_trip",
      PARCEL: "community_kind_parcel",
      RIDE: "community_kind_ride",
      PEOPLE: "community_kind_people",
      SERVICE: "community_kind_service",
      PRODUCT: "community_kind_product",
      GIFT: "community_kind_gift",
      BUSINESS: "community_kind_business",
      OPPORTUNITY: "community_kind_opportunity",
      COMMUNITY: "community_kind_community",
    };
    const key = keys[kind];
    return key ? t(key) : KIND_LABELS[kind] || kind;
  }

  function runExclusive(key: string, run: () => void | Promise<void>) {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusyKey(key);
    setError("");
    void Promise.resolve()
      .then(run)
      .catch((e) => {
        setError(e instanceof Error ? e.message : t("retry"));
      })
      .finally(() => {
        setBusyKey(null);
        setTimeout(() => {
          actionLock.current = false;
        }, 400);
      });
  }

  function contactMember(item: CommunityPost) {
    const authorId = item.author?.id;
    if (!authorId || item.isOwner) return;
    runExclusive(`${item.id}:contact`, async () => {
      const threadId = await startDirectChat({ toUserId: authorId });
      if (!threadId) throw new Error(t("retry"));
      router.push(`/messages/${threadId}` as Href);
    });
  }

  function openListing(item: CommunityPost) {
    const href = item.href ?? "";
    if (/^https?:\/\//i.test(href)) {
      void Linking.openURL(href);
      return;
    }
    const dest = listingHref(item);
    if (dest) router.push(dest);
  }

  function openComments(item: CommunityPost) {
    runExclusive(`${item.id}:comments`, async () => {
      if (isNativeCommunityPostId(item.id) && (item.source === "post" || !item.source)) {
        router.push(`/community/${item.id}`);
        return;
      }
      const data = await api<{ post?: { id: string }; error?: string }>(
        "/api/community/posts/ensure-source",
        {
          method: "POST",
          body: JSON.stringify({ feedId: item.id }),
        }
      );
      if (!data.post?.id) {
        throw new Error(data.error || "Impossible d'ouvrir les commentaires");
      }
      router.push(`/community/${data.post.id}`);
    });
  }

  function toggleConnect(item: CommunityPost) {
    const authorId = item.author?.id;
    if (!authorId || item.isOwner) return;
    runExclusive(`${item.id}:connect`, async () => {
      const connected = Boolean(item.author?.connectedByMe);
      const data = await api<{ connected?: boolean; connectionCount?: number }>(
        connected
          ? `/api/connections?userId=${encodeURIComponent(authorId)}`
          : "/api/connections",
        connected
          ? { method: "DELETE" }
          : {
              method: "POST",
              body: JSON.stringify({ userId: authorId }),
            }
      );
      setPosts((prev) =>
        prev.map((p) =>
          p.author?.id === authorId
            ? {
                ...p,
                author: {
                  ...p.author!,
                  connectedByMe: Boolean(data.connected),
                  connectionCount:
                    typeof data.connectionCount === "number"
                      ? data.connectionCount
                      : p.author?.connectionCount ?? 0,
                },
              }
            : p
        )
      );
    });
  }

  async function sharePost(item: CommunityPost) {
    const url = `${getApiUrl()}/share/community/${encodeURIComponent(item.id)}`;
    try {
      await Share.share({
        message: `${item.title || item.author?.displayName || "Rfacto"}\n${url}`,
        url,
      });
    } catch {
      /* cancelled */
    }
  }

  async function setPostAsStatus(item: CommunityPost) {
    const media = (item.attachments ?? []).find(
      (a) => attachmentIsImage(a) || attachmentIsVideo(a)
    );
    if (!media) {
      Alert.alert(t("messages_title"), t("community_status_no_media"));
      return;
    }
    const isVideo = attachmentIsVideo(media);
    try {
      const payload = {
        kind: "STORY",
        mediaUrl: media.url,
        mediaType: isVideo ? "video" : "image",
        caption: item.title?.trim() || undefined,
        mirrorCommunity: false,
      };
      try {
        await api("/api/member-status", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      } catch (first) {
        const msg = first instanceof Error ? first.message : "";
        if (msg.includes("404") || msg.includes("Erreur 404")) {
          await api("/api/status", {
            method: "POST",
            body: JSON.stringify(payload),
          });
        } else {
          throw first;
        }
      }
      Alert.alert(t("messages_title"), t("messages_status_published"));
    } catch (e) {
      Alert.alert(
        t("messages_title"),
        e instanceof Error ? e.message : t("messages_status_failed")
      );
    }
  }

  async function deletePost(item: CommunityPost) {
    let url: string | null = null;
    if (item.id.startsWith("svc:") || item.id.startsWith("shop-product:")) {
      return;
    } else if (isNativeCommunityPostId(item.id)) {
      url = `/api/community/posts/${item.id}`;
    } else if (item.listing?.resource === "trip") {
      url = `/api/trips/${item.listing.resourceId}`;
    } else if (item.listing?.resource === "parcel") {
      url = `/api/requests/${item.listing.resourceId}`;
    } else if (item.id.startsWith("trip:")) {
      url = `/api/trips/${item.id.slice(5)}`;
    } else if (item.id.startsWith("parcel:")) {
      url = `/api/requests/${item.id.slice(7)}`;
    }
    if (!url) return;
    await api(url, { method: "DELETE" });
    setPosts((prev) => prev.filter((p) => p.id !== item.id));
  }

  function openPostOptions(item: CommunityPost) {
    const hasMedia = (item.attachments ?? []).some(
      (a) => attachmentIsImage(a) || attachmentIsVideo(a)
    );
    const isOwnerNative =
      Boolean(item.isOwner) && isNativeCommunityPostId(item.id);
    const listingOwner = Boolean(item.isOwner && item.listing);
    const canDelete =
      Boolean(item.isOwner) &&
      (isNativeCommunityPostId(item.id) ||
        item.id.startsWith("svc:") ||
        item.id.startsWith("shop-product:") ||
        listingOwner);
    const buttons: {
      text: string;
      style?: "cancel" | "destructive" | "default";
      onPress?: () => void;
    }[] = [
      {
        text: t("community_share"),
        onPress: () => void sharePost(item),
      },
    ];
    if (hasMedia) {
      buttons.push({
        text: t("community_set_as_status"),
        onPress: () => void setPostAsStatus(item),
      });
    }
    if (isOwnerNative) {
      buttons.push({
        text: t("community_edit"),
        onPress: () => router.push(`/community/${item.id}` as Href),
      });
    }
    if (listingOwner) {
      buttons.push({
        text: t("listing_edit"),
        onPress: () => openListing(item),
      });
      buttons.push({
        text: t("listing_see_bookings"),
        onPress: () => router.push("/(tabs)/bookings" as Href),
      });
      buttons.push({
        text: t("listing_cancel"),
        onPress: () => {
          Alert.alert(t("listing_cancel"), t("listing_cancel_confirm"), [
            { text: t("cancel"), style: "cancel" },
            {
              text: t("listing_cancel"),
              style: "destructive",
              onPress: () =>
                void runExclusive(`${item.id}:cancel`, async () => {
                  const path =
                    item.listing?.resource === "parcel"
                      ? `/api/requests/${item.listing.resourceId}`
                      : `/api/trips/${item.listing?.resourceId}`;
                  await api(path, {
                    method: "PATCH",
                    body: JSON.stringify({ status: "CANCELLED" }),
                  });
                  setPosts((prev) => prev.filter((p) => p.id !== item.id));
                }),
            },
          ]);
        },
      });
    }
    if (!item.isOwner) {
      buttons.push({
        text: t("community_report"),
        onPress: () => {
          Alert.alert(t("community_report"), t("community_report_reason"), [
            { text: t("cancel"), style: "cancel" },
            {
              text: t("community_report_send"),
              style: "destructive",
              onPress: () =>
                void runExclusive(`${item.id}:report`, async () => {
                  const postId = isNativeCommunityPostId(item.id) ? item.id : "";
                  await api("/api/reports", {
                    method: "POST",
                    body: JSON.stringify(
                      postId
                        ? { communityPostId: postId, reason: t("community_report") }
                        : {
                            targetUserId: item.author?.id,
                            reason: t("community_report"),
                          }
                    ),
                  });
                  Alert.alert(t("messages_title"), t("community_report_sent"));
                }),
            },
          ]);
        },
      });
    }
    if (canDelete) {
      buttons.push({
        text: listingOwner ? t("listing_delete") : t("community_delete"),
        style: "destructive",
        onPress: () => {
          Alert.alert(
            listingOwner ? t("listing_delete") : t("community_delete"),
            listingOwner
              ? t("listing_delete_confirm")
              : t("community_delete_confirm"),
            [
            { text: t("cancel"), style: "cancel" },
            {
              text: listingOwner ? t("listing_delete") : t("community_delete"),
              style: "destructive",
              onPress: () =>
                void runExclusive(`${item.id}:delete`, () => deletePost(item)),
            },
          ]);
        },
      });
    }
    buttons.push({ text: t("cancel"), style: "cancel" });
    Alert.alert(
      item.title?.trim() || item.author?.displayName || "Rfacto",
      undefined,
      buttons
    );
  }

  const header: ReactNode = (
    <View style={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 }}>
      <Text
        style={{
          fontSize: 28,
          fontWeight: "800",
          textAlign: "center",
          color: colors.foreground,
          letterSpacing: -0.4,
        }}
      >
        {t("nav_community")}
      </Text>
      <Text
        style={{
          marginTop: 8,
          fontSize: 15,
          lineHeight: 22,
          textAlign: "center",
          color: colors.muted,
          paddingHorizontal: 8,
        }}
      >
        {t("community_announce_prompt")}
      </Text>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          justifyContent: "center",
          gap: 8,
          marginTop: 18,
        }}
      >
        {FILTERS.map((item) => {
          const selected = filter === item.id;
          return (
            <Pressable
              key={item.id || "all"}
              onPress={() => setFilter(item.id)}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 8,
                borderRadius: 999,
                backgroundColor: selected ? colors.accent : colors.surface,
                borderWidth: 1,
                borderColor: selected ? colors.accent : colors.border,
              }}
            >
              <Text
                style={{
                  fontWeight: "700",
                  fontSize: 13,
                  color: selected ? colors.white : colors.foreground,
                }}
              >
                {filterLabel(item.id)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder={t("community_search_placeholder")}
        placeholderTextColor={colors.muted}
        style={{
          marginTop: 14,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 14,
          paddingHorizontal: 14,
          paddingVertical: 12,
          fontSize: 16,
          color: colors.foreground,
        }}
      />
    </View>
  );

  return (
    <Screen style={{ padding: 0 }}>
      {error ? (
        <View style={{ paddingHorizontal: 16 }}>
          <ErrorText>{error}</ErrorText>
        </View>
      ) : null}
      <FlatList
        data={visible}
        keyExtractor={(item) => item.id}
        refreshing={false}
        onRefresh={() => void load()}
        ListHeaderComponent={header}
        contentContainerStyle={{ paddingBottom: 40 }}
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={colors.accent} style={{ marginTop: 32 }} />
          ) : (
            <Text
              style={{
                marginTop: 28,
                paddingHorizontal: 28,
                textAlign: "center",
                color: colors.muted,
                fontSize: 15,
                lineHeight: 22,
              }}
            >
              {query.trim()
                ? t("community_search_empty")
                : t("community_empty")}
            </Text>
          )
        }
        renderItem={({ item }) => {
          const photos = (item.attachments ?? []).filter(attachmentIsImage);
          const videos = (item.attachments ?? []).filter(attachmentIsVideo);
          const longBody =
            item.body.length > 280 || (item.body.match(/\n/g) || []).length >= 5;
          const isOpen = Boolean(expanded[item.id]);
          const profile = item.id.startsWith("member:");
          const lyft = isLyftCard(item);
          const courseCard = Boolean(
            lyft &&
              item.listing &&
              (item.listing.kind === "colis" ||
                (item.listing.kind === "course" &&
                  item.listing.resource === "trip"))
          );
          const mapUrl =
            (item.attachments ?? []).find(
              (att) =>
                att.url.includes("/api/maps/preview") || att.name === "itineraire"
            )?.url ?? null;
          const identifier = item.body
            .split("\n")
            .map((line) => line.trim())
            .find((line) => line.toLowerCase().startsWith("identifiant"))
            ?.replace(/^[^:]+:\s*/, "");
          const slogan = item.author?.bio?.trim() ?? "";
          const name = item.author?.displayName || "Rfacto";
          const authorId = item.author?.id;
          const openMember = () => {
            if (authorId) router.push(`/member/${authorId}` as Href);
          };
          return (
            <View
              style={{
                backgroundColor: colors.surface,
                marginHorizontal: 16,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: colors.border,
                overflow: "hidden",
              }}
            >
              {courseCard && item.listing ? (
                <CourseRideCard
                  href={listingHref(item)}
                  listing={item.listing}
                  author={item.author}
                  fromCity={item.fromCity}
                  toCity={item.toCity}
                  title={item.title}
                  mapUrl={mapUrl ? mediaUrl(mapUrl) : null}
                  isOwner={item.isOwner}
                />
              ) : null}
              {!courseCard ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  paddingHorizontal: 14,
                  paddingTop: 12,
                  paddingBottom: 8,
                }}
              >
                <Pressable onPress={openMember} disabled={!authorId}>
                  <Avatar name={name} url={item.author?.avatarUrl} />
                </Pressable>
                <Pressable
                  onPress={openMember}
                  disabled={!authorId}
                  style={{ flex: 1 }}
                >
                  <Text
                    style={{
                      fontWeight: "700",
                      color: colors.foreground,
                      fontSize: 15,
                    }}
                    numberOfLines={1}
                  >
                    {name}
                    {showIdentityVerified(item.author?.verified)
                      ? ` · ${t("verified")}`
                      : ""}
                  </Text>
                  <Text
                    style={{
                      marginTop: 2,
                      color: colors.muted,
                      fontSize: 12,
                    }}
                    numberOfLines={1}
                  >
                    {kindLabel(item.kind)}
                    {formatRelativeTime(item.createdAt)
                      ? ` · ${formatRelativeTime(item.createdAt)}`
                      : ""}
                    {` · ${item.author?.connectionCount ?? 0} ${t("community_connections")}`}
                  </Text>
                </Pressable>
                {profile ? null : (
                <Pressable
                  onPress={() => openPostOptions(item)}
                  hitSlop={8}
                  accessibilityLabel={t("my_projects_options")}
                >
                  <Ionicons name="ellipsis-vertical" size={20} color={colors.muted} />
                </Pressable>
                )}
              </View>
              ) : profile ? null : (
                <View style={{ alignItems: "flex-end", paddingRight: 8, paddingTop: 4 }}>
                  <Pressable
                    onPress={() => openPostOptions(item)}
                    hitSlop={8}
                    accessibilityLabel={t("my_projects_options")}
                  >
                    <Ionicons name="ellipsis-vertical" size={20} color={colors.muted} />
                  </Pressable>
                </View>
              )}

              {courseCard ? null : profile ? (
                <View style={{ paddingHorizontal: 14, paddingBottom: 8 }}>
                  {item.title?.trim() ? (
                    <Text
                      style={{
                        fontWeight: "700",
                        fontSize: 16,
                        color: colors.foreground,
                        marginBottom: 6,
                        textAlign: "center",
                      }}
                    >
                      {item.title.trim()}
                    </Text>
                  ) : null}
                  {identifier ? (
                    <Text
                      style={{
                        color: colors.foreground,
                        lineHeight: 21,
                        textAlign: "center",
                      }}
                    >
                      {t("community_identifier")} : {identifier}
                    </Text>
                  ) : null}
                  {slogan ? (
                    <View style={{ marginTop: 10 }}>
                      <Text
                        style={{
                          color: colors.muted,
                          fontSize: 12,
                          fontWeight: "700",
                          letterSpacing: 0.4,
                          textAlign: "center",
                          textTransform: "uppercase",
                        }}
                      >
                        {t("community_slogan")}
                      </Text>
                      <Text
                        style={{
                          marginTop: 4,
                          color: colors.foreground,
                          lineHeight: 21,
                          textAlign: "center",
                        }}
                      >
                        {slogan}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : item.title?.trim() ? (
                <Pressable
                  onPress={() => openListing(item)}
                  style={{ paddingHorizontal: 14 }}
                >
                  <Text
                    style={{
                      fontWeight: "700",
                      fontSize: 16,
                      color: colors.foreground,
                      marginBottom: 4,
                      textAlign: lyft ? "center" : "left",
                    }}
                  >
                    {item.title.trim()}
                  </Text>
                </Pressable>
              ) : null}

              {!courseCard && lyft && item.listing ? (
                <ListingFacts listing={item.listing} />
              ) : null}

              {!courseCard && lyft
                ? photos.map((photo) => (
                    <FeedImage key={photo.url} url={mediaUrl(photo.url)} />
                  ))
                : null}
              {!courseCard && lyft && item.listing ? (
                <ListingAvatars guests={item.listing.guests ?? []} />
              ) : null}

              {!courseCard && !profile && item.body ? (
                <Text
                  style={{
                    color: colors.foreground,
                    lineHeight: 22,
                    paddingHorizontal: 14,
                    paddingBottom: 8,
                    textAlign: lyft ? "center" : "left",
                  }}
                  numberOfLines={longBody && !isOpen ? 8 : undefined}
                >
                  {item.body}
                </Text>
              ) : null}
              {!courseCard && longBody ? (
                <Pressable
                  onPress={() =>
                    setExpanded((prev) => ({
                      ...prev,
                      [item.id]: !prev[item.id],
                    }))
                  }
                  style={{ paddingHorizontal: 14, paddingBottom: 8 }}
                >
                  <Text
                    style={{
                      color: colors.accent,
                      fontWeight: "700",
                      fontSize: 13,
                    }}
                  >
                    {isOpen ? t("community_read_less") : t("community_read_more")}
                  </Text>
                </Pressable>
              ) : null}

              {lyft
                ? null
                : photos.map((photo) => (
                    <FeedImage key={photo.url} url={mediaUrl(photo.url)} />
                  ))}
              {videos.map((video) => (
                <CommunityVideoPlayer
                  key={video.url}
                  url={mediaUrl(video.url)}
                  edgeToEdge
                  inView={Boolean(inViewIds[item.id])}
                  canHear={soundPostId === item.id}
                  onOpenFeed={(url) => {
                    setCommunityVideoFeed(collectCommunityVideos(posts), url);
                    router.push("/community/videos");
                  }}
                />
              ))}

              {!profile && (item.commentCount ?? 0) > 0 ? (
                <Text
                  style={{
                    color: colors.muted,
                    fontSize: 12,
                    paddingHorizontal: 14,
                    paddingTop: 8,
                  }}
                >
                  {item.commentCount} {t("community_comment_action")}
                </Text>
              ) : null}

              <View
                style={{
                  marginTop: 4,
                  flexDirection: "row",
                  flexWrap: "wrap",
                  paddingHorizontal: 4,
                  paddingVertical: 4,
                  borderTopWidth: 1,
                  borderTopColor: colors.border,
                }}
              >
                <ActionCell
                  label={
                    item.author?.connectedByMe
                      ? t("community_connected")
                      : t("community_connect")
                  }
                  active={Boolean(item.author?.connectedByMe)}
                  disabled={item.isOwner}
                  busy={busyKey === `${item.id}:connect`}
                  onPress={() => toggleConnect(item)}
                />
                {lyft && !courseCard ? (
                  <ActionCell
                    label={(() => {
                      const cta = communityListingCta({
                        isOwner: item.isOwner,
                        listingKind: item.listing?.kind,
                        feedKind: item.kind,
                      });
                      if (cta === "carry_parcel") return t("community_cta_carry");
                      if (cta === "book_seat") return t("community_cta_book_seat");
                      if (cta === "manage") return t("community_cta_manage");
                      return t("community_see");
                    })()}
                    onPress={() =>
                      runExclusive(`${item.id}:see`, () => openListing(item))
                    }
                  />
                ) : null}
                {profile || lyft ? (
                  <ActionCell
                    label={t("community_contact")}
                    disabled={item.isOwner}
                    busy={busyKey === `${item.id}:contact`}
                    onPress={() => contactMember(item)}
                  />
                ) : null}
                {profile || lyft ? null : (
                <>
                <ActionCell
                  label={t("community_comment_action")}
                  busy={busyKey === `${item.id}:comments`}
                  onPress={() => openComments(item)}
                />
                <ActionCell
                  label={t("community_see")}
                  onPress={() =>
                    runExclusive(`${item.id}:see`, () => openListing(item))
                  }
                />
                <ActionCell
                  label={t("community_share")}
                  onPress={() =>
                    void runExclusive(`${item.id}:share`, () => sharePost(item))
                  }
                />
                </>
                )}
              </View>
            </View>
          );
        }}
      />
    </Screen>
  );
}
