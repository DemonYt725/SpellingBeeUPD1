"use client";

import { useChat } from "@/hooks/use-chat";
import { useColorApplications } from "@/hooks/use-color-applications";
import { useFontApplications } from "@/hooks/use-font-applications";
import { useGradientSettings } from "@/hooks/use-gradient-settings";
import Link from "next/link";
import { PlayerBadgeLabel } from "@/components/player-badge-label";
import { playNotificationSound } from "@/lib/sound-effects";
import type { BadgeCode, ChatMessage } from "@/lib/supabase/types";
import { getAppliedColor } from "@/lib/color-applications";
import { getAppliedFont } from "@/lib/font-applications";
import { getFontFamilyStack } from "@/lib/typing-preferences";
import {
  getFontColor,
  getGradientCss,
  getGradientForScope,
} from "@/lib/visual-upgrades";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { EyeOff, History, MessageCircle } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type CSSProperties,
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
  equipped_badge?: BadgeCode | null;
  messages: Array<{
    id: string;
    body: string;
    created_at: string;
  }>;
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

function formatMessageTime(value: string): string | null {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      });
}

function WpmMessage({ message }: { message: ChatMessage }) {
  const prefix = "[SERVER]";
  const body = message.body.startsWith(prefix)
    ? message.body.slice(prefix.length)
    : message.body;
  const sentTime = formatMessageTime(message.created_at);

  return (
    <p className="text-xs leading-5 text-orange-300">
      {message.body.startsWith(prefix) && (
        <span className="text-red-400">{prefix}</span>
      )}
      {body}
      {sentTime && (
        <time
          dateTime={message.created_at}
          className="ml-1 text-[10px] text-muted"
        >
          {sentTime}
        </time>
      )}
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
    const samePlayer =
      previous !== undefined &&
      (previous.user_id === null && message.user_id === null
        ? previous.username === message.username
        : previous.user_id !== null &&
          previous.user_id === message.user_id);

    if (previous && samePlayer) {
      previous.messages.push({
        id: message.id,
        body: message.body,
        created_at: message.created_at,
      });
      continue;
    }

    grouped.push({
      id: message.id,
      user_id: message.user_id,
      username: message.username,
      equipped_badge: message.equipped_badge,
      messages: [
        {
          id: message.id,
          body: message.body,
          created_at: message.created_at,
        },
      ],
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
  const { applications: colorApplications } = useColorApplications();
  const { applications } = useFontApplications();
  const { settings: gradientSettings } = useGradientSettings();
  const socialFont = applications.all ?? applications.social;
  const chatFontStack = socialFont
    ? getFontFamilyStack(getAppliedFont(applications, "social"))
    : undefined;
  const socialGradient = getGradientForScope(gradientSettings, "social");
  const socialColorCode = socialGradient
    ? null
    : getAppliedColor(colorApplications, "social");
  const socialColor = socialColorCode
    ? getFontColor(socialColorCode)?.hex
    : undefined;
  const isMobile = useIsMobile();
  const [view, setView] = useState<"history" | "global">("history");
  const [hiddenOverride, setHiddenOverride] = useState<boolean | null>(null);
  const hidden = hiddenOverride ?? isMobile;
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [chatHeight, setChatHeight] = useState(288);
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
      className={`social-font-scope fixed left-5 top-20 z-30 w-[calc(100vw-40px)] max-w-[340px] border border-line bg-surface shadow-2xl transition-[opacity,transform] duration-300 max-sm:bottom-16 max-sm:left-3 max-sm:top-auto max-sm:w-[calc(100vw-6rem)] max-sm:max-w-[240px] ${
        socialGradient
          ? "gradient-text-scope"
          : socialColor
            ? "color-text-scope"
            : ""
      } ${
        hidden ? "chat-panel-hidden" : ""
      }`}
      style={
        chatFontStack || socialGradient || socialColor
          ? ({
              ...(chatFontStack
                ? {
                    fontFamily: chatFontStack,
                    "--font-mono": chatFontStack,
                  }
                : {}),
              ...(socialGradient
                ? {
                    "--scope-font-gradient": getGradientCss(
                      socialGradient.colors,
                    ),
                  }
                : {}),
              ...(socialColor
                ? {
                    "--scope-font-color": socialColor,
                  }
                : {}),
            } as CSSProperties & { "--font-mono": string })
          : undefined
      }
    >
      <div className="grid grid-cols-3 gap-px bg-line">
        <button
          type="button"
          aria-pressed={view === "history"}
          onClick={() => {
            setView("history");
            setHiddenOverride(false);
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
            setHiddenOverride(false);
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
          onClick={() => setHiddenOverride(!hidden)}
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
                const firstMessage = message.messages[0];
                const sentTime = firstMessage
                  ? formatMessageTime(firstMessage.created_at)
                  : null;

                return (
                  <div key={message.id} className="mb-2">
                    <div className="flex flex-wrap items-center gap-x-2">
                      <Link
                        href={`/profile/${encodeURIComponent(message.username)}`}
                        className="text-xs font-medium text-orange-300 transition-colors hover:text-orange-200 hover:underline"
                      >
                        {message.username}
                      </Link>
                      <PlayerBadgeLabel
                        badgeCode={message.equipped_badge}
                      />
                      {sentTime && firstMessage && (
                        <time
                          dateTime={firstMessage.created_at}
                          className="text-[10px] text-muted"
                        >
                          {sentTime}
                        </time>
                      )}
                    </div>
                    <div className="mt-0.5">
                      {message.messages.map((item) => (
                        <p
                          key={item.id}
                          className="break-words text-xs leading-5 text-foreground"
                        >
                          {item.body}
                        </p>
                      ))}
                    </div>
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
    </>
  );
}
