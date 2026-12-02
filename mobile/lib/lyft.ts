export type LyftKind = "colis" | "course";
export type LyftRole = "carry" | "send" | "receive" | "driver" | "passenger";

export type LyftMeta = {
  kind: LyftKind;
  role: LyftRole;
};

const PITCH_LINE =
  /^(Je cherche un covoiturage pour |Je propose un covoiturage pour |Je cherche un transporteur pour un colis |Je cherche un transporteur pour recevoir un colis |Je transporte des colis sur |I'm looking for a carpool for |I'm offering a carpool for |I'm looking for a carrier for a parcel |I'm looking for a carrier to receive a parcel |I carry parcels on |Lyft (?:course|colis)\b|Course passager$|Colis$)/i;

export function listingCorridor(fromCity: string, toCity: string): string {
  const from = fromCity.trim();
  const to = toCity.trim();
  if (!from || !to) return "";
  return `${from} – ${to}`;
}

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

const MARKER = "[[RFACTO_LYFT]]";

export function encodeLyftText(
  text: string | undefined,
  meta: LyftMeta
): string {
  const rest = (text ?? "").trim();
  const start = rest.indexOf(MARKER);
  let clean = rest;
  if (start >= 0) {
    const afterStart = start + MARKER.length;
    const end = rest.indexOf(MARKER, afterStart);
    if (end >= 0) {
      const before = rest.slice(0, start).trim();
      const after = rest.slice(end + MARKER.length).trim();
      clean = [before, after].filter(Boolean).join("\n").trim();
    }
  }
  const block = [MARKER, `kind=${meta.kind}`, `role=${meta.role}`, MARKER].join(
    "\n"
  );
  return clean ? `${block}\n${clean}` : block;
}
