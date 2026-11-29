"use client";

import { useCallback, useEffect, useState, Suspense, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CommunityMediaGrid } from "@/components/community-media-grid";
import { CommunityPostActions } from "@/components/community-post-actions";
import { ExpandableText } from "@/components/expandable-text";
import {
  absoluteShareUrl,
  CommunityShareButton,
} from "@/components/community-share-button";
import { communitySharePath } from "@/lib/community-share";
import { UserAvatar } from "@/components/user-avatar";
import { NewTripForm } from "@/components/new-trip-form";
import { useI18n } from "@/components/locale-provider";
import { showIdentityVerified } from "@/lib/kyc-policy";
import {
  COMMUNITY_FEED_FILTERS,
  COMMUNITY_MAX_ATTACHMENTS,
  type CommunityAttachment,
  type CommunityFeedFilterId,
  type CommunityPostKindId,
} from "@/lib/community";
import { uploadCommunityAttachment } from "@/lib/community-upload-client";
import type { DictKey } from "@/lib/i18n";
import { formatRelativeTime } from "@/lib/utils";
import { isNativeCommunityPostId } from "@/lib/community-source";
import { ListingAvatars } from "@/components/listing-avatars";
import { ListingFacts } from "@/components/listing-facts";
import { ListingOwnerMenu } from "@/components/listing-owner-menu";
import { CourseRideCard } from "@/components/course-ride-card";
import type { ListingCard } from "@/lib/listing-card";
import { communityListingCta, LISTING_CTA_LABEL_FR } from "@/lib/lyft-cta";

type FeedPost = {
  id: string;
  kind: string;
  title: string | null;
  body: string;
  attachments: CommunityAttachment[];
  createdAt: string;
  href?: string | null;
  source?: "post" | "service" | "shop" | "trip" | "parcel" | "job" | "meet";
  isOwner: boolean;
  viewCount?: number;
  commentCount?: number;
  author: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
    bannerUrl?: string | null;
    bio: string | null;
    country: string | null;
    verified: boolean;
    ratingAvg: number;
    ratingCount: number;
    connectionCount?: number;
    connectedByMe?: boolean;
  };
  listing?: ListingCard | null;
  fromCity?: string | null;
  toCity?: string | null;
};

const kindLabelKey: Record<string, DictKey> = {
  ANNOUNCE: "community_kind_announce",
  TRIP: "community_kind_trip",
  PARCEL: "community_kind_parcel",
  RIDE: "community_kind_ride",
  SERVICE: "community_kind_service",
  PRODUCT: "community_kind_product",
  GIFT: "community_kind_gift",
  BUSINESS: "community_kind_business",
  OPPORTUNITY: "community_kind_opportunity",
  COMMUNITY: "community_kind_community",
  JOB: "community_kind_jobs",
  MEET: "community_kind_meet",
  PEOPLE: "community_kind_people",
};

function isLyftCard(post: FeedPost) {
  return (
    post.kind === "PARCEL" ||
    post.kind === "RIDE" ||
    post.source === "trip" ||
    post.source === "parcel"
  );
}

const ANNOUNCE_MODES: { id: "colis" | "course"; labelKey: DictKey }[] = [
  { id: "colis", labelKey: "announce_mode_colis" },
  { id: "course", labelKey: "announce_mode_course" },
];

