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

export function lyftCardTitle(
  fromCity: string,
  toCity: string,
  meta: LyftMeta
): string {
  const lane = meta.kind === "course" ? "Lyft course" : "Lyft colis";
  return `${lane} · ${ROLE_FR[meta.role]} · ${fromCity} → ${toCity}`;
}
