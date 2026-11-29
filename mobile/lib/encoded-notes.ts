const OPEN_BLOCK = /\[\[(RFACTO_[A-Z0-9_]+)\]\][\s\S]*?\[\[\1\]\]/gi;
const BARE_MARKER = /\[\[RFACTO_[A-Z0-9_]+\]\]/gi;
const MACHINE_LINE =
  /\b(fromAddress|fromCity|fromCountry|fromLng|fromLat|toAddress|toCity|toCountry|toLng|toLat|distanceKm|durationMin|kind|role|clientPays|partnerEarns|rfactoFee|takeRate|listedUnitPrice|listedSeats|perSeatClient|perSeatPartner|contribution|bookingFee|extras|category|plate|license|photo|amount|currency|units|perUnit)=[^\s]+/gi;
const KV_LINE = /^[A-Za-z][A-Za-z0-9_]*=\S.*$/gm;

export function publicListingNotes(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(OPEN_BLOCK, "")
    .replace(BARE_MARKER, "")
    .replace(/\[\[RFACTO_[^\n\]]*/gi, "")
    .replace(MACHINE_LINE, "")
    .replace(KV_LINE, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
