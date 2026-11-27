import { convertAmount, type MoneyCurrency } from "@/lib/currency";

export type QuoteKind = "colis" | "course";
export type QuoteCarrier = "particulier" | "commercial";
export type QuoteUrgency = "LOW" | "NORMAL" | "HIGH" | "URGENT";

export type QuoteInput = {
  kind: QuoteKind;
  carrierType: QuoteCarrier;
  transportType: string;
  fromCountry: string;
  toCountry: string;
  currency: MoneyCurrency;
  distanceKm: number;
  durationMin: number;
  units: number;
  urgency?: QuoteUrgency;
};

export type QuoteBreakdown = {
  currency: MoneyCurrency;
  clientPays: number;
  partnerEarns: number;
  rfactoFee: number;
  takeRate: number;
  listedUnitPrice: number;
  units: number;
  minApplied: boolean;
};

const MARKER = "[[RFACTO_QUOTE]]";

/** CAD base: city Uber-ish, then a highway taper so Québec–Sherbrooke stays ~80–100 $, not 300 $. */
const COURSE_CAD = { base: 5.25, perMin: 0.14, min: 8.5, extraSeat: 4.25 };
const COLIS_CAD = { pickup: 3.75, min: 7 };

const VEHICLE: Record<string, number> = {
  CAR: 1,
  VAN: 1.18,
  TRUCK: 1.32,
  BUS: 1.28,
  MOTORCYCLE: 0.72,
  BICYCLE: 0.48,
  TRICYCLE: 0.62,
};

const COUNTRY_INDEX: Record<string, number> = {
  CA: 1,
  US: 1.06,
  MX: 0.55,
  FR: 0.94,
  BE: 0.92,
  CH: 1.12,
  DE: 0.95,
  ES: 0.82,
  IT: 0.88,
  NL: 0.98,
  GB: 1.04,
  HT: 0.42,
  SN: 0.28,
  CI: 0.3,
  BJ: 0.26,
  BF: 0.24,
  ML: 0.24,
  NE: 0.24,
  TG: 0.26,
  CM: 0.3,
  GA: 0.38,
  CG: 0.3,
  CD: 0.34,
  MA: 0.4,
  TN: 0.42,
  DZ: 0.38,
  GN: 0.28,
  NG: 0.36,
  GH: 0.34,
  KE: 0.32,
  ZA: 0.48,
  CN: 0.55,
  IN: 0.28,
  AE: 0.85,
};

const URGENCY: Record<QuoteUrgency, number> = {
  LOW: 0.9,
  NORMAL: 1,
  HIGH: 1.16,
  URGENT: 1.35,
};

export function takeRateFor(kind: QuoteKind, carrierType: QuoteCarrier) {
  if (carrierType === "commercial") return 0.12;
  return kind === "course" ? 0.2 : 0.15;
}

function countryIndex(code: string) {
  return COUNTRY_INDEX[code.trim().toUpperCase()] ?? 0.7;
}

function vehicleFactor(type: string, kind: QuoteKind) {
  const key = type.trim().toUpperCase();
  const raw = VEHICLE[key] ?? 1;
  if (kind === "course" && (key === "TRUCK" || key === "BICYCLE" || key === "TRICYCLE")) {
    return VEHICLE.CAR;
  }
  return raw;
}

function weightFactor(kg: number) {
  const w = Math.max(0.5, kg);
  return 1 + Math.max(0, w - 2) * 0.07;
}

/** First 15 km city-priced, 15–60 suburban, then highway. */
function bandedKm(km: number, city: number, mid: number, highway: number) {
  const x = Math.max(0, km);
  return (
    Math.min(x, 15) * city +
    Math.min(Math.max(x - 15, 0), 45) * mid +
    Math.max(x - 60, 0) * highway
  );
}

function roundFare(amount: number, currency: MoneyCurrency) {
  if (currency === "XOF" || currency === "XAF") {
    return Math.max(25, Math.round(amount / 25) * 25);
  }
  return Math.max(0.5, Math.round(amount * 20) / 20);
}

function toLocal(cad: number, currency: MoneyCurrency) {
  return convertAmount(cad, "CAD", currency);
}

