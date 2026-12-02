"use client";

import Link from "next/link";
import { UserAvatar } from "@/components/user-avatar";
import { useI18n } from "@/components/locale-provider";
import {
  formatDriveDuration,
  listingSeatsLeft,
  type ListingCard,
} from "@/lib/listing-card";
import { communityListingCta } from "@/lib/lyft-cta";
import { showIdentityVerified } from "@/lib/kyc-policy";
import type { ReactNode } from "react";

type Author = {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  verified: boolean;
  ratingAvg: number;
  ratingCount: number;
};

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
  ownerMenu,
}: {
  href?: string | null;
  listing: ListingCard;
  author: Author;
  fromCity?: string | null;
  toCity?: string | null;
  title?: string | null;
  mapUrl?: string | null;
  isOwner?: boolean;
  ownerMenu?: ReactNode;
}) {
  const { t } = useI18n();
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
  const canBook = Boolean(href) && (isOwner || listing.status !== "full");

  return (
    <article className="overflow-hidden rounded-[28px] border border-[var(--border)] bg-white p-4 shadow-[0_18px_40px_rgba(20,40,50,0.08)] sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-rfacto.webp" alt="" className="h-8 w-8 rounded-full" />
          <span className="text-lg font-semibold tracking-tight text-[#14201c]">
            Rfacto
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-[#e7f6e4] px-3 py-1 text-sm font-semibold text-[#2f7a3a]">
            {t(colis ? "community_kind_parcel" : "community_kind_ride")}
          </span>
          {ownerMenu}
        </div>
      </div>

      <h2 className="mt-4 font-[family-name:var(--font-display)] text-2xl font-bold leading-tight text-[#14201c]">
        {lane}
      </h2>

      <div className="relative mt-4 overflow-hidden rounded-2xl bg-[var(--surface-2)]">
        {mapUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={mapUrl}
            alt=""
            className="h-36 w-full object-contain sm:h-40"
          />
        ) : (
          <div className="flex h-36 items-center justify-center px-4 text-center text-sm text-[var(--muted)] sm:h-40">
            {t("map_need_route")}
          </div>
        )}
        {listing.distanceKm != null ? (
          <span className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-[#3b82f6] px-3 py-1 text-xs font-semibold text-white shadow">
            {t("course_card_approx_km").replace(
              "{km}",
              String(listing.distanceKm)
            )}
          </span>
        ) : null}
      </div>

      <div className="mt-4 flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold text-[#14201c]">
            {listing.distanceKm != null
              ? t("course_card_km").replace("{km}", String(listing.distanceKm))
              : "—"}
          </p>
          <p className="text-xs text-[var(--muted)]">{t("course_card_distance")}</p>
        </div>
        <div className="h-10 w-px shrink-0 bg-[var(--border)]" />
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold text-[#14201c]">{duration ?? "—"}</p>
          <p className="text-xs text-[var(--muted)]">{t("course_card_duration")}</p>
        </div>
        <div className="shrink-0 rounded-2xl bg-[#e7f6e4] px-3 py-2 text-right">
          <p className="text-lg font-bold text-[#1f6b2c]">
            {listing.priceLabel ?? "—"}
          </p>
          <p className="text-xs font-medium text-[#2f7a3a]">
            {t(colis ? "course_card_client_price" : "course_card_per_seat")}
          </p>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-3 border-t border-[var(--border)] pt-4">
        <Link href={`/member/${author.id}`} className="relative shrink-0">
          <UserAvatar
            name={author.displayName}
            avatarUrl={author.avatarUrl}
            size="lg"
          />
          {showIdentityVerified(author.verified) ? (
            <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#22c55e] text-[10px] font-bold text-white">
              ✓
            </span>
          ) : null}
        </Link>
        <div className="min-w-0 flex-1">
          <Link
            href={`/member/${author.id}`}
            className="font-semibold text-[#14201c] hover:underline"
          >
            {author.displayName}
          </Link>
          {author.ratingCount > 0 ? (
            <p className="text-sm text-[#14201c]">
              ★ {author.ratingAvg.toFixed(1).replace(".", ",")} (
              {t("course_card_reviews").replace("{n}", String(author.ratingCount))})
            </p>
          ) : null}
          {vehicleBits.length ? (
            <p className="truncate text-sm text-[var(--muted)]">
              {vehicleBits.join(" · ")}
            </p>
          ) : null}
        </div>
        <div className="hidden shrink-0 text-center sm:block">
          <p className="text-2xl text-[#22c55e]">🛡</p>
          <p className="max-w-[5.5rem] text-xs font-semibold leading-tight text-[#2f7a3a]">
            {t("course_card_secured")}
          </p>
        </div>
      </div>

      {href ? (
        <div className="mt-4 space-y-2">
          {canBook ? (
            <Link
              href={href}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#14202c] px-4 py-3.5 text-base font-semibold text-white hover:bg-[#1b2c3c]"
            >
              {ctaLabel}
              <span aria-hidden>›</span>
            </Link>
          ) : (
            <p className="rounded-2xl bg-[var(--surface-2)] px-4 py-3 text-center text-sm font-semibold text-[var(--muted)]">
              {ctaLabel}
            </p>
          )}
          {!isOwner ? (
            <Link
              href={href}
              className="block text-center text-sm font-medium text-[var(--muted)] hover:underline"
            >
              {t("course_card_details")}
            </Link>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
