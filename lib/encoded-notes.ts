import { stripLyftText } from "@/lib/lyft";
import { stripQuoteText } from "@/lib/quote";
import { stripRouteText } from "@/lib/route-geo";
import { parseCarrierFromNotes } from "@/lib/vehicle-notes";

const OPEN_BLOCK = /\[\[(RFACTO_[A-Z0-9_]+)\]\][\s\S]*?\[\[\1\]\]/gi;
const BARE_MARKER = /\[\[RFACTO_[A-Z0-9_]+\]\]/gi;
const TRUNCATED_MARKER = /\[\[RFACTO_[A-Z0-9_]*/gi;
const MACHINE_LINE =
  /\b(fromAddress|fromCity|fromCountry|fromLng|fromLat|toAddress|toCity|toCountry|toLng|toLat|distanceKm|durationMin|kind|role|clientPays|partnerEarns|rfactoFee|takeRate|listedUnitPrice|listedSeats|perSeatClient|perSeatPartner|contribution|bookingFee|extras|category|plate|license|photo|amount|currency|units|perUnit)=[^\s]+/gi;
const KV_LINE = /^[A-Za-z][A-Za-z0-9_]*=\S.*$/gm;

/** Strip machine quote/route/lyft blobs from any public listing field. */
export function publicListingText(raw: string | null | undefined): string {
  return stripQuoteText(stripRouteText(stripLyftText(raw)))
    .replace(OPEN_BLOCK, "")
    .replace(BARE_MARKER, "")
    .replace(TRUNCATED_MARKER, "")
    .replace(MACHINE_LINE, "")
    .replace(KV_LINE, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function publicAcceptedGoods(raw: string | null | undefined): string {
  const text = publicListingText(raw);
  if (!text || text.toLowerCase() === "passagers") return "";
  if (/rfacto_|clientpays|partnerearns/i.test(text)) return "";
  return text;
}

/** Human-readable leftover after encoded lyft / route / quote / vehicle blocks. */
export function publicListingNotes(raw: string | null | undefined): {
  notes: string;
  vehiclePhotoUrl: string | null;
} {
  const parsed = parseCarrierFromNotes(raw);
  const notes = publicListingText(parsed.userNotes);
  const vehiclePhotoUrl = parsed.vehicle?.photoUrl?.trim() || null;
  return { notes, vehiclePhotoUrl };
}

export function lyftCardBody(opts: {
  fromLabel: string;
  toLabel: string;
  unitsLine: string;
  fareLine: string | null;
  notes: string;
}): string {
  return [
    "Départ",
    opts.fromLabel,
    "Arrivée",
    opts.toLabel,
    opts.unitsLine,
    opts.fareLine,
    opts.notes,
  ]
    .map((line) => (line ?? "").trim())
    .filter(Boolean)
    .join("\n");
}
