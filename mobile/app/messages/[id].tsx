import { requestRecordingPermissionsAsync } from "expo-audio";
import * as Clipboard from "expo-clipboard";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import Ionicons from "@expo/vector-icons/Ionicons";
import { type Href, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  Share,
  Text,
  View,
} from "react-native";
import { useCallActions } from "@/components/call-provider";
import { AttachmentPreview } from "@/components/attachment-preview";
import { ChatComposer } from "@/components/chat-composer";
import { LinkedText } from "@/components/linked-text";
import { SwipeToReply } from "@/components/swipe-to-reply";
import { Chip, ChipRow } from "@/components/chip";
import {
  DmReactionChips,
  DmReactionPicker,
} from "@/components/dm-reaction-picker";
import { TypingBubble } from "@/components/typing-dots";
import { VoiceNoteBubble } from "@/components/voice-note-bubble";
import type { VoicePickedFile } from "@/components/voice-note-button";
import { Button, ErrorText, Field, Muted, Screen } from "@/components/ui";
import { api, mediaUrl, uploadFile } from "@/lib/api";
import { IOS_IMAGE_PICKER, prepareImageUpload } from "@/lib/prepare-image";
import {
  agreedOfferCents,
  canAcceptOffer,
  canProposeOffer,
  canRefuseOffer,
  isProductOfferOpen,
  offerIdFromMessage,
  stripProductOfferLinks,
  type ProductOffer,
} from "@/lib/product-offers";
import { useAuth } from "@/lib/auth-context";
import { createOutgoingCall } from "@/lib/calls";
import {
  toggleReactionSummaries,
  type ReactionSummary,
} from "@/lib/dm-reactions";
import {
  formatChatDayLabel,
  formatMoneyFromCents,
  isSameChatDay,
} from "@/lib/format";
import { useI18n, type DictKey } from "@/lib/i18n";
import {
  isServicePaymentOpen,
  paymentIdFromMessage,
  servicePaymentStatusKey,
  stripServicePaymentLinks,
  type ServicePayment,
} from "@/lib/service-payments";
import {
  chatReplyExcerpt,
  encodeChatReply,
  parseChatReply,
} from "@/lib/chat-reply";
import {
  formatFareAmount,
  looksLikeFareOffer,
  parseFareOffer,
} from "@/lib/fare-offer";
import { firstHttpUrl, looksLikeSharedUrl } from "@/lib/linkify";
import { publicListingNotes } from "@/lib/encoded-notes";
import { useOptionalTheme } from "@/lib/theme-context";
import { colors as lightColors } from "@/lib/theme";
import {
  isVoiceMessage,
  parseVoiceDurationSec,
  stopAllVoicePlayback,
  voiceNoteCaption,
} from "@/lib/voice";

const PROCESSING_DAYS = [1, 2, 3, 5, 7, 14, 30];

type Message = {
  id: string;
  body?: string | null;
  attachmentUrl?: string | null;
  senderId: string;
  createdAt: string;
  readAt?: string | null;
  editedAt?: string | null;
  contextType?: string | null;
  contextId?: string | null;
  reactions?: ReactionSummary[];
};

type ForwardThread = {
  id: string;
  peer?: { displayName?: string | null; avatarUrl?: string | null };
};

function guessMime(name: string, mime?: string | null) {
  if (mime && mime !== "application/octet-stream") return mime;
  const ext = name.split(".").pop()?.toLowerCase() || "";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  if (ext === "pdf") return "application/pdf";
  if (ext === "mp4") return "video/mp4";
  if (ext === "mov") return "video/quicktime";
  return mime || "application/octet-stream";
}

function fileNameFromUri(uri: string, fallback: string) {
  try {
    const last = decodeURIComponent(uri.split("?")[0].split("/").pop() || "");
    return last && last.includes(".") ? last : fallback;
  } catch {
    return fallback;
  }
}

function isAttachmentOnlyBody(body?: string | null) {
  const text = (body || "").trim();
  if (looksLikeSharedUrl(text) || firstHttpUrl(text)) return false;
  return (
    !text ||
    text === "Pièce jointe" ||
    text === "Attachment" ||
    text === "📎" ||
    text === "🎥" ||
    text.toLowerCase() === "[video]" ||
    text.startsWith("Note vocale") ||
    text.startsWith("Voice note") ||
    (text.length >= 24 && !/[\s/\\]/.test(text) && !text.includes("."))
  );
}

