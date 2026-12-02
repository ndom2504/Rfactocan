import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { sendCallBusyMessage } from "@/lib/call-quick-replies";
import { useAuth } from "@/lib/auth-context";
import {
  type ActiveCall,
  fetchCall,
  fetchInboundRinging,
  postCallAction,
} from "@/lib/calls";
import { onIncomingCallPush } from "@/lib/push";

const CallContext = createContext<{
  startOutgoing: (call: ActiveCall) => void;
} | null>(null);

function asInbound(call: ActiveCall): ActiveCall {
  return { ...call, direction: "inbound" };
}

export function CallProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [active, setActive] = useState<ActiveCall | null>(null);
  const [waiting, setWaiting] = useState<ActiveCall | null>(null);
  const activeRef = useRef<ActiveCall | null>(null);
  const waitingRef = useRef<ActiveCall | null>(null);
  activeRef.current = active;
  waitingRef.current = waiting;

  const startOutgoing = useCallback((call: ActiveCall) => {
    setActive({ ...call, direction: call.direction || "outbound" });
  }, []);

  const close = useCallback(() => {
    const queued = waitingRef.current;
    setWaiting(null);
    if (!queued) {
      setActive(null);
      return;
    }
    void (async () => {
      const fresh = await fetchCall(queued.id);
      if (fresh && fresh.status === "RINGING") {
        setActive(asInbound({ ...fresh, peer: fresh.peer || queued.peer }));
      } else {
        setActive(null);
      }
    })();
  }, []);

  const considerInbound = useCallback((incoming: ActiveCall) => {
    if (incoming.status !== "RINGING") return;
    const cur = activeRef.current;
    if (!cur) {
      setActive(asInbound(incoming));
      return;
    }
    if (incoming.id === cur.id) return;
    if (waitingRef.current?.id === incoming.id) return;
    setWaiting(asInbound(incoming));
  }, []);

  const declineWaiting = useCallback(async (message?: string) => {
    const queued = waitingRef.current;
    if (!queued) return;
    try {
      if (message && queued.threadId) {
        await sendCallBusyMessage(queued.threadId, message);
      }
      await postCallAction(queued.id, "reject");
    } finally {
      setWaiting(null);
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setActive(null);
      setWaiting(null);
      return;
    }
    let cancelled = false;
    async function poll() {
      try {
        const inbound = await fetchInboundRinging(activeRef.current?.id);
        if (cancelled) return;
        if (!inbound) {
          if (waitingRef.current) setWaiting(null);
          return;
        }
        considerInbound(inbound);
      } catch {
        /* keep polling */
      }
    }
    void poll();
    const timer = setInterval(() => void poll(), 2500);
    const stopPush = onIncomingCallPush((payload) => {
      void (async () => {
        const fromId = payload.callId
          ? await fetchCall(payload.callId)
          : await fetchInboundRinging(activeRef.current?.id);
        if (fromId) considerInbound(fromId);
      })();
    });
    return () => {
      cancelled = true;
      clearInterval(timer);
      stopPush();
    };
  }, [user, considerInbound]);

  return (
    <CallContext.Provider value={{ startOutgoing }}>
      {children}
      {active ? (
        <CallOverlayHost
          call={active}
          waitingCall={waiting}
          onUpdate={setActive}
          onClose={close}
          onDeclineWaiting={(msg) => void declineWaiting(msg)}
        />
      ) : null}
    </CallContext.Provider>
  );
}

function CallOverlayHost({
  call,
  waitingCall,
  onUpdate,
  onClose,
  onDeclineWaiting,
}: {
  call: ActiveCall;
  waitingCall?: ActiveCall | null;
  onUpdate: (call: ActiveCall) => void;
  onClose: () => void;
  onDeclineWaiting?: (message?: string) => void;
}) {
  // LiveKit stays behind require() so Expo Go can still show ringing UI.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { CallOverlay } = require("./call-overlay") as typeof import("./call-overlay");
  return (
    <CallOverlay
      call={call}
      waitingCall={waitingCall}
      onUpdate={onUpdate}
      onClose={onClose}
      onDeclineWaiting={onDeclineWaiting}
    />
  );
}

export function useCallActions() {
  const ctx = useContext(CallContext);
  if (!ctx) {
    throw new Error("useCallActions must be used within CallProvider");
  }
  return ctx;
}