export function CommunityFeed() {
  const { t } = useI18n();
  const router = useRouter();
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"" | CommunityFeedFilterId>("");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [commentingId, setCommentingId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [kind, setKind] = useState<CommunityPostKindId>("OPPORTUNITY");
  const [announceMode, setAnnounceMode] = useState<"colis" | "course">("colis");
  const [colisAction, setColisAction] = useState<"carry" | "send" | "receive">(
    "carry"
  );
  const [courseAction, setCourseAction] = useState<"driver" | "passenger">(
    "driver"
  );
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [attachments, setAttachments] = useState<CommunityAttachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("annoncer") === "1") setComposerOpen(true);
      const k = params.get("kind");
      if (
        k &&
        (COMMUNITY_FEED_FILTERS as readonly string[]).includes(k.toUpperCase())
      ) {
        setFilter(k.toUpperCase() as CommunityFeedFilterId);
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query), 350);
    return () => window.clearTimeout(t);
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filter) params.set("kind", filter);
      if (debouncedQuery.trim()) params.set("q", debouncedQuery.trim());
      params.set("limit", "80");
      const qs = params.toString();
      const q = debouncedQuery.trim();
      const wantPeople = filter === "PEOPLE" || Boolean(q);
      const [feedRes, membersRes] = await Promise.all([
        fetch(`/api/community/posts${qs ? `?${qs}` : ""}`),
        wantPeople
          ? fetch(
              `/api/members/search?${new URLSearchParams({
                q,
                limit: "80",
              }).toString()}`
            ).catch(() => null)
          : Promise.resolve(null),
      ]);
      const text = await feedRes.text();
      let data: { posts?: FeedPost[]; error?: string } = {};
      try {
        data = text ? (JSON.parse(text) as { posts?: FeedPost[]; error?: string }) : {};
      } catch {
        throw new Error("Impossible de charger la communauté");
      }
      if (!feedRes.ok) throw new Error(data.error || "Erreur");
      let memberPosts: FeedPost[] = [];
      if (membersRes?.ok) {
        try {
          const memberData = (await membersRes.json()) as { posts?: FeedPost[] };
          memberPosts = memberData.posts ?? [];
        } catch {
          memberPosts = [];
        }
      }
      const byId = new Map<string, FeedPost>();
      for (const post of memberPosts) byId.set(post.id, post);
      for (const post of data.posts ?? []) {
        if (!byId.has(post.id)) byId.set(post.id, post);
      }
      const merged = [...byId.values()];
      setPosts(
        filter === "PEOPLE"
          ? merged.filter(
              (post) => post.kind === "PEOPLE" || post.id.startsWith("member:")
            )
          : merged
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    } finally {
      setLoading(false);
    }
  }, [filter, debouncedQuery]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!composerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy && !uploading) setComposerOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [composerOpen, busy, uploading]);

  async function onFilesSelected(files: FileList | null) {
    if (!files?.length) return;
    const remaining = COMMUNITY_MAX_ATTACHMENTS - attachments.length;
    if (remaining <= 0) {
      setError(t("community_attachments_max"));
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const next: CommunityAttachment[] = [...attachments];
      for (const file of Array.from(files).slice(0, remaining)) {
        next.push(await uploadCommunityAttachment(file));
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
      setError(t("community_body_placeholder"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/community/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          title: title.trim() || undefined,
          body: text,
          attachments,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Publication impossible");
      setTitle("");
      setBody("");
      setAttachments([]);
      setComposerOpen(false);
      setPosts((prev) => [data.post, ...prev]);
      setFilter("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  async function contactMember(authorId: string) {
    try {
      const res = await fetch("/api/dm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toUserId: authorId }),
      });
      const data = (await res.json()) as {
        error?: string;
        thread?: { id: string };
        threadId?: string;
      };
      if (!res.ok) throw new Error(data.error || "Erreur");
      const threadId = data.thread?.id ?? data.threadId;
      if (threadId) router.push(`/messages/dm/${threadId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    }
  }

  async function removePost(id: string) {
    setPosts((prev) => prev.filter((p) => p.id !== id));
  }

  async function toggleConnect(authorId: string, currentlyConnected: boolean) {
    try {
      const res = await fetch(
        currentlyConnected
          ? `/api/connections?userId=${encodeURIComponent(authorId)}`
          : "/api/connections",
        currentlyConnected
          ? { method: "DELETE" }
          : {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ userId: authorId }),
            }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erreur");
      setPosts((prev) =>
        prev.map((p) =>
          p.author.id === authorId
            ? {
                ...p,
                author: {
                  ...p.author,
                  connectedByMe: Boolean(data.connected),
                  connectionCount:
                    typeof data.connectionCount === "number"
                      ? data.connectionCount
                      : p.author.connectionCount ?? 0,
                },
              }
            : p
        )
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    }
  }

  async function openComments(post: FeedPost) {
    if (isNativeCommunityPostId(post.id) && (post.source === "post" || !post.source)) {
      router.push(`/community/${post.id}#comments`);
      return;
    }
    setCommentingId(post.id);
    setError(null);
    try {
      const res = await fetch("/api/community/posts/ensure-source", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedId: post.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.post?.id) {
        throw new Error(data.error || "Impossible d'ouvrir les commentaires");
      }
      router.push(`/community/${data.post.id}#comments`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    } finally {
      setCommentingId(null);
    }
  }

  const needle = query.trim().toLowerCase();
  const visiblePosts = needle
    ? posts.filter((post) => {
        const hay = [
          post.title,
          post.body,
          post.fromCity,
          post.toCity,
          post.author.displayName,
          post.author.bio,
          post.author.country,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return needle
          .split(/\s+/)
          .every((token) => token && hay.includes(token));
      })
    : posts;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <section className="border-b border-[var(--border)] pb-6">
        <p className="text-base font-medium text-[var(--foreground)] sm:text-lg">
          {t("community_announce_prompt")}
        </p>
      </section>

      {composerOpen && (
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("community_announce_modal_title")}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl"
          >
            <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold">
              {t("community_announce_modal_title")}
            </h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {t("community_guidelines")}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {ANNOUNCE_MODES.map((item) => (
                <FilterChip
                  key={item.id}
                  active={announceMode === item.id}
                  label={t(item.labelKey)}
                  onClick={() => setAnnounceMode(item.id)}
                />
              ))}
            </div>
            {announceMode === "colis" ? (
              <div className="mt-4 flex flex-wrap gap-2">
                {(
                  [
                    ["carry", "home_colis_carry"],
                    ["send", "home_colis_send"],
                    ["receive", "home_colis_receive"],
                  ] as const
                ).map(([id, key]) => (
                  <FilterChip
                    key={id}
                    active={colisAction === id}
                    label={t(key)}
                    onClick={() => setColisAction(id)}
                  />
                ))}
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap gap-2">
                {(
                  [
                    ["driver", "home_course_driver"],
                    ["passenger", "home_course_passenger"],
                  ] as const
                ).map(([id, key]) => (
                  <FilterChip
                    key={id}
                    active={courseAction === id}
                    label={t(key)}
                    onClick={() => setCourseAction(id)}
                  />
                ))}
              </div>
            )}
            {announceMode === "colis" && colisAction === "carry" ? (
              <div className="mt-4">
                <Suspense fallback={<p className="text-sm text-[var(--muted)]">{t("loading")}</p>}>
                  <NewTripForm lyftKind="colis" />
                </Suspense>
              </div>
            ) : announceMode === "course" && courseAction === "driver" ? (
              <div className="mt-4">
                <Suspense fallback={<p className="text-sm text-[var(--muted)]">{t("loading")}</p>}>
                  <NewTripForm lyftKind="course" />
                </Suspense>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <p className="text-sm text-[var(--muted)]">
                  {announceMode === "course"
                    ? t("new_request_course_subtitle")
                    : colisAction === "receive"
                      ? t("home_colis_receive")
                      : t("home_colis_send")}
                </p>
                <Link
                  href={
                    announceMode === "course"
                      ? "/requests/new?need=PARCEL&intent=course"
                      : colisAction === "receive"
                        ? "/requests/new?need=PARCEL&intent=recevoir"
                        : "/requests/new?need=PARCEL&intent=envoyer"
                  }
                  className="inline-flex"
                >
                  <Button type="button">{t("community_announce")}</Button>
                </Link>
              </div>
            )}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy || uploading}
                onClick={() => setComposerOpen(false)}
              >
                {t("cancel")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {!composerOpen && error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}

      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("community_search_placeholder")}
        className="w-full rounded-xl border border-[var(--border)] bg-white px-4 py-3 text-sm outline-none focus:border-[var(--accent)]"
        aria-label={t("community_search_placeholder")}
      />

      <div className="flex flex-wrap gap-2">
        <FilterChip
          active={filter === ""}
          label={t("all")}
          onClick={() => setFilter("")}
        />
        {COMMUNITY_FEED_FILTERS.map((k) => (
          <FilterChip
            key={k}
            active={filter === k}
            label={t(kindLabelKey[k] ?? "community_kind_community")}
            onClick={() => setFilter(k)}
          />
        ))}
      </div>

      {loading ? (
        <p className="text-sm text-[var(--muted)]">{t("loading")}</p>
      ) : posts.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">{t("community_empty")}</p>
      ) : visiblePosts.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">{t("community_search_empty")}</p>
      ) : (
        <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
          {visiblePosts.map((post) => {
            const profile = post.id.startsWith("member:");
            const lyft = isLyftCard(post);
            const courseCard = Boolean(
              lyft &&
                post.listing &&
                (post.listing.kind === "colis" ||
                  (post.listing.kind === "course" &&
                    post.listing.resource === "trip"))
            );
            const mapUrl =
              (post.attachments ?? []).find(
                (item) =>
                  item.url.includes("/api/maps/preview") ||
                  item.name === "itineraire"
              )?.url ?? null;
            const identifier = post.body
              .split("\n")
              .map((line) => line.trim())
              .find((line) => line.toLowerCase().startsWith("identifiant"))
              ?.replace(/^[^:]+:\s*/, "");
            const slogan = post.author.bio?.trim() ?? "";
            return (
            <li key={post.id} className="overflow-hidden py-4">
              {courseCard && post.listing ? (
                <CourseRideCard
                  href={post.href}
                  listing={post.listing}
                  author={post.author}
                  fromCity={post.fromCity}
                  toCity={post.toCity}
                  title={post.title}
                  mapUrl={mapUrl}
                  isOwner={post.isOwner}
                  ownerMenu={
                    post.isOwner ? (
                      <ListingOwnerMenu
                        listing={post.listing}
                        onRemoved={() => void removePost(post.id)}
                      />
                    ) : null
                  }
                />
              ) : null}
              {!courseCard && post.author.bannerUrl ? (
                <Link href={`/member/${post.author.id}`} className="mb-3 block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={post.author.bannerUrl}
                    alt=""
                    className="h-28 w-full rounded-xl object-cover"
                  />
                </Link>
              ) : null}
              {!courseCard ? (
              <div className="flex items-center gap-3">
                <Link href={`/member/${post.author.id}`} className="shrink-0">
                  <UserAvatar
                    name={post.author.displayName}
                    avatarUrl={post.author.avatarUrl}
                    size="md"
                  />
                </Link>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <Link
                      href={`/member/${post.author.id}`}
                      className="font-semibold hover:underline"
                    >
                      {post.author.displayName}
                    </Link>
                    {showIdentityVerified(post.author.verified) && (
                      <span className="text-xs font-medium text-[var(--foreground)]">
                        {t("verified")}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-[var(--muted)]">
                    {t(kindLabelKey[post.kind] ?? "community_kind_community")}
                    {formatRelativeTime(post.createdAt)
                      ? ` · ${formatRelativeTime(post.createdAt)}`
                      : ""}
                    {` · ${post.author.connectionCount ?? 0} ${t("community_connections")}`}
                  </p>
                  {!profile && post.author.bio && (
                    <p className="mt-0.5 line-clamp-1 text-xs text-[var(--muted)]">
                      {post.author.bio}
                    </p>
                  )}
                </div>
                {post.isOwner && post.listing ? (
                  <ListingOwnerMenu
                    listing={post.listing}
                    onRemoved={() => void removePost(post.id)}
                  />
                ) : null}
              </div>
              ) : null}

              {!courseCard && post.title ? (
                <h2 className={`mt-3 font-[family-name:var(--font-display)] text-lg font-semibold text-[var(--foreground)] ${profile || lyft ? "text-center" : ""}`}>
                  {post.href ? (
                    <SourceLink href={post.href} className="hover:underline">
                      {post.title}
                    </SourceLink>
                  ) : (
                    post.title
                  )}
                </h2>
              ) : null}
              {!courseCard && lyft && post.listing ? (
                <ListingFacts listing={post.listing} />
              ) : null}
              {!courseCard && lyft && (post.attachments?.length ?? 0) > 0 ? (
                <div className="mt-3 overflow-hidden rounded-xl">
                  <CommunityMediaGrid
                    attachments={post.attachments}
                    postId={post.id}
                  />
                </div>
              ) : null}
              {!courseCard && lyft && post.listing ? (
                <ListingAvatars guests={post.listing.guests} />
              ) : null}
              {courseCard ? null : profile ? (
                <div className="mt-2 text-center text-sm leading-relaxed">
                  {identifier ? (
                    <p>
                      {t("community_identifier")} : {identifier}
                    </p>
                  ) : null}
                  {slogan ? (
                    <div className="mt-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                        {t("community_slogan")}
                      </p>
                      <p className="mt-1 whitespace-pre-line">{slogan}</p>
                    </div>
                  ) : null}
                </div>
              ) : (
                <ExpandableText
                  text={post.body}
                  className={`mt-2 ${lyft ? "text-center" : ""}`}
                  align={lyft ? "center" : "left"}
                />
              )}

              {!lyft && (post.attachments?.length ?? 0) > 0 && (
                <div className="mt-3 -mx-1 overflow-hidden sm:mx-0">
                  <CommunityMediaGrid
                    attachments={post.attachments}
                    postId={post.id}
                  />
                </div>
              )}

              <div className="mt-2 flex flex-wrap items-center gap-1 border-t border-[var(--border)] pt-2">
                {profile ? (
                  <>
                    <button
                      type="button"
                      disabled={post.isOwner}
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        void toggleConnect(
                          post.author.id,
                          Boolean(post.author.connectedByMe)
                        );
                      }}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold disabled:opacity-40 ${
                        post.author.connectedByMe
                          ? "bg-[var(--accent-soft)] text-[var(--foreground)]"
                          : "text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
                      }`}
                    >
                      {post.author.connectedByMe
                        ? t("community_connected")
                        : t("community_connect")}
                    </button>
                    <button
                      type="button"
                      disabled={post.isOwner}
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        void contactMember(post.author.id);
                      }}
                      className="rounded-md px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--surface-2)] disabled:opacity-40"
                    >
                      {t("community_contact")}
                    </button>
                  </>
                ) : null}
                {!profile && lyft ? (
                  <>
                    <button
                      type="button"
                      title={t("community_connect_hint")}
                      disabled={post.isOwner}
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        void toggleConnect(
                          post.author.id,
                          Boolean(post.author.connectedByMe)
                        );
                      }}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold disabled:opacity-40 ${
                        post.author.connectedByMe
                          ? "bg-[var(--accent-soft)] text-[var(--foreground)]"
                          : "text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
                      }`}
                    >
                      {post.author.connectedByMe
                        ? t("community_connected")
                        : t("community_connect")}
                    </button>
                    {!courseCard && post.href ? (
                      <SourceLink
                        href={post.href}
                        className="rounded-md bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] hover:underline"
                      >
                        {(() => {
                          const cta = communityListingCta({
                            isOwner: post.isOwner,
                            listingKind: post.listing?.kind,
                            feedKind: post.kind,
                          });
                          if (cta === "carry_parcel") return t("community_cta_carry");
                          if (cta === "book_seat") return t("community_cta_book_seat");
                          if (cta === "manage") return t("community_cta_manage");
                          return LISTING_CTA_LABEL_FR.see;
                        })()}
                      </SourceLink>
                    ) : null}
                    <button
                      type="button"
                      disabled={post.isOwner}
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        void contactMember(post.author.id);
                      }}
                      className="rounded-md px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--surface-2)] disabled:opacity-40"
                    >
                      {t("community_contact")}
                    </button>
                  </>
                ) : null}
                {!profile && !lyft && post.href ? (
                  <SourceLink
                    href={post.href}
                    className="rounded-md bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] hover:underline"
                  >
                    {t("community_see")}
                  </SourceLink>
                ) : null}
                {!profile && !lyft ? (
                <>
                <button
                  type="button"
                  title={t("community_connect_hint")}
                  disabled={post.isOwner}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void toggleConnect(
                      post.author.id,
                      Boolean(post.author.connectedByMe)
                    );
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium disabled:opacity-40 ${
                    post.author.connectedByMe
                      ? "bg-[var(--accent-soft)] text-[var(--foreground)]"
                      : "text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
                  }`}
                >
                  {post.author.connectedByMe
                    ? t("community_connected")
                    : t("community_connect")}
                </button>
                <button
                  type="button"
                  disabled={commentingId === post.id}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void openComments(post);
                  }}
                  className="rounded-md px-3 py-1.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)] disabled:opacity-40"
                >
                  {t("community_comment_action")}
                </button>
                <CommunityShareButton
                  url={absoluteShareUrl(communitySharePath(post.id))}
                  title={post.title}
                  body={post.body}
                />
                </>
                ) : null}
              </div>
              {!profile ? (
              <CommunityPostActions
                post={post}
                onUpdated={(updated) =>
                  setPosts((prev) =>
                    prev.map((p) =>
                      p.id === updated.id
                        ? {
                            ...p,
                            kind: updated.kind as FeedPost["kind"],
                            title: updated.title,
                            body: updated.body,
                            attachments: updated.attachments ?? p.attachments,
                          }
                        : p
                    )
                  )
                }
                onDeleted={(id) => void removePost(id)}
              />
              ) : null}
            </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function SourceLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  if (/^https?:\/\//i.test(href)) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}

function FilterChip({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1 text-xs font-medium ${
        active
          ? "bg-[var(--rfacto-green)] text-white"
          : "bg-[var(--surface-2)] text-[var(--muted)] hover:text-[var(--foreground)]"
      }`}
    >
      {label}
    </button>
  );
}
