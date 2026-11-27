export type LyftKind = "colis" | "course";
export type LyftRole = "carry" | "send" | "receive" | "driver" | "passenger";

export type LyftMeta = {
  kind: LyftKind;
  role: LyftRole;
};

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
