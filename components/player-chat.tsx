"use client";

import { useChat } from "@/hooks/use-chat";
import { PlayerStatsDialog } from "@/components/player-stats-dialog";
import { playNotificationSound } from "@/lib/sound-effects";
import type { ChatMessage } from "@/lib/supabase/types";
import { EyeOff, History, MessageCircle } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";

interface PlayerChatProps {
  isAuthenticated: boolean;
  currentUserId: string | null;
  soundEnabled: boolean;
  soundVolume: number;
}

interface GroupedGlobalMessage {
  id: string;
  user_id: string | null;
  username: string;
  kind: "global";
  body: string;
  created_at: string;
  count: number;
}

function formatMuteTime(value: string | null): string {
  if (!value) {
    return "";
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
}

function WpmMessage({ message }: { message: ChatMessage }) {
  const prefix = "[SERVER]";
  const body = message.body.startsWith(prefix)
    ? message.body.slice(prefix.length)
    : message.body;

  return (
    <p className="text-xs leading-5 text-orange-300">
      {message.body.startsWith(prefix) && (
        <span className="text-red-400">{prefix}</span>
      )}
      {body}
    </p>
  );
}

export function groupConsecutiveGlobalMessages(
  messages: readonly ChatMessage[],
): readonly GroupedGlobalMessage[] {
  const grouped: GroupedGlobalMessage[] = [];

  for (const message of messages) {
    if (message.kind !== "global") {
      continue;
    }

    const previous = grouped[grouped.length - 1];
    if (
      previous &&
      previous.user_id === message.user_id &&
      previous.body === message.body
    ) {
      previous.count += 1;
      continue;
    }

    grouped.push({
      ...message,
      kind: "global",
      count: 1,
    });
  }

  return grouped;
}

export function PlayerChat({
  isAuthenticated,
  currentUserId,
  soundEnabled,
  soundVolume,
}: PlayerChatProps) {
  const [view, setView] = useState<"history" | "global">("history");
  const [hidden, setHidden] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [chatHeight, setChatHeight] = useState(288);
  const [selectedPlayer, setSelectedPlayer] = useState<{
    userId: string;
    username: string;
  } | null>(null);
  const {
    messages,
    realtimeMessageIds,
    loading,
    error,
    moderation,
    sendMessage,
    clearModeration,
  } = useChat(isAuthenticated);
  const messageListRef = useRef<HTMLDivElement>(null);
  const seenMessageIdsRef = useRef(new Set<string>());
  const initializedMessagesRef = useRef(false);
  const resizeStartRef = useRef<{
    y: number;
    height: number;
  } | null>(null);

  const visibleMessages =
    view === "history"
      ? messages.filter((message) => message.kind === "wpm")
      : messages.filter((message) => message.kind === "global");
  const groupedGlobalMessages =
    view === "global"
      ? groupConsecutiveGlobalMessages(visibleMessages)
      : [];

  useEffect(() => {
    if (!isAuthenticated) {
      seenMessageIdsRef.current.clear();
      initializedMessagesRef.current = false;
      return;
    }

    if (loading) {
      return;
    }

    const notifyForMessage = (message: ChatMessage) => {
      if (
        message.kind === "global" &&
        message.user_id !== currentUserId &&
        soundEnabled &&
        soundVolume > 0
      ) {
        playNotificationSound(soundVolume);
      }
    };

    if (!initializedMessagesRef.current) {
      for (const message of messages) {
        seenMessageIdsRef.current.add(message.id);
        if (realtimeMessageIds.has(message.id)) {
          notifyForMessage(message);
        }
      }
      initializedMessagesRef.current = true;
      return;
    }

    for (const message of messages) {
      if (seenMessageIdsRef.current.has(message.id)) {
        continue;
      }

      seenMessageIdsRef.current.add(message.id);
      if (realtimeMessageIds.has(message.id)) {
        notifyForMessage(message);
      }
    }

    if (seenMessageIdsRef.current.size > 200) {
      seenMessageIdsRef.current = new Set(
        messages.map((message) => message.id),
      );
    }
  }, [
    currentUserId,
    isAuthenticated,
    loading,
    messages,
    realtimeMessageIds,
    soundEnabled,
    soundVolume,
  ]);

  useEffect(() => {
    const element = messageListRef.current;
    if (element) {
      element.scrollTop = element.scrollHeight;
    }
  }, [visibleMessages.length, view]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = draft.trim();

    if (!body || sending) {
      return;
    }

    setSending(true);
    clearModeration();

    try {
      await sendMessage(body);
      setDraft("");
    } catch {
      // The hook exposes the Supabase error in the panel.
    } finally {
      setSending(false);
    }
  };

  const handleResizeStart = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeStartRef.current = {
      y: event.clientY,
      height: chatHeight,
    };
  };

  const handleResizeMove = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    const resizeStart = resizeStartRef.current;
    if (!resizeStart) {
      return;
    }

    const nextHeight =
      resizeStart.height + event.clientY - resizeStart.y;
    setChatHeight(Math.max(280, Math.min(720, nextHeight)));
  };

  const handleResizeEnd = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    resizeStartRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  if (!isAuthenticated) {
    return null;
  }

  return (
    <>
      <aside
      aria-label="Player chat"
      className={`fixed left-5 top-20 z-30 w-[calc(100vw-40px)] max-w-[340px] border border-line bg-surface shadow-2xl transition-[opacity,transform] duration-300 ${
        hidden ? "chat-panel-hidden" : ""
      }`}
    >
      <div className="grid grid-cols-3 gap-px bg-line">
        <button
          type="button"
          aria-pressed={view === "history"}
          onClick={() => {
            setView("history");
            setHidden(false);
          }}
          className={`flex h-10 items-center justify-center gap-2 text-xs ${
            view === "history"
              ? "bg-surface-raised text-white"
              : "bg-surface text-muted hover:text-white"
          }`}
        >
          <History aria-hidden="true" className="size-3.5" />
          history
        </button>
        <button
          type="button"
          aria-pressed={view === "global"}
          onClick={() => {
            setView("global");
            setHidden(false);
          }}
          className={`flex h-10 items-center justify-center gap-2 text-xs ${
            view === "global"
              ? "bg-surface-raised text-white"
              : "bg-surface text-muted hover:text-white"
          }`}
        >
          <MessageCircle aria-hidden="true" className="size-3.5" />
          global
        </button>
        <button
          type="button"
          aria-pressed={hidden}
          onClick={() => setHidden((value) => !value)}
          className="flex h-10 items-center justify-center gap-2 bg-surface text-xs text-muted hover:text-white"
        >
          <EyeOff aria-hidden="true" className="size-3.5" />
          {hidden ? "show" : "hide"}
        </button>
      </div>

      <div
        aria-hidden={hidden}
        className={`chat-panel-body ${hidden ? "chat-panel-body-hidden" : ""}`}
      >
        <div
          ref={messageListRef}
          className="overflow-y-auto overflow-x-hidden border-t border-line p-4"
          style={{ height: chatHeight }}
        >
          {loading && (
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
              Loading...
            </p>
          )}

          {!loading && visibleMessages.length === 0 && (
            <p className="text-xs leading-5 text-muted">
              {view === "history"
                ? "Fast Spelling Bee words will appear here."
                : "No global messages yet."}
            </p>
          )}

          {view === "history"
            ? visibleMessages.map((message) => (
              <div
                key={message.id}
                className="mb-3 border-l border-orange-400/50 pl-3"
              >
                <WpmMessage message={message} />
              </div>
            ))
            : groupedGlobalMessages.map((message) => {
                const playerId = message.user_id;
                return (
                  <div key={message.id} className="mb-3">
                    {playerId !== null && playerId !== currentUserId ? (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedPlayer({
                            userId: playerId,
                            username: message.username,
                          })
                        }
                        className="text-xs font-medium text-orange-300 transition-colors hover:text-orange-200 hover:underline"
                      >
                        {message.username}
                      </button>
                    ) : (
                      <span className="text-xs font-medium text-orange-300">
                        {message.username}
                      </span>
                    )}
                    <p className="mt-1 break-words text-xs leading-5 text-foreground">
                      {message.body}
                      {message.count > 1 && (
                        <span className="ml-2 inline-flex whitespace-nowrap rounded-sm bg-surface-raised px-1.5 py-0.5 align-middle font-mono text-[10px] text-accent">
                          ×{message.count}
                        </span>
                      )}
                    </p>
                  </div>
                );
              })}
        </div>

        {view === "global" && (
          <form
            onSubmit={handleSubmit}
            className="border-t border-line p-3"
          >
            <div className="flex gap-2">
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                maxLength={150}
                placeholder="Message..."
                className="h-10 min-w-0 flex-1 border border-line bg-background px-3 text-xs text-white outline-none focus:border-accent"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                className="h-10 border border-line px-3 text-xs text-muted hover:text-white disabled:opacity-40"
              >
                send
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between text-[10px] text-muted">
              <span>{draft.length}/150</span>
              {moderation?.muted_until && (
                <span className="text-red-400">
                  Muted until {formatMuteTime(moderation.muted_until)}
                </span>
              )}
            </div>
            {moderation?.warning && (
              <p className="mt-2 text-[10px] text-orange-300">
                {moderation.warning_message ??
                  "Warning: please stop repeating the same message."}
              </p>
            )}
            {error && (
              <p role="alert" className="mt-2 text-[10px] text-red-400">
                {error}
              </p>
            )}
          </form>
        )}
      </div>

      <button
        type="button"
        aria-label="Resize chat"
        onPointerDown={handleResizeStart}
        onPointerMove={handleResizeMove}
        onPointerUp={handleResizeEnd}
        onPointerCancel={handleResizeEnd}
        className="chat-resize-handle"
      >
        <span aria-hidden="true" />
      </button>

      </aside>
      {selectedPlayer && (
        <PlayerStatsDialog
          userId={selectedPlayer.userId}
          username={selectedPlayer.username}
          onClose={() => setSelectedPlayer(null)}
        />
      )}
    </>
  );
}
