"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/components/locale-provider";
import type { ListingCard } from "@/lib/listing-card";

export function ListingOwnerMenu({
  listing,
  onRemoved,
}: {
  listing: ListingCard;
  onRemoved: () => void;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const path =
    listing.resource === "parcel"
      ? `/api/requests/${listing.resourceId}`
      : `/api/trips/${listing.resourceId}`;
  const editHref =
    listing.resource === "parcel"
      ? `/requests/${listing.resourceId}`
      : `/trips/${listing.resourceId}`;

  async function cancelListing() {
    if (!confirm(t("listing_cancel_confirm"))) return;
    setBusy(true);
    try {
      const res = await fetch(path, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: listing.resource === "parcel" ? "CANCELLED" : "CANCELLED",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t("retry"));
      onRemoved();
    } catch (e) {
      alert(e instanceof Error ? e.message : t("retry"));
    } finally {
      setBusy(false);
      setOpen(false);
    }
  }

  async function deleteListing() {
    if (!confirm(t("listing_delete_confirm"))) return;
    setBusy(true);
    try {
      const res = await fetch(path, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t("retry"));
      onRemoved();
    } catch (e) {
      alert(e instanceof Error ? e.message : t("retry"));
    } finally {
      setBusy(false);
      setOpen(false);
    }
  }

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        className="rounded-md px-2 py-1 text-lg leading-none text-[var(--muted)] hover:bg-[var(--surface-2)]"
        aria-label={t("my_projects_options")}
        onClick={() => setOpen((v) => !v)}
        disabled={busy}
      >
        ⋮
      </button>
      {open ? (
        <div className="absolute right-0 z-20 mt-1 min-w-48 rounded-lg border border-[var(--border)] bg-[var(--surface)] py-1 shadow-lg">
          <button
            type="button"
            className="block w-full px-3 py-2 text-left text-sm hover:bg-[var(--surface-2)]"
            onClick={() => router.push(editHref)}
          >
            {t("listing_edit")}
          </button>
          <button
            type="button"
            className="block w-full px-3 py-2 text-left text-sm hover:bg-[var(--surface-2)]"
            onClick={() => router.push("/bookings")}
          >
            {t("listing_see_bookings")}
          </button>
          <button
            type="button"
            className="block w-full px-3 py-2 text-left text-sm hover:bg-[var(--surface-2)]"
            onClick={() => void cancelListing()}
          >
            {t("listing_cancel")}
          </button>
          <button
            type="button"
            className="block w-full px-3 py-2 text-left text-sm text-red-700 hover:bg-[var(--surface-2)]"
            onClick={() => void deleteListing()}
          >
            {t("listing_delete")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