export function computeQuote(input: QuoteInput): QuoteBreakdown | null {
  if (
    !Number.isFinite(input.distanceKm) ||
    input.distanceKm <= 0 ||
    !Number.isFinite(input.durationMin) ||
    input.durationMin <= 0
  ) {
    return null;
  }
  const units = Math.max(1, input.units || 1);
  const zone =
    (countryIndex(input.fromCountry) + countryIndex(input.toCountry)) / 2;
  const cross =
    input.fromCountry.trim().toUpperCase() !==
    input.toCountry.trim().toUpperCase()
      ? 1.12
      : 1;
  const vehicle = vehicleFactor(input.transportType, input.kind);
  const commercial = input.carrierType === "commercial" ? 1.22 : 1;
  const urgency = URGENCY[input.urgency ?? "NORMAL"] ?? 1;
  const take = takeRateFor(input.kind, input.carrierType);

  let cad = 0;
  if (input.kind === "course") {
    cad =
      COURSE_CAD.base +
      bandedKm(input.distanceKm, 0.95, 0.46, 0.26) +
      COURSE_CAD.perMin * input.durationMin +
      Math.max(0, units - 1) * COURSE_CAD.extraSeat;
  } else {
    cad =
      COLIS_CAD.pickup +
      bandedKm(input.distanceKm, 0.55, 0.28, 0.12) * weightFactor(units);
  }
  cad *= zone * cross * vehicle * commercial * urgency;

  const minCad =
    (input.kind === "course" ? COURSE_CAD.min : COLIS_CAD.min) * zone;
  const minApplied = cad < minCad;
  if (minApplied) cad = minCad;

  const clientPays = roundFare(toLocal(cad, input.currency), input.currency);
  const rfactoFee = roundFare(clientPays * take, input.currency);
  const partnerEarns = roundFare(
    Math.max(0, clientPays - rfactoFee),
    input.currency
  );
  const listedUnitPrice = roundFare(
    input.kind === "course" ? clientPays / units : clientPays / units,
    input.currency
  );

  return {
    currency: input.currency,
    clientPays,
    partnerEarns,
    rfactoFee,
    takeRate: take,
    listedUnitPrice,
    units,
    minApplied,
  };
}

export function encodeNotesWithQuote(
  text: string | undefined,
  quote: QuoteBreakdown | null
): string | undefined {
  const rest = stripQuoteText(text);
  if (!quote) return rest || undefined;
  const block = [
    MARKER,
    `clientPays=${quote.clientPays}`,
    `partnerEarns=${quote.partnerEarns}`,
    `rfactoFee=${quote.rfactoFee}`,
    `takeRate=${quote.takeRate}`,
    `listedUnitPrice=${quote.listedUnitPrice}`,
    `currency=${quote.currency}`,
    MARKER,
  ].join("\n");
  return rest ? `${block}\n${rest}` : block;
}

export function stripQuoteText(text: string | null | undefined): string {
  const raw = (text ?? "").trim();
  if (!raw) return "";
  const start = raw.indexOf(MARKER);
  if (start < 0) return raw;
  const afterStart = start + MARKER.length;
  const end = raw.indexOf(MARKER, afterStart);
  if (end < 0) return raw;
  const before = raw.slice(0, start).trim();
  const after = raw.slice(end + MARKER.length).trim();
  return [before, after].filter(Boolean).join("\n").trim();
}

export function parseQuoteFromText(
  text: string | null | undefined
): QuoteBreakdown | null {
  const raw = (text ?? "").trim();
  const start = raw.indexOf(MARKER);
  if (start < 0) return null;
  const afterStart = start + MARKER.length;
  const end = raw.indexOf(MARKER, afterStart);
  if (end < 0) return null;
  const map: Record<string, string> = {};
  for (const line of raw.slice(afterStart, end).split("\n")) {
    const i = line.indexOf("=");
    if (i > 0) map[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  const clientPays = Number(map.clientPays);
  const partnerEarns = Number(map.partnerEarns);
  const rfactoFee = Number(map.rfactoFee);
  if (
    !Number.isFinite(clientPays) ||
    !Number.isFinite(partnerEarns) ||
    !Number.isFinite(rfactoFee)
  ) {
    return null;
  }
  return {
    currency: (map.currency as MoneyCurrency) || "CAD",
    clientPays,
    partnerEarns,
    rfactoFee,
    takeRate: Number(map.takeRate) || 0,
    listedUnitPrice: Number(map.listedUnitPrice) || clientPays,
    units: 1,
    minApplied: false,
  };
}
