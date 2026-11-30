import { getConfiguredCurrency } from "@/lib/countries/registry";

export type MoneyCurrency = "CAD" | "USD" | "EUR" | "XOF" | "XAF";

/** Stripe zero-decimal currencies: amount is in whole francs, not cents. */
const ZERO_DECIMAL = new Set<MoneyCurrency>(["XOF", "XAF"]);

export const CURRENCY_OPTIONS: { code: MoneyCurrency; label: string }[] = [
  { code: "CAD", label: "CAD — Dollar canadien ($ CA)" },
  { code: "USD", label: "USD — Dollar américain ($ US)" },
  { code: "EUR", label: "EUR — Euro (€)" },
  { code: "XOF", label: "FCFA Ouest (XOF)" },
  { code: "XAF", label: "FCFA Centre (XAF)" },
];

const COUNTRY_CURRENCY: Record<string, MoneyCurrency> = {
  CA: "CAD",
  US: "USD",
  MX: "USD",
  FR: "EUR",
  BE: "EUR",
  DE: "EUR",
  ES: "EUR",
  IT: "EUR",
  NL: "EUR",
  PT: "EUR",
  IE: "EUR",
  LU: "EUR",
  AT: "EUR",
  FI: "EUR",
  GR: "EUR",
  GB: "EUR",
  CH: "EUR",
  // UEMOA — FCFA Ouest
  SN: "XOF",
  CI: "XOF",
  BJ: "XOF",
  BF: "XOF",
  ML: "XOF",
  NE: "XOF",
  TG: "XOF",
  GW: "XOF",
  // CEMAC — FCFA Centre
  CM: "XAF",
  GA: "XAF",
  CG: "XAF",
  TD: "XAF",
  CF: "XAF",
  GQ: "XAF",
  CD: "USD",
  MA: "EUR",
  TN: "EUR",
  DZ: "EUR",
  AE: "USD",
  NG: "USD",
  GH: "USD",
  GN: "USD",
  CN: "USD",
  KE: "USD",
  ZA: "USD",
  IN: "USD",
  AU: "USD",
};

/** Approx. units of currency per 1 CAD (display / checkout FX). */
const RATE_VS_CAD: Record<MoneyCurrency, number> = {
  CAD: 1,
  USD: 0.74,
  EUR: 0.68,
  XOF: 450,
  XAF: 450,
};

export function isZeroDecimalCurrency(code: MoneyCurrency | string) {
  return ZERO_DECIMAL.has(code.toUpperCase() as MoneyCurrency);
}

/** Map ISO country → default account/trip currency. */
export function currencyForCountry(country?: string | null): MoneyCurrency {
  if (!country) return "CAD";
  const code = country.trim().toUpperCase();
  const fromConfig = getConfiguredCurrency(code);
  if (fromConfig) return fromConfig;
  if (code.length === 2 && COUNTRY_CURRENCY[code]) {
    return COUNTRY_CURRENCY[code];
  }
  // Accept full names used on some profiles (e.g. "Canada", "France")
  const byName: Record<string, MoneyCurrency> = {
    CANADA: "CAD",
    FRANCE: "EUR",
    "ÉTATS-UNIS": "USD",
    "ETATS-UNIS": "USD",
    "UNITED STATES": "USD",
    USA: "USD",
    SÉNÉGAL: "XOF",
    SENEGAL: "XOF",
    "CÔTE D'IVOIRE": "XOF",
    "COTE D'IVOIRE": "XOF",
    CAMEROUN: "XAF",
    CAMEROON: "XAF",
    GABON: "XAF",
  };
  return byName[code] ?? "CAD";
}

/** Account currency follows the member's country; saved preference is a fallback. */
export function currencyForUser(
  preferredCurrency?: string | null,
  country?: string | null
): MoneyCurrency {
  if (country?.trim()) return currencyForCountry(country);
  return normalizeCurrency(preferredCurrency) ?? "CAD";
}

