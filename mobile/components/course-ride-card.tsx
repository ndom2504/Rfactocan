import { useEffect, useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { getToken, mediaUrl } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useOptionalTheme } from "@/lib/theme-context";
import { colors as lightColors } from "@/lib/theme";
import {
  formatDriveDuration,
  listingSeatsLeft,
  type CommunityAuthor,
  type ListingCard,
} from "@/lib/community";
import { communityListingCta } from "@/lib/lyft-cta";
import { showIdentityVerified } from "@/lib/kyc";

function listingHeadline(
  fromCity?: string | null,
  toCity?: string | null,
  fallback?: string | null
) {
  const raw = (fallback ?? "").trim();
  if (raw && !/^Lyft (course|colis)/i.test(raw)) return raw;
  if (fromCity?.trim() && toCity?.trim()) {
    return `${fromCity.trim()} → ${toCity.trim()}`;
  }
  return raw.replace(/^Lyft (course|colis)[^·]*·\s*/i, "").trim();
}

export function CourseRideCard({
  href,
  listing,
  author,
  fromCity,
  toCity,
  title,
  mapUrl,
  isOwner,
}: {
  href: Href | null;
  listing: ListingCard;
  author?: CommunityAuthor | null;
  fromCity?: string | null;
  toCity?: string | null;
  title?: string | null;
  mapUrl?: string | null;
  isOwner?: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const colors = useOptionalTheme()?.colors ?? lightColors;
  const [headers, setHeaders] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!mapUrl?.includes("/api/maps/preview")) return;
    void getToken().then((token) => {
      if (!token) return;
      const bearer = `Bearer ${token}`;
      setHeaders({
        Authorization: bearer,
        "X-Rfacto-Authorization": bearer,
      });
    });
  }, [mapUrl]);

  const colis = listing.kind === "colis";
  const lane = listingHeadline(fromCity, toCity, title);
  const duration = formatDriveDuration(listing.durationMin);
  const left = listingSeatsLeft(listing);
  const seats =
    left == null
      ? ""
      : left === 1
        ? t("course_card_seats_one")
        : t("course_card_seats_left").replace("{n}", String(left));
  const colisBits = [
    listing.parcelCategory === "small"
      ? t("listing_cat_small")
      : listing.parcelCategory === "medium"
        ? t("listing_cat_medium")
        : listing.parcelCategory === "large"
          ? t("listing_cat_large")
          : listing.parcelCategory === "xl"
            ? t("listing_cat_xl")
            : listing.parcelCategory === "heavy"
              ? t("listing_cat_heavy")
              : listing.parcelCategory === "bulk"
                ? t("listing_cat_bulk")
                : listing.parcelCategory === "pallet"
                  ? t("listing_cat_pallet")
                  : listing.parcelCategory === "freight"
                    ? t("listing_cat_freight")
                    : "",
    listing.capacityKg != null
      ? t("listing_capacity").replace("{kg}", String(listing.capacityKg))
      : "",
  ];
  const vehicleBits = colis
    ? colisBits.filter(Boolean)
    : [listing.vehicleLabel, seats].filter(Boolean);
  const cta = communityListingCta({
    isOwner,
    listingKind: listing.kind,
    feedKind: colis ? "PARCEL" : "RIDE",
  });
  const ctaLabel =
    cta === "manage"
      ? t("community_cta_manage")
      : cta === "carry_parcel"
        ? t("community_cta_carry")
        : listing.status === "full"
          ? t("listing_status_full")
          : t("community_cta_book_seat");
  const name = author?.displayName || "Rfacto";
  const openHref = () => {
    if (href) router.push(href);
  };
  const canBook = Boolean(href) && (isOwner || listing.status !== "full");

  return (
    <View style={{ padding: 16, gap: 12 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Text style={{ fontSize: 18, fontWeight: "800", color: colors.foreground }}>
          Rfacto
        </Text>
        <View
          style={{
            backgroundColor: "#e7f6e4",
            borderRadius: 999,
            paddingHorizontal: 12,
            paddingVertical: 4,
          }}
        >
          <Text style={{ color: "#2f7a3a", fontWeight: "700", fontSize: 13 }}>
            {t(colis ? "community_kind_parcel" : "community_kind_ride")}
          </Text>
        </View>
      </View>

      <Text
        style={{
          fontSize: 22,
          fontWeight: "800",
          color: colors.foreground,
          lineHeight: 28,
        }}
      >
        {lane}
      </Text>

      <View
        style={{
          width: "100%",
          aspectRatio: 2,
          borderRadius: 16,
          overflow: "hidden",
          backgroundColor: colors.surface2,
        }}
      >
        {mapUrl ? (
          <Image
            source={{
              uri: mapUrl,
              headers: mapUrl.includes("/api/maps/preview") ? headers : undefined,
            }}
            style={{ width: "100%", height: "100%" }}
            resizeMode="contain"
          />
        ) : (
          <View
            style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
          >
            <Text style={{ color: colors.muted, textAlign: "center" }}>
              {t("map_need_route")}
            </Text>
          </View>
        )}
        {listing.distanceKm != null ? (
          <View
            style={{
              position: "absolute",
              alignSelf: "center",
              top: 10,
              left: 0,
              right: 0,
              alignItems: "center",
            }}
          >
            <View
              style={{
                backgroundColor: "#3b82f6",
                borderRadius: 999,
                paddingHorizontal: 10,
                paddingVertical: 4,
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "700", fontSize: 12 }}>
                {t("course_card_approx_km").replace(
                  "{km}",
                  String(listing.distanceKm)
                )}
              </Text>
            </View>
          </View>
        ) : null}
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 17, fontWeight: "800", color: colors.foreground }}>
            {listing.distanceKm != null
              ? t("course_card_km").replace("{km}", String(listing.distanceKm))
              : "—"}
          </Text>
          <Text style={{ fontSize: 12, color: colors.muted }}>
            {t("course_card_distance")}
          </Text>
        </View>
        <View style={{ width: 1, height: 36, backgroundColor: colors.border }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 17, fontWeight: "800", color: colors.foreground }}>
            {duration ?? "—"}
          </Text>
          <Text style={{ fontSize: 12, color: colors.muted }}>
            {t("course_card_duration")}
          </Text>
        </View>
        <View
          style={{
            backgroundColor: "#e7f6e4",
            borderRadius: 14,
            paddingHorizontal: 10,
            paddingVertical: 8,
          }}
        >
          <Text style={{ fontSize: 16, fontWeight: "800", color: "#1f6b2c" }}>
            {listing.priceLabel ?? "—"}
          </Text>
          <Text style={{ fontSize: 11, fontWeight: "600", color: "#2f7a3a" }}>
            {t(colis ? "course_card_client_price" : "course_card_per_seat")}
          </Text>
        </View>
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingTop: 4,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}
      >
        <Pressable
          onPress={() =>
            author?.id ? router.push(`/member/${author.id}` as Href) : undefined
          }
        >
          {author?.avatarUrl ? (
            <Image
              source={{ uri: mediaUrl(author.avatarUrl) }}
              style={{ width: 52, height: 52, borderRadius: 26 }}
            />
          ) : (
            <View
              style={{
                width: 52,
                height: 52,
                borderRadius: 26,
                backgroundColor: colors.accentSoft,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontWeight: "800", fontSize: 18, color: colors.foreground }}>
                {name.slice(0, 1).toUpperCase()}
              </Text>
            </View>
          )}
          {showIdentityVerified(author?.verified) ? (
            <View
              style={{
                position: "absolute",
                right: -2,
                bottom: -2,
                width: 16,
                height: 16,
                borderRadius: 8,
                backgroundColor: "#22c55e",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ color: "#fff", fontSize: 9, fontWeight: "800" }}>✓</Text>
            </View>
          ) : null}
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: "800", fontSize: 16, color: colors.foreground }}>
            {name}
          </Text>
          {(author?.ratingCount ?? 0) > 0 ? (
            <Text style={{ color: colors.foreground, marginTop: 2 }}>
              ★ {(author?.ratingAvg ?? 0).toFixed(1)} (
              {t("course_card_reviews").replace(
                "{n}",
                String(author?.ratingCount ?? 0)
              )}
              )
            </Text>
          ) : null}
          {vehicleBits.length ? (
            <Text style={{ color: colors.muted, marginTop: 2 }} numberOfLines={1}>
              {vehicleBits.join(" · ")}
            </Text>
          ) : null}
        </View>
        <View style={{ alignItems: "center", maxWidth: 72 }}>
          <Text style={{ fontSize: 18 }}>🛡</Text>
          <Text
            style={{
              fontSize: 11,
              fontWeight: "700",
              color: "#2f7a3a",
              textAlign: "center",
            }}
          >
            {t("course_card_secured")}
          </Text>
        </View>
      </View>

      {canBook ? (
        <Pressable
          onPress={openHref}
          style={{
            backgroundColor: "#14202c",
            borderRadius: 16,
            paddingVertical: 14,
            alignItems: "center",
            flexDirection: "row",
            justifyContent: "center",
            gap: 8,
          }}
        >
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 16 }}>
            {ctaLabel}
          </Text>
          <Text style={{ color: "#fff", fontSize: 18 }}>›</Text>
        </Pressable>
      ) : (
        <Text style={{ textAlign: "center", color: colors.muted, fontWeight: "700" }}>
          {ctaLabel}
        </Text>
      )}
      {!isOwner && href ? (
        <Pressable onPress={openHref}>
          <Text
            style={{
              textAlign: "center",
              color: colors.muted,
              fontWeight: "600",
              fontSize: 13,
            }}
          >
            {t("course_card_details")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
