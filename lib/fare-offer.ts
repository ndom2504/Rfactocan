const MARKER = "[[RFACTO_FARE_OFFER]]";

export type FareOffer = {
  amount: number;
  currency: string;
  units: number;
  perUnit: number;
};

export function encodeFareOffer(offer: FareOffer, caption: string): string {
  const block = [
    MARKER,
    `amount=${offer.amount}`,
    `currency=${offer.currency}`,
    `units=${offer.units}`,
    `perUnit=${offer.perUnit}`,
    MARKER,
  ].join("\n");
  const rest = caption.trim();
  return rest ? `${block}\n${rest}` : block;
}

function normalize(text: string) {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
}

function parseNumber(value: string | undefined) {
  if (!value) return NaN;
  return Number(value.replace(",", ".").replace(/[^\d.+-]/g, ""));
}

function kvMap(block: string) {
  const map: Record<string, string> = {};
  for (const line of block.split("\n")) {
    const m = /^\s*([A-Za-z]+)\s*=\s*(.+?)\s*$/.exec(line);
    if (m) map[m[1]] = m[2].trim();
  }
  return map;
}

function offerFromMap(map: Record<string, string>): FareOffer | null {
  const amount = parseNumber(map.amount);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const units = parseNumber(map.units);
  const perUnit = parseNumber(map.perUnit);
  const u = Number.isFinite(units) && units > 0 ? units : 1;
  return {
    amount,
    currency: (map.currency || "CAD").toUpperCase(),
    units: u,
    perUnit: Number.isFinite(perUnit) && perUnit > 0 ? perUnit : amount / u,
  };
}

export function looksLikeFareOffer(text: string | null | undefined) {
  return /RFACTO_FARE_OFFER/i.test(text ?? "");
}

export function parseFareOffer(text: string | null | undefined): {
  offer: FareOffer | null;
  rest: string;
} {
  const raw = normalize(text ?? "");
  if (!raw) return { offer: null, rest: "" };
  const start = raw.indexOf(MARKER);
  if (start < 0) {
    if (!looksLikeFareOffer(raw)) return { offer: null, rest: raw };
    const map = kvMap(raw);
    const offer = offerFromMap(map);
    const rest = raw
      .replace(/\[\[RFACTO_FARE_OFFER\]\]/gi, "")
      .replace(/^\s*(amount|currency|units|perUnit)\s*=\s*\S+\s*$/gim, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return { offer, rest: rest || raw };
  }
  const afterStart = start + MARKER.length;
  let end = raw.indexOf(MARKER, afterStart);
  if (end < 0) end = raw.length;
  const block = raw.slice(afterStart, end);
  const before = raw.slice(0, start).trim();
  const after = end < raw.length ? raw.slice(end + MARKER.length).trim() : "";
  const rest = [before, after].filter(Boolean).join("\n").trim();
  const offer = offerFromMap(kvMap(block)) ?? offerFromMap(kvMap(raw));
  return { offer, rest };
}

export function formatFareAmount(amount: number, currency: string) {
  const n =
    Math.abs(amount - Math.round(amount)) < 0.001
      ? String(Math.round(amount))
      : amount.toFixed(2);
  return `${n} ${(currency || "CAD").toUpperCase()}`;
}

export function fareOfferPreview(text: string | null | undefined): string | null {
  const { offer, rest } = parseFareOffer(text);
  if (offer) {
    const caption = rest
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l && !/RFACTO_|^(amount|currency|units|perUnit)=/i.test(l));
    return caption || `Proposition de tarif : ${formatFareAmount(offer.amount, offer.currency)}`;
  }
  if (!looksLikeFareOffer(text)) return null;
  return "Proposition de tarif";
}
