/** Encode colis vs course in Trip.notes / ParcelRequest.description (no Prisma migration). */

export type LyftKind = "colis" | "course";
export type LyftRole = "carry" | "send" | "receive" | "driver" | "passenger";

export type LyftMeta = {
  kind: LyftKind;
  role: LyftRole;
};

const MARKER = "[[RFACTO_LYFT]]";

const ROLE_FR: Record<LyftRole, string> = {
  carry: "Transporter",
  send: "Envoyer",
  receive: "Recevoir",
  driver: "Chauffeur",
  passenger: "Passager",
};

export function encodeLyftText(
  text: string | undefined,
  meta: LyftMeta
): string {
  const rest = stripLyftText(text);
  const block = [MARKER, `kind=${meta.kind}`, `role=${meta.role}`, MARKER].join(
    "\n"
  );
  return rest ? `${block}\n${rest}` : block;
}

export function stripLyftText(text: string | null | undefined): string {
  return parseLyft(text).rest;
}

export function parseLyft(text: string | null | undefined): {
  meta: LyftMeta | null;
  rest: string;
} {
  const raw = (text ?? "").trim();
  if (!raw) return { meta: null, rest: "" };
  const start = raw.indexOf(MARKER);
  if (start < 0) return { meta: null, rest: raw };
  const afterStart = start + MARKER.length;
  const end = raw.indexOf(MARKER, afterStart);
  if (end < 0) return { meta: null, rest: raw };
  const block = raw.slice(afterStart, end);
  const before = raw.slice(0, start).trim();
  const after = raw.slice(end + MARKER.length).trim();
  const rest = [before, after].filter(Boolean).join("\n").trim();
  const map: Record<string, string> = {};
  for (const line of block.split("\n")) {
    const i = line.indexOf("=");
    if (i > 0) map[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  const kind: LyftKind = map.kind === "course" ? "course" : "colis";
  const role = normalizeRole(map.role, kind);
  return { meta: { kind, role }, rest };
}

function normalizeRole(value: string | undefined, kind: LyftKind): LyftRole {
  if (
    value === "carry" ||
    value === "send" ||
    value === "receive" ||
    value === "driver" ||
    value === "passenger"
  ) {
    return value;
  }
  return kind === "course" ? "driver" : "carry";
}

export function lyftFromTripNotes(
  notes: string | null | undefined
): LyftMeta {
  return parseLyft(notes).meta ?? { kind: "colis", role: "carry" };
}

export function lyftFromRequest(
  orderSide: string | null | undefined,
  description: string | null | undefined
): LyftMeta {
  if (orderSide === "ride") {
    return parseLyft(description).meta ?? { kind: "course", role: "passenger" };
  }
  const parsed = parseLyft(description).meta;
  if (parsed) return parsed;
  if (orderSide === "receive") return { kind: "colis", role: "receive" };
  return { kind: "colis", role: "send" };
}

export function lyftFeedKind(meta: LyftMeta): "PARCEL" | "RIDE" {
  return meta.kind === "course" ? "RIDE" : "PARCEL";
}

export function listingCorridor(fromCity: string, toCity: string): string {
  const from = fromCity.trim();
  const to = toCity.trim();
  if (!from || !to) return "";
  return `${from} – ${to}`;
}

const PITCH_LINE =
  /^(Je cherche un covoiturage pour |Je propose un covoiturage pour |Je cherche un transporteur pour un colis |Je cherche un transporteur pour recevoir un colis |Je transporte des colis sur |I'm looking for a carpool for |I'm offering a carpool for |I'm looking for a carrier for a parcel |I'm looking for a carrier to receive a parcel |I carry parcels on |Lyft (?:course|colis)\b|Course passager$|Colis$)/i;

export function listingPitch(
  fromCity: string,
  toCity: string,
  meta: LyftMeta,
  locale: "fr" | "en" = "fr"
): string {
  const corridor = listingCorridor(fromCity, toCity);
  if (!corridor) return "";
  if (locale === "en") {
    switch (meta.role) {
      case "passenger":
        return `I'm looking for a carpool for ${corridor}`;
      case "driver":
        return `I'm offering a carpool for ${corridor}`;
      case "send":
        return `I'm looking for a carrier for a parcel ${corridor}`;
      case "receive":
        return `I'm looking for a carrier to receive a parcel ${corridor}`;
      default:
        return `I carry parcels on ${corridor}`;
    }
  }
  switch (meta.role) {
    case "passenger":
      return `Je cherche un covoiturage pour ${corridor}`;
    case "driver":
      return `Je propose un covoiturage pour ${corridor}`;
    case "send":
      return `Je cherche un transporteur pour un colis ${corridor}`;
    case "receive":
      return `Je cherche un transporteur pour recevoir un colis ${corridor}`;
    default:
      return `Je transporte des colis sur ${corridor}`;
  }
}

export function stripListingPitch(text: string | null | undefined): string {
  const raw = (text ?? "").trim();
  if (!raw) return "";
  const lines = raw.split(/\n/);
  const first = (lines[0] ?? "").trim();
  if (!PITCH_LINE.test(first)) return raw;
  return lines.slice(1).join("\n").trim();
}

export function withListingPitch(
  userText: string | null | undefined,
  fromCity: string,
  toCity: string,
  meta: LyftMeta,
  locale: "fr" | "en" = "fr"
): string {
  const pitch = listingPitch(fromCity, toCity, meta, locale);
  const rest = stripListingPitch(userText);
  if (!pitch) return rest;
  return rest ? `${pitch}\n${rest}` : pitch;
}

export function lyftCardTitle(
  fromCity: string,
  toCity: string,
  meta: LyftMeta,
  locale: "fr" | "en" = "fr"
): string {
  return (
    listingPitch(fromCity, toCity, meta, locale) ||
    `${ROLE_FR[meta.role]} · ${fromCity} → ${toCity}`
  );
}
