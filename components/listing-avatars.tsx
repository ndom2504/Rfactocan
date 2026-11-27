"use client";

import Link from "next/link";
import { UserAvatar } from "@/components/user-avatar";
import { useI18n } from "@/components/locale-provider";
import type { ListingGuest } from "@/lib/listing-card";

export function ListingAvatars({ guests }: { guests: ListingGuest[] }) {
  const { t } = useI18n();
  if (!guests.length) return null;
  const shown = guests.slice(0, 3);
  const extra = guests.length - shown.length;
  const confirmed = guests.filter((g) => !g.pending).length;
  const pending = guests.filter((g) => g.pending).length;
  return (
    <div className="mt-3 flex items-center justify-center gap-3">
      <div className="flex items-center">
        {shown.map((guest, i) => (
          <Link
            key={guest.id}
            href={`/member/${guest.id}`}
            title={guest.displayName}
            className={`relative ${i === 0 ? "" : "-ml-2"}`}
            style={{ zIndex: 10 - i }}
          >
            <span
              className={`block rounded-full ring-2 ring-[var(--surface)] ${
                guest.pending ? "opacity-70" : ""
              }`}
            >
              <UserAvatar
                name={guest.displayName}
                avatarUrl={guest.avatarUrl}
                size="sm"
              />
            </span>
          </Link>
        ))}
        {extra > 0 ? (
          <span className="-ml-2 flex h-8 w-8 items-center justify-center rounded-full bg-[var(--surface-2)] text-xs font-semibold text-[var(--muted)] ring-2 ring-[var(--surface)]">
            +{extra}
          </span>
        ) : null}
      </div>
      <p className="text-xs text-[var(--muted)]">
        {confirmed
          ? t("listing_bookings").replace("{n}", String(confirmed))
          : null}
        {confirmed && pending ? " · " : null}
        {pending
          ? t("listing_pending").replace("{n}", String(pending))
          : null}
      </p>
    </div>
  );
}
