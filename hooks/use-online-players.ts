"use client";

import { supabase } from "@/lib/supabase/client";
import { useEffect, useSyncExternalStore } from "react";

export interface OnlinePlayer {
  userId: string;
  username: string;
}

export interface OnlinePlayers {
  count: number | null;
  players: OnlinePlayer[];
  error: string | null;
}

interface OnlinePresence {
  userId: string;
  username: string;
}

interface OnlinePlayersSnapshot extends OnlinePlayers {
  userId: string | null;
}

const emptyOnlinePlayers: OnlinePlayers = {
  count: null,
  players: [],
  error: null,
};
const emptySnapshot: OnlinePlayersSnapshot = {
  ...emptyOnlinePlayers,
  userId: null,
};

const listeners = new Set<() => void>();
let snapshot = emptySnapshot;
let channel: ReturnType<typeof supabase.channel> | null = null;
let identity: OnlinePresence | null = null;
let channelSubscribed = false;
let subscriberCount = 0;
let disconnectTimer: ReturnType<typeof setTimeout> | null = null;

function publish(nextSnapshot: OnlinePlayersSnapshot) {
  snapshot = nextSnapshot;
  listeners.forEach((listener) => listener());
}

function subscribeToOnlinePlayers(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getOnlinePlayersSnapshot() {
  return snapshot;
}

function getPlayersFromPresence(
  currentChannel: ReturnType<typeof supabase.channel>,
): OnlinePlayer[] {
  const players = new Map<string, OnlinePlayer>();

  for (const presences of Object.values(
    currentChannel.presenceState<OnlinePresence>(),
  )) {
    for (const presence of presences) {
      if (
        typeof presence.userId === "string" &&
        typeof presence.username === "string"
      ) {
        players.set(presence.userId, {
          userId: presence.userId,
          username: presence.username,
        });
      }
    }
  }

  return Array.from(players.values()).sort((left, right) =>
    left.username.localeCompare(right.username),
  );
}

function updateOnlinePlayers(
  currentChannel: ReturnType<typeof supabase.channel>,
) {
  if (channel !== currentChannel) {
    return;
  }

  const players = getPlayersFromPresence(currentChannel);
  publish({
    userId: identity?.userId ?? null,
    count: players.length,
    players,
    error: null,
  });
}

function trackCurrentIdentity() {
  if (!channel || !identity || !channelSubscribed) {
    return;
  }

  const currentChannel = channel;
  const currentIdentity = identity;
  void currentChannel
    .track(currentIdentity)
    .then((status) => {
      if (channel !== currentChannel) {
        return;
      }

      if (status !== "ok") {
        publish({
          ...emptyOnlinePlayers,
          userId: currentIdentity.userId,
          error: `Online presence tracking failed: ${status}`,
        });
        return;
      }

      updateOnlinePlayers(currentChannel);
    })
    .catch((caughtError: unknown) => {
      if (channel !== currentChannel) {
        return;
      }

      publish({
        ...emptyOnlinePlayers,
        userId: currentIdentity.userId,
        error:
          caughtError instanceof Error
            ? caughtError.message
            : "Online presence tracking failed.",
      });
    });
}

function startOnlinePlayersChannel() {
  const currentChannel = supabase.channel("online-players", {
    config: {
      presence: { key: crypto.randomUUID() },
    },
  });

  currentChannel
    .on("presence", { event: "sync" }, () => {
      updateOnlinePlayers(currentChannel);
    })
    .on("presence", { event: "join" }, () => {
      updateOnlinePlayers(currentChannel);
    })
    .on("presence", { event: "leave" }, () => {
      updateOnlinePlayers(currentChannel);
    });

  channel = currentChannel;
  currentChannel.subscribe((status, subscribeError) => {
    if (channel !== currentChannel) {
      return;
    }

    if (status === "SUBSCRIBED") {
      channelSubscribed = true;
      trackCurrentIdentity();
    } else if (
      status === "CHANNEL_ERROR" ||
      status === "TIMED_OUT" ||
      status === "CLOSED"
    ) {
      channelSubscribed = false;
      publish({
        ...emptyOnlinePlayers,
        userId: identity?.userId ?? null,
        error:
          subscribeError?.message ??
          "Could not connect to online player presence.",
      });
    }
  });
}

function connectToOnlinePlayers(userId: string, username: string) {
  if (disconnectTimer) {
    clearTimeout(disconnectTimer);
    disconnectTimer = null;
  }

  subscriberCount += 1;
  const identityChanged =
    !identity || identity.userId !== userId || identity.username !== username;
  identity = { userId, username };

  if (!channel) {
    startOnlinePlayersChannel();
  } else if (identityChanged) {
    trackCurrentIdentity();
  }

  return () => {
    subscriberCount -= 1;

    if (subscriberCount === 0) {
      disconnectTimer = setTimeout(() => {
        disconnectTimer = null;
        if (subscriberCount !== 0) {
          return;
        }

        const channelToRemove = channel;
        channel = null;
        channelSubscribed = false;
        identity = null;
        publish(emptySnapshot);
        if (channelToRemove) {
          void supabase.removeChannel(channelToRemove);
        }
      }, 0);
    }
  };
}

export function useOnlinePlayers(
  userId: string | null,
  username: string | null,
): OnlinePlayers {
  const onlinePlayers = useSyncExternalStore(
    subscribeToOnlinePlayers,
    getOnlinePlayersSnapshot,
    getOnlinePlayersSnapshot,
  );

  useEffect(() => {
    if (!userId || !username) {
      return;
    }

    return connectToOnlinePlayers(userId, username);
  }, [userId, username]);

  return onlinePlayers.userId === userId && userId
    ? {
        count: onlinePlayers.count,
        players: onlinePlayers.players,
        error: onlinePlayers.error,
      }
    : emptyOnlinePlayers;
}
