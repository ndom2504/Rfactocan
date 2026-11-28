import { fareOfferPreview } from "@/lib/fare-offer";

export type ParsedChatReply = {
  quoteId: string | null;
  quoteName: string | null;
  quoteExcerpt: string | null;
  body: string;
};

const HEADER =
  /^(?:⟦|\[)rf-reply\|([^\n⟧\]]+)(?:⟧|\])?\s*(?:\n([\s\S]*))?$/i;

export function encodeChatReply(
  id: string,
  name: string,
  excerpt: string,
  body: string
) {
  const cleanName = name
    .replace(/\|/g, " ")
    .replace(/[⟧\]]/g, "")
    .slice(0, 40);
  const cleanExcerpt = excerpt
    .replace(/\n/g, " ")
    .replace(/\|/g, " ")
    .replace(/[⟧\]]/g, "")
    .slice(0, 90);
  return `⟦rf-reply|${id}|${cleanName}|${cleanExcerpt}⟧\n${body}`;
}

export function chatReplyExcerpt(
  body?: string | null,
  attachmentUrl?: string | null
) {
  const parsed = parseChatReply(body).body.trim();
  if (parsed && !isAttachmentPlaceholder(parsed)) return parsed.slice(0, 90);
  if (attachmentUrl) return "📎";
  return "";
}

function isAttachmentPlaceholder(text: string) {
  const t = text.trim();
  return (
    !t ||
    t === "Pièce jointe" ||
    t === "Attachment" ||
    t === "📎" ||
    t === "🎥" ||
    t.toLowerCase() === "[video]"
  );
}

export function parseChatReply(raw?: string | null): ParsedChatReply {
  const text = raw || "";
  const match = HEADER.exec(text.trim());
  if (!match) {
    return { quoteId: null, quoteName: null, quoteExcerpt: null, body: text };
  }
  const inner = match[1] || "";
  const rest = match[2] || "";
  const parts = inner.split("|");
  let name = parts[1]?.trim() || null;
  let excerpt = parts.slice(2).join("|").trim() || null;
  let body = rest.trim();
  if (!name && rest.includes("|")) {
    const line = rest.split("\n")[0] || "";
    const split = line.split("|");
    name = split[0]?.trim() || null;
    excerpt = split.slice(1).join("|").trim() || null;
    body = rest.split("\n").slice(1).join("\n").trim();
  }
  return {
    quoteId: parts[0]?.trim() || null,
    quoteName: name,
    quoteExcerpt: excerpt,
    body,
  };
}

function clip(text: string) {
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
}

export function chatReplyListPreview(
  body?: string | null,
  attachmentUrl?: string | null,
  empty = ""
) {
  const fare = fareOfferPreview(body);
  if (fare) return clip(fare);
  const parsed = parseChatReply(body);
  const text = parsed.body.trim();
  if (text && !/rf-reply/i.test(text) && !/RFACTO_/i.test(text)) return clip(text);
  const stripped = (body || "")
    .split("\n")
    .filter((line) => !/rf-reply/i.test(line))
    .join("\n")
    .trim();
  if (stripped && !/rf-reply/i.test(stripped) && !/RFACTO_/i.test(stripped)) {
    return clip(stripped);
  }
  if (attachmentUrl) return "📎";
  if (parsed.quoteExcerpt?.trim()) return clip(parsed.quoteExcerpt.trim());
  return empty;
}
