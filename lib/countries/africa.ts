/** ISO 3166-1 alpha-2 codes for African countries (KYC suspended for contact). */
export const AFRICA_COUNTRY_CODES = new Set([
  "DZ",
  "AO",
  "BJ",
  "BW",
  "BF",
  "BI",
  "CV",
  "CM",
  "CF",
  "TD",
  "KM",
  "CG",
  "CD",
  "CI",
  "DJ",
  "EG",
  "GQ",
  "ER",
  "SZ",
  "ET",
  "GA",
  "GM",
  "GH",
  "GN",
  "GW",
  "KE",
  "LS",
  "LR",
  "LY",
  "MG",
  "MW",
  "ML",
  "MR",
  "MU",
  "MA",
  "MZ",
  "NA",
  "NE",
  "NG",
  "RW",
  "ST",
  "SN",
  "SC",
  "SL",
  "SO",
  "ZA",
  "SS",
  "SD",
  "TZ",
  "TG",
  "TN",
  "UG",
  "EH",
  "ZM",
  "ZW",
]);

export function isAfricanCountry(country?: string | null): boolean {
  const code = (country ?? "").trim().toUpperCase();
  if (!code) return false;
  if (AFRICA_COUNTRY_CODES.has(code)) return true;
  return code.includes("GABON") || code.includes("AFRIQUE");
}

/** Mobile Money withdrawal is Africa-only; CA / Americas / Europe use a bank account. */
export function allowsMobilePayout(country?: string | null): boolean {
  return isAfricanCountry(country);
}