export default function DirectChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useI18n();
  const colors = useOptionalTheme()?.colors ?? lightColors;
  const insets = useSafeAreaInsets();
  const headerOffset = Platform.OS === "ios" ? insets.top + 44 : 0;
  const { startOutgoing } = useCallActions();
  const listRef = useRef<FlatList<Message>>(null);
  const [peer, setPeer] = useState<string>("");
  const [peerId, setPeerId] = useState<string | null>(null);
  const [peerAvatar, setPeerAvatar] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [invoices, setInvoices] = useState<ServicePayment[]>([]);
  const [canInvoice, setCanInvoice] = useState(false);
  const [showPayForm, setShowPayForm] = useState(false);
  const [payTitle, setPayTitle] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payDescription, setPayDescription] = useState("");
  const [payDays, setPayDays] = useState(3);
  const [payBusy, setPayBusy] = useState(false);
  const [payOk, setPayOk] = useState("");
  const [offers, setOffers] = useState<Record<string, ProductOffer>>({});
  const [showOfferForm, setShowOfferForm] = useState(false);
  const [offerName, setOfferName] = useState("");
  const [offerDescription, setOfferDescription] = useState("");
  const [offerPrice, setOfferPrice] = useState("");
  const [offerPhotoUrl, setOfferPhotoUrl] = useState("");
  const [offerPhotoUploading, setOfferPhotoUploading] = useState(false);
  const [offerBusy, setOfferBusy] = useState(false);
  const [offerActionId, setOfferActionId] = useState<string | null>(null);
  const [proposeOfferId, setProposeOfferId] = useState<string | null>(null);
  const [proposePrice, setProposePrice] = useState("");
  const offerFetchRef = useRef<Set<string>>(new Set());
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [calling, setCalling] = useState(false);
  const [reactingToId, setReactingToId] = useState<string | null>(null);
  useEffect(() => {
    if (!reactingToId) return;
    const index = messages.findIndex((m) => m.id === reactingToId);
    if (index < 0) return;
    const scroll = () => {
      listRef.current?.scrollToIndex({
        index,
        animated: true,
        viewPosition: 1,
      });
    };
    const frame = requestAnimationFrame(scroll);
    const later = setTimeout(scroll, 80);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(later);
    };
  }, [reactingToId, messages]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const [forwardMessage, setForwardMessage] = useState<Message | null>(null);
  const [forwardThreads, setForwardThreads] = useState<ForwardThread[]>([]);
  const [forwardLoading, setForwardLoading] = useState(false);
  const [forwardBusy, setForwardBusy] = useState(false);
  const [peerOnline, setPeerOnline] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const typingOnRef = useRef(false);
  const typingPingAt = useRef(0);
  const typingIdle = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!id) return;
    if (!opts?.silent) setError("");
    try {
      const [data, payRes, offerRes] = await Promise.all([
        api<{
          messages: Message[];
          canInvoice?: boolean;
          peerTyping?: boolean;
          peer?: {
            id?: string;
            displayName?: string | null;
            avatarUrl?: string | null;
            online?: boolean;
          };
        }>(`/api/dm/${id}/messages`),
        api<{ payments?: ServicePayment[] }>(
          `/api/service-payments?threadId=${encodeURIComponent(id)}`
        ).catch(() => ({ payments: [] as ServicePayment[] })),
        api<{ offers?: ProductOffer[] }>(
          `/api/product-offers?threadId=${encodeURIComponent(id)}`
        ).catch(() => ({ offers: [] as ProductOffer[] })),
      ]);
      if (offerRes.offers?.length) {
        setOffers((prev) => {
          const next = { ...prev };
          for (const o of offerRes.offers ?? []) next[o.id] = o;
          return next;
        });
      }
      setMessages(data.messages ?? []);
      setPeer(data.peer?.displayName || "Contact");
      setPeerId(data.peer?.id ?? null);
      setPeerAvatar(data.peer?.avatarUrl ?? null);
      setPeerOnline(data.peer?.online === true);
      setPeerTyping(data.peerTyping === true);
      setCanInvoice(data.canInvoice === true);
      setInvoices(payRes.payments ?? []);
      if (opts?.silent) setError("");
    } catch (e) {
      if (!opts?.silent) {
        setError(e instanceof Error ? e.message : "Erreur");
      }
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load({ silent: true }), 4000);
    return () => clearInterval(timer);
  }, [load]);

  // Fetch offer details on demand for messages whose offer isn't in the list yet.
  useEffect(() => {
    for (const m of messages) {
      const offerId = offerIdFromMessage(m);
      if (!offerId || offers[offerId] || offerFetchRef.current.has(offerId)) {
        continue;
      }
      offerFetchRef.current.add(offerId);
      void api<{ offer?: ProductOffer }>(`/api/product-offers/${offerId}`)
        .then((res) => {
          const offer = res.offer;
          if (offer) setOffers((prev) => ({ ...prev, [offer.id]: offer }));
        })
        .catch(() => {});
    }
  }, [messages, offers]);

  useEffect(() => {
    return () => {
      if (typingIdle.current) clearTimeout(typingIdle.current);
      if (!id || !typingOnRef.current) return;
      typingOnRef.current = false;
      void api(`/api/dm/${id}/typing`, {
        method: "POST",
        body: JSON.stringify({ typing: false }),
      }).catch(() => {});
    };
  }, [id]);

  function notifyTyping(active: boolean) {
    if (!id) return;
    if (!active) {
      if (typingIdle.current) {
        clearTimeout(typingIdle.current);
        typingIdle.current = null;
      }
      if (typingOnRef.current) {
        typingOnRef.current = false;
        void api(`/api/dm/${id}/typing`, {
          method: "POST",
          body: JSON.stringify({ typing: false }),
        }).catch(() => {});
      }
      return;
    }
    const now = Date.now();
    if (!typingOnRef.current || now - typingPingAt.current > 2000) {
      typingOnRef.current = true;
      typingPingAt.current = now;
      void api(`/api/dm/${id}/typing`, {
        method: "POST",
        body: JSON.stringify({ typing: true }),
      }).catch(() => {});
    }
    if (typingIdle.current) clearTimeout(typingIdle.current);
    typingIdle.current = setTimeout(() => notifyTyping(false), 4000);
  }

  function handleDraft(next: string) {
    setDraft(next);
    notifyTyping(next.trim().length > 0);
  }

  function openPayment(paymentId: string) {
    router.push(`/service-payments/${paymentId}` as Href);
  }

  function paymentCta(invoice: ServicePayment | undefined, iPay: boolean) {
    if (invoice?.status === "DELIVERED" && iPay) return t("svc_pay_confirm_delivery");
    if (invoice?.status === "PAID" || invoice?.status === "DELIVERED") {
      return t("svc_pay_open");
    }
    if (iPay) return t("svc_pay_pay");
    return t("svc_pay_open");
  }

  async function reactToMessage(messageId: string, emoji: string) {
    setReactingToId(null);
    const previous = messages;
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId
          ? { ...m, reactions: toggleReactionSummaries(m.reactions ?? [], emoji) }
          : m
      )
    );
    if (!id) return;
    try {
      const data = await api<{ reactions?: ReactionSummary[] }>(
        `/api/dm/${id}/messages/${messageId}/reaction`,
        { method: "PUT", body: JSON.stringify({ emoji }) }
      );
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, reactions: data.reactions ?? [] } : m
        )
      );
    } catch {
      setMessages(previous);
      setError(t("react_failed"));
    }
  }

  function messageCopyText(message: Message) {
    const url = message.attachmentUrl ? mediaUrl(message.attachmentUrl) : "";
    const caption = isAttachmentOnlyBody(message.body)
      ? ""
      : (message.body || "").trim();
    if (url && caption) return `${caption}\n${url}`;
    return caption || url;
  }

  async function copyMessage(message: Message) {
    setReactingToId(null);
    const text = messageCopyText(message);
    if (!text) {
      setError(t("dm_copy_failed"));
      return;
    }
    try {
      await Clipboard.setStringAsync(text);
      setPayOk(t("dm_copied"));
      setTimeout(() => setPayOk(""), 2000);
    } catch {
      setError(t("dm_copy_failed"));
    }
  }

  async function shareMessage(message: Message) {
    setReactingToId(null);
    const url = message.attachmentUrl ? mediaUrl(message.attachmentUrl) : "";
    const caption = isAttachmentOnlyBody(message.body)
      ? ""
      : (message.body || "").trim();
    const link = firstHttpUrl(caption) || (url.startsWith("http") ? url : "");
    try {
      if (url && caption) {
        await Share.share({
          title: t("dm_share"),
          message: `${caption}\n${url}`,
          url: link || url,
        });
      } else if (url) {
        await Share.share({ title: t("dm_share"), message: url, url });
      } else if (caption) {
        await Share.share({
          title: t("dm_share"),
          message: caption,
          ...(link ? { url: link } : {}),
        });
      }
    } catch {
      setError(t("dm_share_failed"));
    }
  }

  async function openForward(message: Message) {
    setReactingToId(null);
    setForwardMessage(message);
    setForwardThreads([]);
    setForwardLoading(true);
    try {
      const data = await api<{ threads?: ForwardThread[] }>("/api/dm");
      setForwardThreads((data.threads ?? []).filter((th) => th.id !== id));
    } catch {
      setError(t("dm_forward_failed"));
      setForwardMessage(null);
    } finally {
      setForwardLoading(false);
    }
  }

  async function forwardTo(threadId: string) {
    if (!forwardMessage || forwardBusy) return;
    const body = (forwardMessage.body || "").trim();
    const attachment = (forwardMessage.attachmentUrl || "").trim();
    if (!body && !attachment) {
      setError(t("dm_forward_failed"));
      return;
    }
    setForwardBusy(true);
    try {
      await api(`/api/dm/${threadId}/messages`, {
        method: "POST",
        body: JSON.stringify({
          body: body || " ",
          ...(attachment ? { attachmentUrl: attachment } : {}),
        }),
      });
      setPayOk(t("dm_forward_ok"));
      setForwardMessage(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("dm_forward_failed"));
    } finally {
      setForwardBusy(false);
    }
  }

  async function sendPaymentRequest() {
    if (!id || !peerId || payBusy) return;
    const amount = Number(payAmount.replace(",", "."));
    if (payTitle.trim().length < 3 || !Number.isFinite(amount) || amount <= 0) {
      setError(t("svc_pay_need_service_price"));
      return;
    }
    setPayBusy(true);
    setError("");
    setPayOk("");
    try {
      await api("/api/service-payments", {
        method: "POST",
        body: JSON.stringify({
          clientId: peerId,
          threadId: id,
          title: payTitle.trim(),
          description: payDescription.trim(),
          amount,
          processingDays: payDays,
        }),
      });
      setShowPayForm(false);
      setPayTitle("");
      setPayAmount("");
      setPayDescription("");
      setPayDays(3);
      setPayOk(t("svc_pay_sent_ok"));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("svc_pay_need_service_price"));
    } finally {
      setPayBusy(false);
    }
  }

  async function pickOfferPhoto() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError("Autorisez l'accès aux photos.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      ...IOS_IMAGE_PICKER,
      allowsMultipleSelection: false,
    });
    if (result.canceled || !result.assets?.[0]) return;
    setOfferPhotoUploading(true);
    setError("");
    try {
      const file = await prepareImageUpload(result.assets[0]);
      const sent = await uploadFile("/api/community/upload", file);
      setOfferPhotoUrl(sent.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("attach_failed"));
    } finally {
      setOfferPhotoUploading(false);
    }
  }

  async function sendProductOffer() {
    if (!id || offerBusy || offerPhotoUploading) return;
    const price = Number(offerPrice.replace(",", "."));
    if (offerName.trim().length < 3 || !Number.isFinite(price) || price <= 0) {
      setError(t("prod_offer_need_fields"));
      return;
    }
    setOfferBusy(true);
    setError("");
    setPayOk("");
    try {
      await api("/api/product-offers", {
        method: "POST",
        body: JSON.stringify({
          threadId: id,
          name: offerName.trim(),
          description: offerDescription.trim(),
          price,
          ...(offerPhotoUrl ? { photoUrl: offerPhotoUrl } : {}),
        }),
      });
      setShowOfferForm(false);
      setOfferName("");
      setOfferDescription("");
      setOfferPrice("");
      setOfferPhotoUrl("");
      setPayOk(t("prod_offer_sent_ok"));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("prod_offer_failed"));
    } finally {
      setOfferBusy(false);
    }
  }

  async function offerAction(
    offerId: string,
    action: "accept" | "refuse" | "propose",
    payload?: Record<string, unknown>
  ) {
    if (offerActionId) return;
    setOfferActionId(offerId);
    setError("");
    try {
      await api(`/api/product-offers/${offerId}/${action}`, {
        method: "POST",
        ...(payload ? { body: JSON.stringify(payload) } : {}),
      });
      if (action === "propose") {
        setProposeOfferId(null);
        setProposePrice("");
      }
      const res = await api<{ offer?: ProductOffer }>(
        `/api/product-offers/${offerId}`
      ).catch(() => ({ offer: undefined }));
      const fresh = res.offer;
      if (fresh) setOffers((prev) => ({ ...prev, [fresh.id]: fresh }));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("prod_offer_failed"));
    } finally {
      setOfferActionId(null);
    }
  }

  function submitProposal(offerId: string) {
    const price = Number(proposePrice.replace(",", "."));
    if (!Number.isFinite(price) || price <= 0) {
      setError(t("prod_offer_need_fields"));
      return;
    }
    void offerAction(offerId, "propose", { price });
  }

  function canEditMessage(message: Message) {
    if (message.senderId !== user?.id) return false;
    if (message.readAt) return false;
    const ctx = (message.contextType || "").toUpperCase();
    if (ctx === "SERVICE" || ctx === "OFFER") return false;
    const body = (message.body || "").trim();
    if (!body) return false;
    if (/\/service-payments\//i.test(body) || /\/product-offers\//i.test(body)) {
      return false;
    }
    return true;
  }

  function startEditMessage(message: Message) {
    if (!canEditMessage(message)) return;
    setReactingToId(null);
    setEditingId(message.id);
    setEditDraft(
      isAttachmentOnlyBody(message.body) ? "" : (message.body || "").trim()
    );
  }

  async function saveEditMessage() {
    if (!id || !editingId || editBusy) return;
    const next = editDraft.trim();
    if (!next) {
      setError(t("dm_edit_failed"));
      return;
    }
    setEditBusy(true);
    setError("");
    try {
      const data = await api<{ message?: Message }>(
        `/api/dm/${id}/messages/${editingId}`,
        { method: "PATCH", body: JSON.stringify({ body: next }) }
      );
      const updated = data.message;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === editingId
            ? {
                ...m,
                body: updated?.body ?? next,
                editedAt: updated?.editedAt ?? new Date().toISOString(),
              }
            : m
        )
      );
      setEditingId(null);
      setEditDraft("");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("dm_edit_failed"));
    } finally {
      setEditBusy(false);
    }
  }

  function canDeleteMessage(message: Message) {
    if (message.senderId !== user?.id) return false;
    const ctx = (message.contextType || "").toUpperCase();
    return ctx !== "SERVICE" && ctx !== "OFFER";
  }

  function confirmDeleteFile(message: Message) {
    if (!canDeleteMessage(message)) return;
    setReactingToId(null);
    Alert.alert(t("dm_delete_file"), t("dm_delete_file_confirm"), [
        { text: t("cancel"), style: "cancel" },
        {
          text: t("dm_delete_file"),
          style: "destructive",
          onPress: () => void deleteAttachment(message),
        },
      ]
    );
  }

  async function deleteAttachment(message: Message) {
    if (!id) return;
    setError("");
    try {
      const data = await api<{ deletedMessage?: boolean }>(
        `/api/dm/${id}/messages/${message.id}`,
        { method: "DELETE" }
      );
      if (data.deletedMessage !== false) {
        setMessages((prev) => prev.filter((m) => m.id !== message.id));
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === message.id ? { ...m, attachmentUrl: null } : m
          )
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("dm_delete_file_failed"));
    }
  }

  async function startCall() {
    if (!id || calling) return;
    stopAllVoicePlayback();
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      setError("Autorisez le micro pour appeler.");
      return;
    }
    setCalling(true);
    setError("");
    try {
      const call = await createOutgoingCall(id, "AUDIO");
      startOutgoing({
        ...call,
        direction: "outbound",
        peer: call.peer || { displayName: peer, avatarUrl: peerAvatar },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("call_failed"));
    } finally {
      setCalling(false);
    }
  }

  async function send() {
    const body = draft.trim();
    if (!body || !id) return;
    const quoted = replyTo;
    const payload = quoted
      ? encodeChatReply(
          quoted.id,
          quoted.senderId === user?.id
            ? user?.displayName || "Vous"
            : peer || "",
          chatReplyExcerpt(quoted.body, quoted.attachmentUrl),
          body
        )
      : body;
    setSending(true);
    setError("");
    try {
      await api(`/api/dm/${id}/messages`, {
        method: "POST",
        body: JSON.stringify({ body: payload }),
      });
      setDraft("");
      setReplyTo(null);
      notifyTyping(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Envoi impossible");
    } finally {
      setSending(false);
    }
  }

  async function sendVoice(file: VoicePickedFile) {
    if (!id) return;
    stopAllVoicePlayback();
    setSending(true);
    setError("");
    try {
      const att = await uploadFile("/api/community/upload", file);
      await api(`/api/dm/${id}/messages`, {
        method: "POST",
        body: JSON.stringify({
          body: voiceNoteCaption(file.durationMs || 0),
          attachmentUrl: att.url,
        }),
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossible d’envoyer la note vocale.");
      throw e;
    } finally {
      setSending(false);
    }
  }

  async function sendFiles(files: VoicePickedFile[]) {
    if (!id || !files.length) return;
    stopAllVoicePlayback();
    const caption = draft.trim();
    setSending(true);
    setError("");
    try {
      for (const [index, file] of files.entries()) {
        const att = await uploadFile("/api/community/upload", file);
        const isVideo = (file.mimeType || "").startsWith("video/");
        const body =
          index === 0 && caption ? caption : isVideo ? "🎥" : undefined;
        await api(`/api/dm/${id}/messages`, {
          method: "POST",
          body: JSON.stringify({
            attachmentUrl: att.url,
            ...(body ? { body } : {}),
          }),
        });
      }
      setDraft("");
      notifyTyping(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("attach_failed"));
    } finally {
      setSending(false);
    }
  }

  async function pickAttachments() {
    const result = await DocumentPicker.getDocumentAsync({
      type: ["image/*", "video/*", "application/pdf"],
      copyToCacheDirectory: true,
      multiple: true,
    });
    if (result.canceled) return;
    const files: VoicePickedFile[] = [];
    for (const asset of (result.assets ?? []).slice(0, 10)) {
      const name = asset.name || fileNameFromUri(asset.uri, "fichier.pdf");
      const type = guessMime(name, asset.mimeType);
      if (type.startsWith("image/")) {
        files.push(await prepareImageUpload({ uri: asset.uri, fileName: name, mimeType: type }));
      } else {
        files.push({ uri: asset.uri, name, type });
      }
    }
    await sendFiles(files);
  }

  async function downloadAttachment(url: string) {
    try {
      await Share.share({
        url,
        message: url,
        title: t("download_attachment"),
      });
    } catch {
      await Linking.openURL(url);
    }
  }

  if (loading) {
    return (
      <Screen>
        <ActivityIndicator color={colors.accent} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={headerOffset}
    >
    <Screen style={{ padding: 12, paddingBottom: 0 }}>
      <Stack.Screen
        options={{
          headerTintColor: colors.accent,
          headerStyle: { backgroundColor: colors.surface },
          headerTitleAlign: "left",
          headerBackTitle: "",
          headerBackTitleVisible: false,
          fullScreenGestureEnabled: false,
          gestureResponseDistance: 24,
          headerTitle: () => (
            <Pressable
              onPress={() => {
                if (peerId) router.push(`/member/${peerId}` as Href);
              }}
              disabled={!peerId}
              style={{
                maxWidth: 240,
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
              }}
            >
              {peerAvatar ? (
                <Image
                  source={{ uri: mediaUrl(peerAvatar) }}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 18,
                    backgroundColor: colors.accentSoft,
                  }}
                />
              ) : (
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 18,
                    backgroundColor: colors.accentSoft,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      color: colors.foreground,
                      fontWeight: "700",
                      fontSize: 14,
                    }}
                  >
                    {(peer || "R").slice(0, 1).toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={{ flexShrink: 1 }}>
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 17,
                    fontWeight: "600",
                    color: colors.foreground,
                  }}
                >
                  {peer || t("dm_direct_chat")}
                </Text>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    marginTop: 2,
                  }}
                >
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor:
                        peerTyping || peerOnline ? "#22c55e" : colors.muted,
                    }}
                  />
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 12,
                      color:
                        peerTyping || peerOnline ? "#15803d" : colors.muted,
                    }}
                  >
                    {peerTyping
                      ? t("typing")
                      : peerOnline
                        ? t("online")
                        : t("offline")}
                  </Text>
                </View>
              </View>
            </Pressable>
          ),
          headerRight: () => (
            <Pressable
              onPress={() => void startCall()}
              disabled={calling || sending}
              accessibilityLabel={t("call_audio")}
              hitSlop={8}
              style={{ paddingHorizontal: 8, opacity: calling || sending ? 0.4 : 1 }}
            >
              <Ionicons name="call" size={22} color={colors.accent} />
            </Pressable>
          ),
        }}
      />
      <ErrorText>{error}</ErrorText>
      {payOk ? (
        <Text style={{ color: "#047857", fontSize: 13, marginBottom: 6 }}>{payOk}</Text>
      ) : null}
      {sending ? <Muted>{t("uploading")}</Muted> : null}
      <View style={{ flex: 1 }}>
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item.id}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={{
            paddingTop: 12,
            paddingBottom: reactingToId ? 28 : 24,
            gap: 8,
            flexGrow: 1,
            justifyContent: "flex-end",
          }}
          onContentSizeChange={() => {
            if (reactingToId) {
              const index = messages.findIndex((m) => m.id === reactingToId);
              if (index >= 0) {
                listRef.current?.scrollToIndex({
                  index,
                  animated: true,
                  viewPosition: 1,
                });
                return;
              }
            }
            listRef.current?.scrollToEnd({ animated: false });
          }}
          onScrollToIndexFailed={() => {
            listRef.current?.scrollToEnd({ animated: true });
          }}
          onScrollBeginDrag={() => setReactingToId(null)}
          ListFooterComponent={
            <View style={{ paddingBottom: 8 }}>
              {peerTyping ? <TypingBubble /> : null}
              <View style={{ height: 20 }} />
            </View>
          }
          ListHeaderComponent={
            invoices.length ? (
              <View style={{ marginBottom: 8, gap: 6 }}>
                <Text
                  style={{
                    fontWeight: "700",
                    fontSize: 14,
                    color: colors.foreground,
                  }}
                >
                  {t("svc_pay_in_chat")}
                </Text>
                {invoices.map((p) => {
                  const iPay = p.clientId === user?.id;
                  const open = isServicePaymentOpen(p.status);
                  const followUp = p.status === "PAID" || p.status === "DELIVERED";
                  const statusKey = servicePaymentStatusKey(
                    p.status,
                    iPay,
                    p.escrowUntilConfirm
                  );
                  const amountLabel = formatMoneyFromCents(
                    p.amountCents ?? 0,
                    p.currency || "CAD"
                  );
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => {
                        if (open || followUp) openPayment(p.id);
                      }}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        backgroundColor: colors.surface2,
                        borderRadius: 10,
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                      }}
                    >
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text
                          style={{
                            fontWeight: "600",
                            fontSize: 14,
                            color: colors.foreground,
                          }}
                        >
                          {p.title || t("svc_pay_title")}
                        </Text>
                        <Text style={{ fontSize: 12, color: colors.muted }}>
                          {amountLabel}
                          {statusKey ? ` · ${t(statusKey)}` : ""}
                        </Text>
                      </View>
                      <Text
                        style={{
                          color: open || followUp ? colors.accent : colors.muted,
                          fontSize: 12,
                          fontWeight: "700",
                        }}
                      >
                        {open || followUp
                          ? paymentCta(p, iPay)
                          : t(statusKey ?? "svc_pay_status_PAID")}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null
          }
          renderItem={({ item, index }) => {
            const mine = item.senderId === user?.id;
            const url = item.attachmentUrl ? mediaUrl(item.attachmentUrl) : "";
            const voice = isVoiceMessage(item.attachmentUrl, item.body);
            const paymentId = paymentIdFromMessage(item);
            const invoice = paymentId
              ? invoices.find((p) => p.id === paymentId)
              : undefined;
            const offerId = offerIdFromMessage(item);
            const offer = offerId ? offers[offerId] : undefined;
            const offerAmount = offer
              ? formatMoneyFromCents(
                  agreedOfferCents(offer),
                  offer.currency || "CAD"
                )
              : "";
            let displayBody = item.body;
            if (paymentId) displayBody = stripServicePaymentLinks(displayBody || "");
            if (offerId) displayBody = stripProductOfferLinks(displayBody || "");
            const showBody =
              !isAttachmentOnlyBody(displayBody) &&
              !voice &&
              !looksLikeFareOffer(displayBody);
            const fileName = url ? fileNameFromUri(url, t("attachment_label")) : "";
            const labelColor = mine ? "#fff" : colors.foreground;
            const mutedOnBubble = mine ? "rgba(255,255,255,0.85)" : colors.muted;
            const iPay = invoice?.clientId === user?.id;
            const paymentOpen =
              !invoice ||
              isServicePaymentOpen(invoice.status) ||
              invoice.status === "PAID" ||
              invoice.status === "DELIVERED";
            const statusKey = servicePaymentStatusKey(
              invoice?.status,
              iPay,
              invoice?.escrowUntilConfirm
            );
            const prev = index > 0 ? messages[index - 1] : null;
            const showDayChip =
              !prev || !isSameChatDay(prev.createdAt, item.createdAt);
            const dayLabel = showDayChip
              ? formatChatDayLabel(item.createdAt)
              : "";
            const quoted = parseChatReply(displayBody);
            const fare = parseFareOffer(quoted.body);
            const isFare =
              Boolean(fare.offer) || looksLikeFareOffer(quoted.body);
            const isLast = index === messages.length - 1;
            return (
              <View style={{ width: "100%", marginBottom: isLast ? 12 : 0 }}>
              {showDayChip && dayLabel ? (
                <View
                  style={{
                    alignItems: "center",
                    marginVertical: 10,
                  }}
                >
                  <View
                    style={{
                      backgroundColor: colors.surface2,
                      borderRadius: 12,
                      paddingHorizontal: 12,
                      paddingVertical: 4,
                      borderWidth: 1,
                      borderColor: colors.border,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "600",
                        color: colors.muted,
                      }}
                    >
                      {dayLabel}
                    </Text>
                  </View>
                </View>
              ) : null}
              <SwipeToReply onReply={() => setReplyTo(item)}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "flex-end",
                  alignSelf: mine ? "flex-end" : "flex-start",
                  maxWidth: "88%",
                  gap: 8,
                }}
              >
                {!mine ? (
                  peerAvatar ? (
                    <Image
                      source={{ uri: mediaUrl(peerAvatar) }}
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 16,
                        backgroundColor: colors.accentSoft,
                      }}
                    />
                  ) : (
                    <View
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 16,
                        backgroundColor: colors.accentSoft,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text
                        style={{
                          color: colors.foreground,
                          fontWeight: "700",
                          fontSize: 12,
                        }}
                      >
                        {(peer || "R").slice(0, 1).toUpperCase()}
                      </Text>
                    </View>
                  )
                ) : null}
                <View style={{ flexShrink: 1, maxWidth: "100%" }}>
                {reactingToId === item.id ? (
                  <DmReactionPicker
                    alignEnd={mine}
                    onPick={(emoji) => void reactToMessage(item.id, emoji)}
                    onCopy={
                      messageCopyText(item)
                        ? () => void copyMessage(item)
                        : undefined
                    }
                    onShare={() => void shareMessage(item)}
                    onForward={() => void openForward(item)}
                    onEdit={
                      canEditMessage(item)
                        ? () => startEditMessage(item)
                        : undefined
                    }
                    onDelete={
                      canDeleteMessage(item)
                        ? () => confirmDeleteFile(item)
                        : undefined
                    }
                  />
                ) : null}
                <Pressable
                  onPress={() => {
                    if (reactingToId && reactingToId !== item.id) {
                      setReactingToId(null);
                    }
                  }}
                  onLongPress={() =>
                    setReactingToId((cur) => (cur === item.id ? null : item.id))
                  }
                  delayLongPress={400}
                >
                  <View
                    style={{
                      backgroundColor: mine ? colors.accent : colors.surface2,
                      borderWidth: mine ? 0 : 1,
                      borderColor: colors.border,
                      borderRadius: 16,
                      paddingHorizontal: voice ? 10 : 12,
                      paddingVertical: voice ? 8 : 8,
                      justifyContent: "center",
                      minHeight: voice ? 56 : undefined,
                    }}
                  >
                {quoted.quoteExcerpt || quoted.quoteName ? (
                  <View
                    style={{
                      marginBottom: 6,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                      backgroundColor: mine
                        ? "rgba(0,0,0,0.12)"
                        : "rgba(15,107,76,0.08)",
                      borderRadius: 8,
                      overflow: "hidden",
                    }}
                  >
                    {url ? (
                      <Image
                        source={{ uri: url }}
                        style={{ width: 52, height: 52, backgroundColor: "#111" }}
                      />
                    ) : null}
                    <View style={{ flex: 1, paddingVertical: 6, paddingRight: 8 }}>
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: "700",
                          color: mutedOnBubble,
                        }}
                      >
                        {quoted.quoteName || t("dm_reply")}
                      </Text>
                      {quoted.quoteExcerpt &&
                      quoted.quoteExcerpt !== quoted.quoteName &&
                      quoted.quoteExcerpt.toLowerCase() !== "story" ? (
                        <Text
                          numberOfLines={2}
                          style={{ fontSize: 12, color: mutedOnBubble }}
                        >
                          {quoted.quoteExcerpt}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ) : null}
                {voice && url ? (
                  <VoiceNoteBubble
                    url={url}
                    mine={mine}
                    durationHintSec={parseVoiceDurationSec(item.body)}
                    statusLabel={
                      mine
                        ? item.readAt
                          ? t("message_read")
                          : t("message_delivered")
                        : undefined
                    }
                  />
                ) : url &&
                  quoted.quoteName !== "Statut" &&
                  quoted.quoteName !== "Story" ? (
                  <View>
                    <AttachmentPreview
                      url={url}
                      fileName={fileName}
                      mine={mine}
                      body={item.body}
                    />
                    <Pressable
                      onPress={() => void downloadAttachment(url)}
                      accessibilityLabel={t("download_attachment")}
                      hitSlop={8}
                      style={{
                        alignSelf: "flex-start",
                        marginTop: 4,
                        padding: 4,
                      }}
                    >
                      <Ionicons
                        name="download-outline"
                        size={18}
                        color={mutedOnBubble}
                      />
                    </Pressable>
                  </View>
                ) : null}
                {isFare ? (
                  <View style={{ marginTop: url && !voice ? 4 : 0, gap: 4 }}>
                    <Text
                      style={{
                        color: mutedOnBubble,
                        fontSize: 11,
                        fontWeight: "700",
                      }}
                    >
                      {t("fare_offer_title")}
                    </Text>
                    {fare.offer ? (
                      <Text
                        style={{
                          color: labelColor,
                          fontSize: 18,
                          fontWeight: "700",
                        }}
                      >
                        {formatFareAmount(
                          fare.offer.amount,
                          fare.offer.currency
                        )}
                      </Text>
                    ) : null}
                    {publicListingNotes(fare.rest || quoted.body) ? (
                      <Text style={{ color: labelColor }}>
                        {publicListingNotes(fare.rest || quoted.body)}
                      </Text>
                    ) : null}
                  </View>
                ) : showBody && quoted.body ? (
                  <View style={{ marginTop: url && !voice ? 4 : 0 }}>
                    <LinkedText
                      text={publicListingNotes(quoted.body) || quoted.body}
                      color={labelColor}
                    />
                    {item.editedAt ? (
                      <Text style={{ color: mutedOnBubble, fontSize: 11 }}>
                        {" "}
                        ({t("dm_edited")})
                      </Text>
                    ) : null}
                  </View>
                ) : null}
                {paymentId && paymentOpen ? (
                  <Pressable
                    onPress={() => openPayment(paymentId)}
                    style={{ marginTop: 4, paddingVertical: 4 }}
                  >
                    <Text
                      style={{
                        color: mine ? "#fff" : colors.accent,
                        fontSize: 12,
                        fontWeight: "700",
                      }}
                    >
                      {paymentCta(invoice, iPay)}
                    </Text>
                  </Pressable>
                ) : paymentId ? (
                  <Text
                    style={{
                      color: mine ? "rgba(255,255,255,0.9)" : colors.muted,
                      fontSize: 12,
                      fontWeight: "700",
                      marginTop: 4,
                    }}
                  >
                    {t(statusKey ?? "svc_pay_status_PAID")}
                  </Text>
                ) : null}
                {offerId && offer ? (
                  <View
                    style={{
                      marginTop: 6,
                      gap: 4,
                      padding: 8,
                      borderRadius: 10,
                      backgroundColor: mine
                        ? "rgba(255,255,255,0.15)"
                        : colors.surface,
                      borderWidth: 1,
                      borderColor: mine ? "rgba(255,255,255,0.3)" : colors.border,
                    }}
                  >
                    {offer.photoUrl ? (
                      <Image
                        source={{ uri: mediaUrl(offer.photoUrl) }}
                        style={{
                          width: 180,
                          height: 120,
                          borderRadius: 8,
                          backgroundColor: colors.accentSoft,
                        }}
                        resizeMode="cover"
                      />
                    ) : null}
                    <Text
                      style={{ color: labelColor, fontWeight: "700", fontSize: 14 }}
                    >
                      {offer.name}
                    </Text>
                    {offer.description ? (
                      <Text style={{ color: labelColor, fontSize: 12 }}>
                        {offer.description}
                      </Text>
                    ) : null}
                    <Text style={{ color: mutedOnBubble, fontSize: 12 }}>
                      {offerAmount}
                      {offer.status
                        ? ` · ${t(`prod_offer_status_${offer.status}` as DictKey)}`
                        : ""}
                    </Text>
                    {isProductOfferOpen(offer.status) ? (
                      <View style={{ gap: 6, marginTop: 2 }}>
                        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                          {canAcceptOffer(offer, user?.id) ? (
                            <Pressable
                              disabled={offerActionId === offer.id}
                              onPress={() => void offerAction(offer.id, "accept")}
                            >
                              <Text
                                style={{
                                  color: mine ? "#fff" : colors.accent,
                                  fontWeight: "700",
                                  fontSize: 12,
                                }}
                              >
                                {t("prod_offer_accept")}
                              </Text>
                            </Pressable>
                          ) : null}
                          {canRefuseOffer(offer, user?.id) ? (
                            <Pressable
                              disabled={offerActionId === offer.id}
                              onPress={() => void offerAction(offer.id, "refuse")}
                            >
                              <Text
                                style={{
                                  color: mine ? "#fff" : colors.accent,
                                  fontWeight: "700",
                                  fontSize: 12,
                                }}
                              >
                                {t("prod_offer_refuse")}
                              </Text>
                            </Pressable>
                          ) : null}
                          {canProposeOffer(offer, user?.id) ? (
                            <Pressable
                              disabled={offerActionId === offer.id}
                              onPress={() => {
                                setProposePrice("");
                                setProposeOfferId((cur) =>
                                  cur === offer.id ? null : offer.id
                                );
                              }}
                            >
                              <Text
                                style={{
                                  color: mine ? "#fff" : colors.accent,
                                  fontWeight: "700",
                                  fontSize: 12,
                                }}
                              >
                                {t("prod_offer_propose")}
                              </Text>
                            </Pressable>
                          ) : null}
                        </View>
                        {proposeOfferId === offer.id ? (
                          <View style={{ gap: 4 }}>
                            <Text style={{ color: mutedOnBubble, fontSize: 11 }}>
                              {t("prod_offer_propose_hint")}
                            </Text>
                            <Field
                              label={t("prod_offer_new_price")}
                              value={proposePrice}
                              onChangeText={(v) =>
                                setProposePrice(
                                  v.replace(/[^0-9.,]/g, "").slice(0, 12)
                                )
                              }
                              keyboardType="decimal-pad"
                            />
                            <Button
                              label={
                                offerActionId === offer.id
                                  ? t("loading")
                                  : t("prod_offer_propose")
                              }
                              onPress={() => submitProposal(offer.id)}
                              disabled={offerActionId === offer.id}
                              loading={offerActionId === offer.id}
                            />
                          </View>
                        ) : null}
                      </View>
                    ) : offer.status === "ACCEPTED" && offer.paymentId ? (
                      <Pressable
                        onPress={() => openPayment(offer.paymentId as string)}
                        style={{ marginTop: 2, paddingVertical: 2 }}
                      >
                        <Text
                          style={{
                            color: mine ? "#fff" : colors.accent,
                            fontSize: 12,
                            fontWeight: "700",
                          }}
                        >
                          {offer.buyerId === user?.id
                            ? t("svc_pay_pay")
                            : t("svc_pay_open")}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
                  </View>
                </Pressable>
                {mine && !voice ? (
                  <Text
                    style={{
                      fontSize: 10,
                      color: colors.muted,
                      alignSelf: "flex-end",
                      marginTop: 2,
                      marginRight: 4,
                    }}
                  >
                    {item.readAt ? t("message_read") : t("message_delivered")}
                  </Text>
                ) : null}
                <DmReactionChips
                  reactions={item.reactions ?? []}
                  mine={mine}
                  onToggle={(emoji) => void reactToMessage(item.id, emoji)}
                />
                </View>
              </View>
              </SwipeToReply>
              </View>
            );
          }}
        />
        {peerId ? (
          <View style={{ marginTop: 4 }}>
            {showOfferForm ? (
              <View style={{ gap: 4, marginBottom: 8 }}>
                <Muted>{t("prod_offer_request_hint")}</Muted>
                <Text
                  style={{
                    fontSize: 14,
                    fontWeight: "700",
                    color: colors.foreground,
                  }}
                >
                  {t("prod_offer_photo")}
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  {offerPhotoUrl ? (
                    <Image
                      source={{ uri: mediaUrl(offerPhotoUrl) }}
                      style={{
                        width: 64,
                        height: 64,
                        borderRadius: 8,
                        backgroundColor: colors.accentSoft,
                      }}
                    />
                  ) : null}
                  <Pressable
                    onPress={() => void pickOfferPhoto()}
                    disabled={offerPhotoUploading || offerBusy}
                    style={{ paddingVertical: 6 }}
                  >
                    {offerPhotoUploading ? (
                      <Text style={{ color: colors.accent, fontWeight: "700" }}>
                        {t("uploading")}
                      </Text>
                    ) : (
                      <Ionicons name="image-outline" size={24} color={colors.accent} />
                    )}
                  </Pressable>
                  {offerPhotoUrl ? (
                    <Pressable onPress={() => setOfferPhotoUrl("")}>
                      <Ionicons name="trash-outline" size={18} color={colors.muted} />
                    </Pressable>
                  ) : null}
                </View>
                <Field
                  label={t("prod_offer_name")}
                  value={offerName}
                  onChangeText={(v) => setOfferName(v.slice(0, 160))}
                />
                <Field
                  label={t("prod_offer_description")}
                  value={offerDescription}
                  onChangeText={(v) => setOfferDescription(v.slice(0, 2000))}
                  multiline
                />
                <Field
                  label={t("prod_offer_price")}
                  value={offerPrice}
                  onChangeText={(v) =>
                    setOfferPrice(v.replace(/[^0-9.,]/g, "").slice(0, 12))
                  }
                  keyboardType="decimal-pad"
                />
                <Button
                  label={offerBusy ? t("loading") : t("prod_offer_send")}
                  onPress={() => void sendProductOffer()}
                  disabled={offerBusy || offerPhotoUploading}
                  loading={offerBusy}
                />
              </View>
            ) : null}
            {canInvoice && showPayForm ? (
              <View style={{ gap: 4, marginBottom: 8 }}>
                <Muted>{t("svc_pay_request_hint")}</Muted>
                <Field
                  label={t("svc_pay_service_name")}
                  value={payTitle}
                  onChangeText={(v) => setPayTitle(v.slice(0, 160))}
                />
                <Field
                  label={t("svc_pay_amount")}
                  value={payAmount}
                  onChangeText={(v) =>
                    setPayAmount(v.replace(/[^0-9.,]/g, "").slice(0, 12))
                  }
                  keyboardType="decimal-pad"
                />
                <Field
                  label={t("description")}
                  value={payDescription}
                  onChangeText={(v) => setPayDescription(v.slice(0, 2000))}
                  multiline
                />
                <Text
                  style={{
                    fontSize: 14,
                    fontWeight: "700",
                    color: colors.foreground,
                    marginBottom: 6,
                  }}
                >
                  {t("svc_pay_processing_days")}
                </Text>
                <ChipRow>
                  {PROCESSING_DAYS.map((d) => (
                    <Chip
                      key={d}
                      label={`${d} ${d <= 1 ? t("svc_pay_day") : t("svc_pay_days")}`}
                      selected={payDays === d}
                      onPress={() => setPayDays(d)}
                    />
                  ))}
                </ChipRow>
                <Muted>{t("svc_pay_processing_hint")}</Muted>
                <Button
                  label={payBusy ? t("loading") : t("svc_pay_send_request")}
                  onPress={() => void sendPaymentRequest()}
                  disabled={payBusy}
                  loading={payBusy}
                />
              </View>
            ) : null}
          </View>
        ) : null}
        {replyTo && !editingId ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingTop: 8,
              paddingBottom: 4,
              borderTopWidth: 1,
              borderTopColor: colors.border,
              backgroundColor: colors.background,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "700",
                  color: colors.accent,
                }}
              >
                {t("dm_replying_to").replace(
                  "{name}",
                  replyTo.senderId === user?.id
                    ? user.displayName || "Vous"
                    : peer || ""
                )}
              </Text>
              <Text
                numberOfLines={1}
                style={{ fontSize: 12, color: colors.muted }}
              >
                {chatReplyExcerpt(replyTo.body, replyTo.attachmentUrl)}
              </Text>
            </View>
            <Pressable
              onPress={() => setReplyTo(null)}
              accessibilityLabel={t("cancel")}
              hitSlop={8}
            >
              <Ionicons name="close" size={20} color={colors.muted} />
            </Pressable>
          </View>
        ) : null}
        {editingId ? (
          <View
            style={{
              gap: 8,
              marginBottom: 8,
              padding: 10,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface2,
            }}
          >
            <Text style={{ fontWeight: "700", color: colors.foreground }}>
              {t("dm_edit")}
            </Text>
            <Field
              label=""
              value={editDraft}
              onChangeText={(v) => setEditDraft(v.slice(0, 4000))}
              multiline
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Pressable
                onPress={() => {
                  setEditingId(null);
                  setEditDraft("");
                }}
                style={{ paddingVertical: 8, paddingHorizontal: 4 }}
              >
                <Text style={{ color: colors.muted, fontWeight: "600" }}>
                  {t("cancel")}
                </Text>
              </Pressable>
              <Button
                label={editBusy ? t("loading") : t("dm_edit_save")}
                onPress={() => void saveEditMessage()}
                disabled={editBusy}
                loading={editBusy}
              />
            </View>
          </View>
        ) : (
          <ChatComposer
            draft={draft}
            onDraftChange={handleDraft}
            sending={sending}
            onSend={() => void send()}
            onAttach={() => void pickAttachments()}
            onRecorded={sendVoice}
          />
        )}
      </View>
      <Modal
        visible={Boolean(forwardMessage)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!forwardBusy) setForwardMessage(null);
        }}
      >
        <Pressable
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.4)",
            justifyContent: "center",
            padding: 24,
          }}
          onPress={() => {
            if (!forwardBusy) setForwardMessage(null);
          }}
        >
          <Pressable
            onPress={() => {}}
            style={{
              backgroundColor: colors.surface,
              borderRadius: 16,
              padding: 16,
              maxHeight: "70%",
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                marginBottom: 12,
              }}
            >
              <Text
                style={{
                  flex: 1,
                  fontSize: 16,
                  fontWeight: "700",
                  color: colors.foreground,
                }}
              >
                {t("dm_forward_title")}
              </Text>
              <Pressable
                onPress={() => {
                  if (!forwardBusy) setForwardMessage(null);
                }}
                accessibilityLabel={t("close")}
                hitSlop={8}
                disabled={forwardBusy}
              >
                <Ionicons name="close" size={22} color={colors.accent} />
              </Pressable>
            </View>
            {forwardLoading ? (
              <ActivityIndicator color={colors.accent} />
            ) : forwardThreads.length === 0 ? (
              <Muted>{t("dm_forward_empty")}</Muted>
            ) : (
              <FlatList
                data={forwardThreads}
                keyExtractor={(item) => item.id}
                style={{ maxHeight: 360 }}
                renderItem={({ item: thread }) => {
                  const name = thread.peer?.displayName || t("dm_direct_chat");
                  const src = thread.peer?.avatarUrl
                    ? mediaUrl(thread.peer.avatarUrl)
                    : "";
                  return (
                    <Pressable
                      onPress={() => void forwardTo(thread.id)}
                      disabled={forwardBusy}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 10,
                        paddingVertical: 8,
                        opacity: forwardBusy ? 0.5 : 1,
                      }}
                    >
                      {src ? (
                        <Image
                          source={{ uri: src }}
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 18,
                            backgroundColor: colors.accentSoft,
                          }}
                        />
                      ) : (
                        <View
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 18,
                            backgroundColor: colors.accentSoft,
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Text
                            style={{
                              color: colors.foreground,
                              fontWeight: "700",
                              fontSize: 14,
                            }}
                          >
                            {(name || "R").slice(0, 1).toUpperCase()}
                          </Text>
                        </View>
                      )}
                      <Text
                        numberOfLines={1}
                        style={{
                          flex: 1,
                          fontSize: 15,
                          fontWeight: "600",
                          color: colors.foreground,
                        }}
                      >
                        {name}
                      </Text>
                    </Pressable>
                  );
                }}
              />
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
    </KeyboardAvoidingView>
  );
}
