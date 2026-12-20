"use client";

import {
  DEFAULT_TYPING_PREFERENCES,
  parseTypingPreferences,
  TYPING_PREFERENCES_KEY,
  type TypingPreferences,
} from "@/lib/typing-preferences";
import { useCallback, useSyncExternalStore } from "react";

interface PreferencesSnapshot {
  preferences: TypingPreferences;
  isReady: boolean;
}

const serverSnapshot: PreferencesSnapshot = {
  preferences: DEFAULT_TYPING_PREFERENCES,
  isReady: false,
};

let snapshot = serverSnapshot;
let listeners: (() => void)[] = [];

function emit(nextSnapshot: PreferencesSnapshot): void {
  snapshot = nextSnapshot;
  for (const listener of listeners) {
    listener();
  }
}

function getSnapshot(): PreferencesSnapshot {
  if (!snapshot.isReady) {
    try {
      const stored = window.localStorage.getItem(TYPING_PREFERENCES_KEY);
      snapshot = {
        preferences:
          stored === null
            ? DEFAULT_TYPING_PREFERENCES
            : parseTypingPreferences(stored),
        isReady: true,
      };
    } catch {
      snapshot = {
        preferences: DEFAULT_TYPING_PREFERENCES,
        isReady: true,
      };
    }
  }

  return snapshot;
}

function subscribe(listener: () => void): () => void {
  listeners = [...listeners, listener];

  const handleStorage = () => {
    snapshot = serverSnapshot;
    listener();
  };

  window.addEventListener("storage", handleStorage);

  return () => {
    listeners = listeners.filter((item) => item !== listener);
    window.removeEventListener("storage", handleStorage);
  };
}

export function useTypingPreferences() {
  const current = useSyncExternalStore(
    subscribe,
    getSnapshot,
    () => serverSnapshot,
  );

  const updatePreferences = useCallback(
    (nextPreferences: TypingPreferences) => {
      window.localStorage.setItem(
        TYPING_PREFERENCES_KEY,
        JSON.stringify(nextPreferences),
      );
      emit({ preferences: nextPreferences, isReady: true });
    },
    [],
  );

  const updatePreference = useCallback(
    <K extends keyof TypingPreferences>(
      key: K,
      value: TypingPreferences[K],
    ) => {
      updatePreferences({ ...current.preferences, [key]: value });
    },
    [current.preferences, updatePreferences],
  );

  return {
    preferences: current.preferences,
    updatePreference,
  };
}