/** Prefer destination corridor currency, else origin, else CAD. */
export function resolveCheckoutCurrency(
  fromCountry: string,
  toCountry: string,
  corridorCurrency?: string | null
): MoneyCurrency {
  const fromCorridor = normalizeCurrency(corridorCurrency);
  if (fromCorridor) return fromCorridor;
  const to = currencyForCountry(toCountry);
  if (toCountry?.trim()) return to;
  return currencyForCountry(fromCountry);
}

/**
 * Convert a trip price (weight × price/kg in trip currency) into the
 * payer's preferred account currency for Stripe presentment.
 */
export function convertTripPriceToPayerCurrency(input: {
  weightKg: number;
  pricePerKg: number;
  tripCurrency?: string | null;
  preferredCurrency?: string | null;
  fromCountry?: string;
  toCountry?: string;
  corridorCurrency?: string | null;
}): {
  amountCents: number;
  currency: MoneyCurrency;
  sourceCurrency: MoneyCurrency;
  sourceMajor: number;
  payerMajor: number;
} {
  const sourceCurrency =
    normalizeCurrency(input.tripCurrency) ||
    resolveCheckoutCurrency(
      input.fromCountry ?? "CA",
      input.toCountry ?? "CA",
      input.corridorCurrency
    );
  const currency = normalizeCurrency(input.preferredCurrency) ?? "CAD";
  const sourceMajor = Math.max(0, input.weightKg * input.pricePerKg);
  const payerMajor = convertAmount(sourceMajor, sourceCurrency, currency);
  const amountCents = toStripeAmountUnits(payerMajor, currency);
  return {
    amountCents,
    currency,
    sourceCurrency,
    sourceMajor,
    payerMajor,
  };
}

/**
 * Presentment currency for Stripe Checkout: always the payer's preferred
 * account currency. Never fall back to trip/corridor.
 */
export function resolvePayerCurrency(input: {
  preferredCurrency?: string | null;
  /** @deprecated Ignored — kept for call-site compatibility */
  tripCurrency?: string | null;
  fromCountry?: string;
  toCountry?: string;
  corridorCurrency?: string | null;
}): MoneyCurrency {
  return normalizeCurrency(input.preferredCurrency) ?? "CAD";
}

export function normalizeCurrency(code?: string | null): MoneyCurrency | null {
  if (!code) return null;
  const c = code.trim().toUpperCase();
  if (c === "FCFA" || c === "CFA") return "XOF";
  if (c === "CAD" || c === "USD" || c === "EUR" || c === "XOF" || c === "XAF") {
    return c;
  }
  return null;
}

export function rateVsCad(code: MoneyCurrency) {
  return RATE_VS_CAD[code] ?? 1;
}

/** Convert a major-unit amount between supported currencies. */
export function convertAmount(
  amount: number,
  from: MoneyCurrency,
  to: MoneyCurrency
) {
  if (from === to) return amount;
  const inCad = amount / rateVsCad(from);
  return inCad * rateVsCad(to);
}

export function toStripeCurrency(code: MoneyCurrency) {
  return code.toLowerCase();
}

/** Stripe unit_amount: cents for CAD/USD/EUR, whole francs for XOF/XAF. */
export function toStripeAmountUnits(
  majorAmount: number,
  currency: MoneyCurrency
) {
  if (!(Number.isFinite(majorAmount) && majorAmount > 0)) return 0;
  if (isZeroDecimalCurrency(currency)) {
    return Math.max(1, Math.round(majorAmount));
  }
  // Stripe CAD/USD/EUR minimum is $0.50, not $1.00 — 0.50 CAD must stay 50 cents.
  return Math.max(50, Math.round(majorAmount * 100));
}

export function formatMoney(
  amount: number,
  currency: MoneyCurrency = "CAD",
  locale = "fr-CA"
) {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: isZeroDecimalCurrency(currency) ? 0 : 2,
  }).format(amount);
}

/** Format a Stripe/DB amount field (cents or whole FCFA). */
export function formatMoneyFromCents(
  units: number,
  currency: MoneyCurrency | string = "CAD",
  locale = "fr-CA"
) {
  const code = (normalizeCurrency(currency) ?? "CAD") as MoneyCurrency;
  const major = isZeroDecimalCurrency(code) ? units : units / 100;
  return formatMoney(major, code, locale);
}
