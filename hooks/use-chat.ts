"use client";

import { supabase } from "@/lib/supabase/client";
import type { BadgeCode, ChatMessage } from "@/lib/supabase/types";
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

interface PlayerDisplay {
  username: string;
  badgeCode: BadgeCode | null;
}

async function loadPlayerDisplay(
  userIds: readonly string[],
): Promise<Map<string, PlayerDisplay>> {
  const uniqueIds = [...new Set(userIds)];
  if (uniqueIds.length === 0) {
    return new Map();
  }

  const [profilesResult, badgesResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, username")
      .in("id", uniqueIds),
    supabase
      .from("player_badges")
      .select("user_id, badge_code")
      .eq("is_equipped", true)
      .in("user_id", uniqueIds),
  ]);

  if (profilesResult.error) {
    throw profilesResult.error;
  }
  if (badgesResult.error) {
    throw badgesResult.error;
  }

  const badgesByUserId = new Map(
    badgesResult.data.map(({ user_id, badge_code }) => [
      user_id,
      badge_code,
    ]),
  );

  return new Map(
    profilesResult.data.map(({ id, username }) => [
      id,
      { username, badgeCode: badgesByUserId.get(id) ?? null },
    ]),
  );
}

function messageFromError(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Unable to load player badges.";
}

function getUserIdFromRow(row: unknown): string | null {
  if (
    typeof row === "object" &&
    row !== null &&
    "user_id" in row &&
    typeof row.user_id === "string"
  ) {
    return row.user_id;
  }

  return null;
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
        const orderedMessages = [...(data ?? [])].reverse();
        try {
          const playerDisplay = await loadPlayerDisplay(
            orderedMessages.flatMap((message) =>
              message.user_id ? [message.user_id] : [],
            ),
          );
          if (!active) {
            return;
          }

          setMessages((current) =>
            mergeMessages(
              current,
              orderedMessages.map((message) => {
                const player = message.user_id
                  ? playerDisplay.get(message.user_id)
                  : undefined;

                return {
                  ...message,
                  username: player?.username ?? message.username,
                  equipped_badge: player?.badgeCode ?? null,
                };
              }),
            ),
          );
          setError(null);
        } catch (caughtError: unknown) {
          if (!active) {
            return;
          }

          setMessages((current) =>
            mergeMessages(current, orderedMessages),
          );
          setError(messageFromError(caughtError));
        }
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
          const userId = message.user_id;
          if (userId) {
            void loadPlayerDisplay([userId])
              .then((playerDisplay) => {
                if (!active) {
                  return;
                }

                const player = playerDisplay.get(userId);
                setMessages((current) =>
                  current.map((item) =>
                    item.id === message.id
                      ? {
                          ...item,
                          username: player?.username ?? item.username,
                          equipped_badge: player?.badgeCode ?? null,
                        }
                      : item,
                  ),
                );
              })
              .catch((caughtError: unknown) => {
                if (active) {
                  setError(messageFromError(caughtError));
                }
              });
          }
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
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "player_badges",
        },
        (payload) => {
          const userId = getUserIdFromRow(
            Object.keys(payload.new).length > 0
              ? payload.new
              : payload.old,
          );

          if (!active || !userId) {
            return;
          }

          void loadPlayerDisplay([userId])
            .then((playerDisplay) => {
              if (!active) {
                return;
              }

              const player = playerDisplay.get(userId);
              setMessages((current) =>
                current.map((message) =>
                  message.user_id === userId
                    ? {
                        ...message,
                        username: player?.username ?? message.username,
                        equipped_badge: player?.badgeCode ?? null,
                      }
                    : message,
                ),
              );
            })
            .catch((caughtError: unknown) => {
              if (active) {
                setError(messageFromError(caughtError));
              }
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
