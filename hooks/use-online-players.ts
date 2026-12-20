"use client";

import { supabase } from "@/lib/supabase/client";
import { useEffect, useState } from "react";

interface OnlinePlayers {
  count: number | null;
  error: string | null;
}

export function useOnlinePlayers(userId: string | null): OnlinePlayers {
  const [onlinePlayers, setOnlinePlayers] = useState<
    OnlinePlayers & { userId: string | null }
  >({ userId: null, count: null, error: null });

  useEffect(() => {
    if (!userId) {
      return;
    }

    let active = true;
    const updatePresence = (
      count: number | null,
      error: string | null,
    ) => {
      if (active) {
        setOnlinePlayers({ userId, count, error });
      }
    };

    const channel = supabase
      .channel("online-players", {
        config: {
          presence: { key: crypto.randomUUID() },
        },
      })
      .on("presence", { event: "sync" }, () => {
        if (active) {
          updatePresence(
            Object.keys(channel.presenceState()).length,
            null,
          );
        }
      })
      .on("presence", { event: "join" }, () => {
        if (active) {
          updatePresence(
            Object.keys(channel.presenceState()).length,
            null,
          );
        }
      })
      .on("presence", { event: "leave" }, () => {
        if (active) {
          updatePresence(
            Object.keys(channel.presenceState()).length,
            null,
          );
        }
      })
      .subscribe((status, subscribeError) => {
        if (!active) {
          return;
        }

        if (status === "SUBSCRIBED") {
          void channel
            .track({})
            .then((trackStatus) => {
              if (!active) {
                return;
              }

              if (trackStatus !== "ok") {
                updatePresence(
                  null,
                  `Online presence tracking failed: ${trackStatus}`,
                );
                return;
              }

              updatePresence(
                Object.keys(channel.presenceState()).length,
                null,
              );
            })
            .catch((caughtError: unknown) => {
              if (!active) {
                return;
              }

              updatePresence(
                null,
                caughtError instanceof Error
                  ? caughtError.message
                  : "Online presence tracking failed.",
              );
            });
        } else if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          updatePresence(
            null,
            subscribeError?.message ??
              "Could not connect to online player presence.",
          );
        }
      });

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  return onlinePlayers.userId === userId
    ? { count: onlinePlayers.count, error: onlinePlayers.error }
    : { count: null, error: null };
}
