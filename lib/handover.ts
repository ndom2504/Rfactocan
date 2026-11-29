import { randomBytes } from "crypto";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateHandoverCode(length = 6) {
  const bytes = randomBytes(length);
  let code = "";
  for (let i = 0; i < length; i++) {
    code += CODE_ALPHABET[bytes[i]! % CODE_ALPHABET.length];
  }
  return code;
}

export function normalizeHandoverCode(raw: string) {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function handoverCodesMatch(stored: string, entered: string) {
  const a = normalizeHandoverCode(stored);
  const b = normalizeHandoverCode(entered);
  return a.length >= 4 && a === b;
}

export function generateHandoverToken() {
  return randomBytes(24).toString("base64url");
}

export function handoverExpiry(hours = 48) {
  return new Date(Date.now() + hours * 60 * 60 * 1000);
}

export function appBaseUrl() {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    process.env.APP_URL?.replace(/\/$/, "") ||
    "http://localhost:3000"
  );
}

export function handoverConfirmUrl(token: string) {
  return `${appBaseUrl()}/handover/${token}`;
}

/** Pickup OTP after payment; delivery OTP once the run has started. */
export function otpPhase(
  status: string
): "pickup" | "delivery" | null {
  if (status === "ACCEPTED") return "pickup";
  if (status === "IN_TRANSIT") return "delivery";
  return null;
}
