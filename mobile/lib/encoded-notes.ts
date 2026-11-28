const OPEN_BLOCK = /\[\[RFACTO_[A-Z0-9_]+\]\][\s\S]*?\[\[RFACTO_[A-Z0-9_]+\]\]/gi;
const BARE_MARKER = /\[\[RFACTO_[A-Z0-9_]+\]\]/gi;
const MACHINE_LINE =
  /\b(fromAddress|fromCity|fromCountry|fromLng|fromLat|toAddress|toCity|toCountry|toLng|toLat|distanceKm|durationMin|kind|role|clientPays|partnerEarns|rfactoFee|takeRate|listedUnitPrice|plate|license|photo|amount|currency|units|perUnit)=[^\s]+/gi;

export function publicListingNotes(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(OPEN_BLOCK, "")
    .replace(BARE_MARKER, "")
    .replace(MACHINE_LINE, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
