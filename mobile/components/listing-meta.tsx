import { Image, Pressable, Text, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { useI18n } from "@/lib/i18n";
import { mediaUrl } from "@/lib/api";
import type { ListingCard, ListingGuest } from "@/lib/community";
import { useOptionalTheme } from "@/lib/theme-context";
import { colors as lightColors } from "@/lib/theme";

export function ListingFacts({ listing }: { listing: ListingCard }) {
  const { t } = useI18n();
  const colors = useOptionalTheme()?.colors ?? lightColors;
  const statusKey =
    listing.status === "full"
      ? "listing_status_full"
      : listing.status === "available"
        ? "listing_status_available"
        : listing.status === "requested"
          ? "listing_status_requested"
          : "listing_status_published";
  const bits = [t(statusKey)];
  if (listing.distanceKm != null && listing.durationMin != null) {
    bits.push(
      t("listing_distance")
        .replace("{km}", String(listing.distanceKm))
        .replace("{min}", String(listing.durationMin))
    );
  }
  if (listing.kind === "course" && listing.seatsOffered != null) {
    bits.push(
      t("listing_seats")
        .replace("{confirmed}", String(listing.seatsConfirmed ?? 0))
        .replace("{offered}", String(listing.seatsOffered))
    );
  }
  if (listing.kind === "colis") {
    if (listing.parcelCategory === "small") bits.push(t("listing_cat_small"));
    if (listing.parcelCategory === "medium") bits.push(t("listing_cat_medium"));
    if (listing.parcelCategory === "large") bits.push(t("listing_cat_large"));
    if (listing.parcelCategory === "xl") bits.push(t("listing_cat_xl"));
    if (listing.parcelCategory === "heavy") bits.push(t("listing_cat_heavy"));
    if (listing.parcelCategory === "bulk") bits.push(t("listing_cat_bulk"));
    if (listing.parcelCategory === "pallet") bits.push(t("listing_cat_pallet"));
    if (listing.parcelCategory === "freight") bits.push(t("listing_cat_freight"));
    if (listing.capacityKg != null) {
      bits.push(t("listing_capacity").replace("{kg}", String(listing.capacityKg)));
    }
  }
  if (listing.priceLabel) bits.push(listing.priceLabel);
  return (
    <Text
      style={{
        color: colors.muted,
        fontSize: 12,
        textAlign: "center",
        paddingHorizontal: 14,
        marginTop: 4,
      }}
    >
      {bits.join(" · ")}
    </Text>
  );
}

function GuestBubble({
  guest,
  offset,
}: {
  guest: ListingGuest;
  offset: number;
}) {
  const colors = useOptionalTheme()?.colors ?? lightColors;
  const router = useRouter();
  const src = guest.avatarUrl ? mediaUrl(guest.avatarUrl) : "";
  return (
    <Pressable
      onPress={() => router.push(`/member/${guest.id}` as Href)}
      style={{
        marginLeft: offset === 0 ? 0 : -8,
        zIndex: 10 - offset,
        opacity: guest.pending ? 0.7 : 1,
      }}
    >
      {src ? (
        <Image
          source={{ uri: src }}
          style={{
            width: 28,
            height: 28,
            borderRadius: 14,
            borderWidth: 2,
            borderColor: colors.surface,
            backgroundColor: colors.accentSoft,
          }}
        />
      ) : (
        <View
          style={{
            width: 28,
            height: 28,
            borderRadius: 14,
            borderWidth: 2,
            borderColor: colors.surface,
            backgroundColor: colors.accentSoft,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: "700", color: colors.foreground }}>
            {guest.displayName.slice(0, 1).toUpperCase()}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export function ListingAvatars({ guests }: { guests: ListingGuest[] }) {
  const { t } = useI18n();
  const colors = useOptionalTheme()?.colors ?? lightColors;
  if (!guests.length) return null;
  const shown = guests.slice(0, 3);
  const extra = guests.length - shown.length;
  const confirmed = guests.filter((g) => !g.pending).length;
  const pending = guests.filter((g) => g.pending).length;
  const label = [
    confirmed ? t("listing_bookings").replace("{n}", String(confirmed)) : "",
    pending ? t("listing_pending").replace("{n}", String(pending)) : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        paddingHorizontal: 14,
        paddingTop: 8,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {shown.map((guest, i) => (
          <GuestBubble key={guest.id} guest={guest} offset={i} />
        ))}
        {extra > 0 ? (
          <View
            style={{
              marginLeft: -8,
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: colors.surface2,
              alignItems: "center",
              justifyContent: "center",
              borderWidth: 2,
              borderColor: colors.surface,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "700", color: colors.muted }}>
              +{extra}
            </Text>
          </View>
        ) : null}
      </View>
      {label ? (
        <Text style={{ color: colors.muted, fontSize: 12 }}>{label}</Text>
      ) : null}
    </View>
  );
}
