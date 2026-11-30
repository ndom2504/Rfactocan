const OPEN_BLOCK = /\[\[(RFACTO_[A-Z0-9_]+)\]\][\s\S]*?\[\[\1\]\]/gi;
const BARE_MARKER = /\[\[RFACTO_[A-Z0-9_]+\]\]/gi;
const TRUNCATED_MARKER = /\[\[RFACTO_[A-Z0-9_]*/gi;
const MACHINE_LINE =
  /\b(fromAddress|fromCity|fromCountry|fromLng|fromLat|toAddress|toCity|toCountry|toLng|toLat|distanceKm|durationMin|kind|role|clientPays|partnerEarns|rfactoFee|takeRate|listedUnitPrice|listedSeats|perSeatClient|perSeatPartner|contribution|bookingFee|extras|category|plate|license|photo|amount|currency|units|perUnit)=[^\s]+/gi;
const KV_LINE = /^[A-Za-z][A-Za-z0-9_]*=\S.*$/gm;

export function publicListingNotes(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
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
  const text = publicListingNotes(raw);
  if (!text || text.toLowerCase() === "passagers") return "";
  if (/rfacto_|clientpays|partnerearns/i.test(text)) return "";
  return text;
}
