"use client";

import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";

export interface DashChatSocketHandlers {
  onMessageNew?: (payload: { conversation?: any; message?: any }) => void;
  onMessageUpdated?: (message: any) => void;
  onMessageDeleted?: (payload: { conversationId: string; messageId: string }) => void;
  onMessageStatus?: (payload: {
    ids?: string[];
    conversationId?: string;
    status: "DELIVERED" | "READ";
  }) => void;
  onConversationDeleted?: (payload: { conversationId: string }) => void;
  onConversationsSynced?: (payload: { channel: string; accountId: string; count: number }) => void;
  onAiTyping?: (payload: { conversationId: string; typing: boolean }) => void;
  onEscalationNew?: (escalation: any) => void;
  onEscalationUpdated?: (escalation: any) => void;
  onEscalationDeleted?: (payload: { id: string }) => void;
  onAccountUpdated?: (account: any) => void;
  onAccountProfileData?: (payload: {
    accountId: string;
    firstName?: string;
    lastName?: string;
    bio?: string;
    username?: string;
    avatarUrl?: string;
    error?: string;
  }) => void;
  onAccountProfileResult?: (payload: {
    accountId: string;
    ok: boolean;
    error?: string;
  }) => void;
}

export function useDashChatSocket(
  clubId: string | number | undefined,
  enabled: boolean,
  handlers: DashChatSocketHandlers
) {
  const [connected, setConnected] = useState(false);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!enabled || !clubId) {
      setConnected(false);
      return;
    }

    let disposed = false;
    let socket: Socket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanupSocket = () => {
      if (refreshTimer) {
        clearTimeout(refreshTimer);
        refreshTimer = null;
      }
      if (socket) {
        socket.removeAllListeners();
        socket.disconnect();
        socket = null;
      }
      setConnected(false);
    };

    const connect = async () => {
      if (disposed) return;
      cleanupSocket();

      try {
        const res = await fetch(`/api/clubs/${clubId}/messenger/socket-token`, {
          method: "POST",
          cache: "no-store",
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const { token, wsUrl } = (await res.json()) as {
          token?: string;
          wsUrl?: string;
        };
        if (disposed || !token || !wsUrl) return;

        // Avoid mixed-content errors when DashAdmin is HTTPS and DashChat URL is plain HTTP
        if (
          typeof window !== "undefined" &&
          window.location.protocol === "https:" &&
          wsUrl.startsWith("http://")
        ) {
          return;
        }

        socket = io(wsUrl, {
          auth: { token },
          transports: ["websocket", "polling"],
          reconnection: true,
          reconnectionAttempts: 5,
          reconnectionDelay: 2000,
          reconnectionDelayMax: 15000,
        });

        socket.on("connect", () => {
          if (!disposed) setConnected(true);
        });

        socket.on("disconnect", () => {
          if (!disposed) setConnected(false);
        });

        socket.on("connect_error", () => {
          if (!disposed) setConnected(false);
        });

        socket.on("message:new", (p) => handlersRef.current.onMessageNew?.(p));
        socket.on("message:updated", (p) => handlersRef.current.onMessageUpdated?.(p));
        socket.on("message:deleted", (p) => handlersRef.current.onMessageDeleted?.(p));
        socket.on("message:status", (p) => handlersRef.current.onMessageStatus?.(p));
        socket.on("conversation:deleted", (p) => handlersRef.current.onConversationDeleted?.(p));
        socket.on("conversations:synced", (p) => handlersRef.current.onConversationsSynced?.(p));
        socket.on("ai:typing", (p) => handlersRef.current.onAiTyping?.(p));
        socket.on("escalation:new", (p) => handlersRef.current.onEscalationNew?.(p));
        socket.on("escalation:updated", (p) => handlersRef.current.onEscalationUpdated?.(p));
        socket.on("escalation:deleted", (p) => handlersRef.current.onEscalationDeleted?.(p));
        socket.on("account:updated", (p) => handlersRef.current.onAccountUpdated?.(p));
        socket.on("account:profile_data", (p) => handlersRef.current.onAccountProfileData?.(p));
        socket.on("account:profile_result", (p) => handlersRef.current.onAccountProfileResult?.(p));

        // Socket JWT lasts 2 hours — proactively refresh after 90 minutes
        refreshTimer = setTimeout(() => {
          if (!disposed) connect();
        }, 90 * 60 * 1000);
      } catch {
        if (!disposed) {
          setConnected(false);
          retryTimer = setTimeout(() => {
            if (!disposed) connect();
          }, 15_000);
        }
      }
    };

    connect();

    return () => {
      disposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      cleanupSocket();
    };
  }, [clubId, enabled]);

  return { connected };
}
