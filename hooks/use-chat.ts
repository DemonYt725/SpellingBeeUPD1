"use client";

import { supabase } from "@/lib/supabase/client";
import type { ChatMessage } from "@/lib/supabase/types";
import {
  useCallback,
  useEffect,
  useState,
} from "react";

export interface ChatModerationResult {
  sent: boolean;
  warning: boolean;
  warning_message: string | null;
  muted_until: string | null;
}

function mergeMessages(
  existing: readonly ChatMessage[],
  incoming: readonly ChatMessage[],
): ChatMessage[] {
  const messagesById = new Map<string, ChatMessage>();
  for (const message of existing) {
    messagesById.set(message.id, message);
  }
  for (const message of incoming) {
    messagesById.set(message.id, message);
  }

  return [...messagesById.values()]
    .sort((left, right) =>
      left.created_at.localeCompare(right.created_at),
    )
    .slice(-200);
}

export function useChat(isAuthenticated: boolean) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [realtimeMessageIds, setRealtimeMessageIds] =
    useState<ReadonlySet<string>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [moderation, setModeration] =
    useState<ChatModerationResult | null>(null);

  useEffect(() => {
    if (!isAuthenticated) {
      const frame = window.requestAnimationFrame(() => {
        setMessages([]);
        setRealtimeMessageIds(new Set());
        setLoading(false);
      });

      return () => window.cancelAnimationFrame(frame);
    }

    let active = true;

    const loadMessages = async () => {
      setLoading(true);

      const { data, error: loadError } = await supabase
        .from("chat_messages")
        .select("id, user_id, username, kind, body, created_at")
        .in("kind", ["global", "wpm"])
        .order("created_at", { ascending: false })
        .limit(200);

      if (!active) {
        return;
      }

      if (loadError) {
        setError(loadError.message);
      } else {
        setMessages((current) =>
          mergeMessages(current, [...(data ?? [])].reverse()),
        );
        setError(null);
      }

      setLoading(false);
    };

    void loadMessages();

    const channel = supabase
      .channel("chat-messages")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_messages",
        },
        (payload) => {
          if (!active) {
            return;
          }

          const message = payload.new as ChatMessage;
          setMessages((current) => mergeMessages(current, [message]));
          setRealtimeMessageIds((current) => {
            const next = new Set(current);
            next.add(message.id);
            if (next.size > 200) {
              const oldestId = next.values().next().value;
              if (oldestId !== undefined) {
                next.delete(oldestId);
              }
            }
            return next;
          });
        },
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [isAuthenticated]);

  const sendMessage = useCallback(
    async (body: string) => {
      setError(null);

      const { data, error: sendError } =
        await supabase.schema("public").rpc(
          "send_global_chat_message",
          { p_body: body },
        );

      if (sendError) {
        setError(sendError.message);
        throw sendError;
      }

      const result = data as unknown as ChatModerationResult;
      setModeration(result);
      return result;
    },
    [],
  );

  const clearModeration = useCallback(() => {
    setModeration(null);
  }, []);

  return {
    messages,
    realtimeMessageIds,
    loading,
    error,
    moderation,
    sendMessage,
    clearModeration,
  };
}
