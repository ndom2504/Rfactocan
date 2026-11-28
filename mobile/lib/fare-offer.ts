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

export function parseFareOffer(text: string | null | undefined): {
  offer: FareOffer | null;
  rest: string;
} {
  const raw = (text ?? "").trim();
  if (!raw) return { offer: null, rest: "" };
  const start = raw.indexOf(MARKER);
  if (start < 0) return { offer: null, rest: raw };
  const afterStart = start + MARKER.length;
  const end = raw.indexOf(MARKER, afterStart);
  if (end < 0) return { offer: null, rest: raw };
  const block = raw.slice(afterStart, end);
  const before = raw.slice(0, start).trim();
  const after = raw.slice(end + MARKER.length).trim();
  const rest = [before, after].filter(Boolean).join("\n").trim();
  const map: Record<string, string> = {};
  for (const line of block.split("\n")) {
    const i = line.indexOf("=");
    if (i > 0) map[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  const amount = Number(map.amount);
  const perUnit = Number(map.perUnit);
  const units = Number(map.units) || 1;
  if (!Number.isFinite(amount) || amount <= 0) {
    return { offer: null, rest: rest || raw };
  }
  return {
    offer: {
      amount,
      currency: (map.currency || "CAD").toUpperCase(),
      units,
      perUnit: Number.isFinite(perUnit) && perUnit > 0 ? perUnit : amount / units,
    },
    rest,
  };
}
