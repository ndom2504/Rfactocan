import { api } from "@/lib/api";
import type { DictKey } from "@/lib/i18n";

export const CALL_BUSY_PRESETS: { id: string; key: DictKey }[] = [
  { id: "cant_talk", key: "call_busy_cant_talk" },
  { id: "whats_up", key: "call_busy_whats_up" },
  { id: "call_later", key: "call_busy_call_later" },
  { id: "meeting", key: "call_busy_meeting" },
  { id: "on_call", key: "call_busy_on_call" },
];

export async function sendCallBusyMessage(threadId: string, body: string) {
  const text = body.trim();
  if (!threadId || !text) return;
  await api(`/api/dm/${threadId}/messages`, {
    method: "POST",
    body: JSON.stringify({ body: text }),
  });
}
