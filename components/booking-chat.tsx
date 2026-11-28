"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UserAvatar } from "@/components/user-avatar";
import { useI18n } from "@/components/locale-provider";
import {
  formatFareAmount,
  looksLikeFareOffer,
  parseFareOffer,
} from "@/lib/fare-offer";
import { publicListingNotes } from "@/lib/encoded-notes";
import { cn } from "@/lib/utils";

export type ChatMessage = {
  id: string;
  body: string;
  attachmentUrl: string | null;
  createdAt: string;
  readAt?: string | null;
  senderId: string;
  sender: {
    displayName: string;
    avatarUrl?: string | null;
    lastSeenAt?: string | null;
  };
};

type Peer = {
  id: string;
  displayName: string;
  avatarUrl?: string | null;
  lastSeenAt?: string | null;
  online: boolean;
};

type Props = {
  bookingId: string;
  meId: string;
  closed?: boolean;
  className?: string;
  onBookingChanged?: () => void;
};

function formatMessageTime(iso: string, locale: string) {
  const d = new Date(iso);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  return new Intl.DateTimeFormat(locale === "en" ? "en-CA" : "fr-CA", {
    ...(sameDay
      ? { hour: "2-digit", minute: "2-digit" }
      : { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
  }).format(d);
}

function isImageUrl(url: string) {
  if (/\.(jpe?g|png|gif|webp)(\?|$)/i.test(url)) return true;
  if (url.includes("/api/media")) return true;
  if (url.includes("blob.vercel-storage.com")) return true;
  return false;
}

function isAttachmentOnlyBody(body: string) {
  return body === "Pièce jointe" || body === "Attachment";
}

export function BookingChat({
  bookingId,
  meId,
  closed,
  className,
  onBookingChanged,
}: Props) {
  const { t, locale } = useI18n();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [peer, setPeer] = useState<Peer | null>(null);
  const [body, setBody] = useState("");
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [peerTyping, setPeerTyping] = useState(false);
  const [meRole, setMeRole] = useState<"traveler" | "sender" | "">("");
  const [bookingStatus, setBookingStatus] = useState("");
  const [currency, setCurrency] = useState("CAD");
  const [showFareForm, setShowFareForm] = useState(false);
  const [fareAmount, setFareAmount] = useState("");
  const [fareBusy, setFareBusy] = useState(false);
  const typingOnRef = useRef(false);
  const typingPingAt = useRef(0);
  const typingIdle = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function loadMessages() {
    const res = await fetch(`/api/bookings/${bookingId}/messages`);
    const data = await res.json();
    if (res.ok) {
      setMessages(data.messages ?? []);
      if (data.peer) setPeer(data.peer);
      setPeerTyping(Boolean(data.peerTyping));
      if (data.meRole === "traveler" || data.meRole === "sender") {
        setMeRole(data.meRole);
      }
      if (typeof data.bookingStatus === "string") {
        setBookingStatus(data.bookingStatus);
      }
      if (typeof data.currency === "string" && data.currency) {
        setCurrency(data.currency);
      }
    }
  }

  function notifyTyping(active: boolean) {
    if (!bookingId) return;
    if (!active) {
      if (typingIdle.current) {
        clearTimeout(typingIdle.current);
        typingIdle.current = null;
      }
      if (typingOnRef.current) {
        typingOnRef.current = false;
        void fetch(`/api/bookings/${bookingId}/typing`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ typing: false }),
        }).catch(() => {});
      }
      return;
    }
    const now = Date.now();
    if (!typingOnRef.current || now - typingPingAt.current > 2000) {
      typingOnRef.current = true;
      typingPingAt.current = now;
      void fetch(`/api/bookings/${bookingId}/typing`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ typing: true }),
      }).catch(() => {});
    }
    if (typingIdle.current) clearTimeout(typingIdle.current);
    typingIdle.current = setTimeout(() => notifyTyping(false), 4000);
  }

  useEffect(() => {
    void loadMessages();
    const interval = setInterval(() => void loadMessages(), 4000);
    return () => clearInterval(interval);
  }, [bookingId]);

  useEffect(() => {
    return () => {
      if (typingIdle.current) clearTimeout(typingIdle.current);
      if (!typingOnRef.current) return;
      typingOnRef.current = false;
      void fetch(`/api/bookings/${bookingId}/typing`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ typing: false }),
      }).catch(() => {});
    };
  }, [bookingId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  useEffect(() => {
    if (!pendingFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(pendingFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingFile]);

  function clearAttachment() {
    setPendingFile(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function uploadFile(file: File): Promise<string | null> {
    setUploading(true);
    setError("");
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/upload", { method: "POST", body: fd });
    const data = await res.json();
    setUploading(false);
    if (!res.ok) {
      setError(data.error ?? t("attach_failed"));
      return null;
    }
    return data.url as string;
  }

  const fareOpen =
    !bookingStatus ||
    ["PROPOSED", "AWAITING_PAYMENT"].includes(bookingStatus);

  async function sendFareOffer(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(String(fareAmount).replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(t("fare_offer_need_amount"));
      return;
    }
    setFareBusy(true);
    setError("");
    const res = await fetch(`/api/bookings/${bookingId}/fare-offer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount }),
    });
    const data = await res.json().catch(() => ({}));
    setFareBusy(false);
    if (!res.ok) {
      setError(data.error ?? t("fare_offer_need_amount"));
      return;
    }
    setFareAmount("");
    setShowFareForm(false);
    await loadMessages();
    onBookingChanged?.();
  }

  async function acceptFareOffer() {
    setFareBusy(true);
    setError("");
    const res = await fetch(`/api/bookings/${bookingId}/fare-offer/accept`, {
      method: "POST",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setFareBusy(false);
      setError(data.error ?? "Erreur");
      return;
    }
    if (data.status === "AWAITING_PAYMENT") {
      const pay = await fetch(`/api/payments/${bookingId}/checkout`, {
        method: "POST",
      });
      const pdata = await pay.json().catch(() => ({}));
      setFareBusy(false);
      if (pay.ok && pdata.checkoutUrl) {
        window.location.href = pdata.checkoutUrl as string;
        return;
      }
      if (!pay.ok) {
        setError(pdata.error ?? "Paiement impossible");
      }
    } else {
      setFareBusy(false);
    }
    await loadMessages();
    onBookingChanged?.();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (closed || sending || uploading) return;
    const text = body.trim();
    if (!text && !pendingFile) return;

    setSending(true);
    setError("");
    let attachmentUrl: string | null = null;
    if (pendingFile) {
      attachmentUrl = await uploadFile(pendingFile);
      if (!attachmentUrl) {
        setSending(false);
        return;
      }
    }

    const res = await fetch(`/api/bookings/${bookingId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        body: text || undefined,
        attachmentUrl,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setSending(false);
    if (!res.ok) {
      setError(data.error ?? "Erreur");
      return;
    }
    setBody("");
    notifyTyping(false);
    clearAttachment();
    if (data.message) {
      setMessages((prev) => [...prev, data.message]);
    } else {
      await loadMessages();
    }
  }

  return (
    <Card className={cn("flex min-h-[480px] flex-col", className)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <CardTitle>{t("messaging")}</CardTitle>
          <CardDescription>{t("messaging_hint")}</CardDescription>
        </div>
        {peer && (
          <div className="flex items-center gap-2">
            <UserAvatar
              name={peer.displayName}
              avatarUrl={peer.avatarUrl}
              size="sm"
              online={peer.online}
            />
            <div className="text-right">
              <p className="text-sm font-medium leading-tight">
                {peer.displayName}
              </p>
              <p
                className={cn(
                  "text-[11px]",
                  peerTyping || peer.online
                    ? "text-emerald-600"
                    : "text-[var(--muted)]"
                )}
              >
                {peerTyping
                  ? t("typing")
                  : peer.online
                    ? t("status_online")
                    : t("status_offline")}
              </p>
            </div>
          </div>
        )}
      </div>

      <div
        ref={listRef}
        className="mt-4 flex-1 space-y-3 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/40 p-3"
      >
        {messages.map((m) => {
          const mine = m.senderId === meId;
          return (
            <div
              key={m.id}
              className={cn(
                "flex gap-2",
                mine ? "flex-row-reverse" : "flex-row"
              )}
            >
              <UserAvatar
                name={m.sender.displayName}
                avatarUrl={m.sender.avatarUrl}
                size="sm"
                online={mine ? true : peer?.online}
              />
              <div
                className={cn(
                  "max-w-[78%] space-y-1",
                  mine ? "items-end" : "items-start"
                )}
              >
                <div
                  className={cn(
                    "rounded-2xl px-3 py-2 text-sm shadow-sm",
                    mine
                      ? "rounded-br-md bg-[var(--accent)] text-white"
                      : "rounded-bl-md border border-[var(--border)] bg-[var(--surface)]"
                  )}
                >
                  {!mine && (
                    <p className="mb-0.5 text-[11px] font-medium opacity-70">
                      {m.sender.displayName}
                    </p>
                  )}
                  {m.attachmentUrl && (
                    <div className="mb-2 space-y-2">
                      <a
                        href={m.attachmentUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="block overflow-hidden rounded-lg"
                      >
                        {isImageUrl(m.attachmentUrl) ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={m.attachmentUrl}
                            alt={t("attachment_label")}
                            className="max-h-48 w-full object-cover"
                          />
                        ) : (
                          <span className="underline">{t("open_attachment")}</span>
                        )}
                      </a>
                      <a
                        href={m.attachmentUrl}
                        download
                        className={cn(
                          "inline-flex text-xs font-medium underline",
                          mine ? "text-white/90" : "text-[var(--foreground)]"
                        )}
                      >
                        {t("download_attachment")}
                      </a>
                    </div>
                  )}
                  {m.body && !isAttachmentOnlyBody(m.body) && (() => {
                    const parsed = parseFareOffer(m.body);
                    const isFare = Boolean(parsed.offer) || looksLikeFareOffer(m.body);
                    if (isFare) {
                      const canAccept =
                        meRole !== "traveler" &&
                        fareOpen &&
                        !mine &&
                        !closed;
                      const caption =
                        publicListingNotes(parsed.rest || m.body).notes;
                      return (
                        <div className="space-y-2">
                          <p className="text-xs font-semibold uppercase tracking-wide opacity-80">
                            {t("fare_offer_title")}
                          </p>
                          {parsed.offer ? (
                            <p className="text-lg font-semibold">
                              {formatFareAmount(
                                parsed.offer.amount,
                                parsed.offer.currency
                              )}
                            </p>
                          ) : null}
                          {caption ? (
                            <p className="whitespace-pre-wrap break-words text-sm opacity-90">
                              {caption}
                            </p>
                          ) : null}
                          {canAccept ? (
                            <Button
                              type="button"
                              size="sm"
                              disabled={fareBusy}
                              onClick={() => void acceptFareOffer()}
                              className={
                                mine
                                  ? "bg-white text-[var(--foreground)]"
                                  : undefined
                              }
                            >
                              {fareBusy ? t("loading") : t("fare_offer_accept")}
                            </Button>
                          ) : null}
                        </div>
                      );
                    }
                    const human = publicListingNotes(m.body).notes || m.body;
                    return (
                      <p className="whitespace-pre-wrap break-words">{human}</p>
                    );
                  })()}
                </div>
                <p
                  className={cn(
                    "px-1 text-[10px] text-[var(--muted)]",
                    mine ? "text-right" : "text-left"
                  )}
                >
                  {formatMessageTime(m.createdAt, locale)}
                  {mine && (
                    <>
                      {" · "}
                      <span
                        className={
                          m.readAt ? "text-emerald-600" : "text-[var(--muted)]"
                        }
                      >
                        {m.readAt ? t("message_read") : t("message_delivered")}
                      </span>
                    </>
                  )}
                </p>
              </div>
            </div>
          );
        })}
        {peerTyping ? (
          <div className="flex justify-start">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
              <span className="inline-flex gap-1">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--muted)] [animation-delay:-0.3s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--muted)] [animation-delay:-0.15s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--muted)]" />
              </span>
            </div>
          </div>
        ) : null}
        {messages.length === 0 && !peerTyping && (
          <p className="py-8 text-center text-sm text-[var(--muted)]">
            {t("no_messages")}
          </p>
        )}
        <div ref={bottomRef} />
      </div>

      {closed ? (
        <p className="mt-4 text-sm text-[var(--muted)]">{t("chat_closed")}</p>
      ) : (
        <>
        {meRole === "traveler" && fareOpen ? (
          <div className="mt-4 space-y-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowFareForm((v) => !v)}
            >
              {showFareForm ? t("cancel") : t("fare_offer_send")}
            </Button>
            {showFareForm ? (
              <form
                onSubmit={(e) => void sendFareOffer(e)}
                className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3"
              >
                <p className="text-xs text-[var(--muted)]">
                  {t("fare_offer_hint")}
                </p>
                <Label className="text-xs" htmlFor="fare-amount">
                  {t("fare_offer_amount")} ({currency})
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="fare-amount"
                    inputMode="decimal"
                    value={fareAmount}
                    onChange={(e) =>
                      setFareAmount(e.target.value.replace(/[^0-9.,]/g, ""))
                    }
                    placeholder="45.00"
                  />
                  <Button type="submit" disabled={fareBusy}>
                    {fareBusy ? t("loading") : t("send")}
                  </Button>
                </div>
              </form>
            ) : null}
          </div>
        ) : null}
        <form onSubmit={onSubmit} className="mt-4 space-y-3">
          {previewUrl && (
            <div className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt=""
                className="h-14 w-14 rounded object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{pendingFile?.name}</p>
                <p className="text-xs text-[var(--muted)]">
                  {t("attachment_ready")}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearAttachment}
              >
                {t("remove_photo")}
              </Button>
            </div>
          )}
          <div className="flex items-end gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                setPendingFile(file);
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              title={t("attach_file")}
              disabled={sending || uploading}
              onClick={() => fileRef.current?.click()}
              aria-label={t("attach_file")}
            >
              <span className="text-lg leading-none">+</span>
            </Button>
            <Input
              value={body}
              onChange={(e) => {
                const next = e.target.value;
                setBody(next);
                notifyTyping(next.trim().length > 0);
              }}
              placeholder={t("your_message")}
              disabled={sending || uploading}
              className="flex-1"
            />
            <Button
              type="submit"
              disabled={
                sending || uploading || (!body.trim() && !pendingFile)
              }
            >
              {uploading
                ? t("uploading")
                : sending
                  ? t("loading")
                  : t("send")}
            </Button>
          </div>
          <p className="text-xs text-[var(--muted)]">{t("attach_hint")}</p>
          {error && <p className="text-sm text-red-700">{error}</p>}
        </form>
        </>
      )}
    </Card>
  );
}
