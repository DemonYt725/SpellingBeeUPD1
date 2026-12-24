"use client";

import {
  DEFAULT_FONT_APPLICATIONS,
  FONT_APPLICATIONS_KEY,
  parseFontApplications,
  type FontApplications,
  type FontApplicationScope,
} from "@/lib/font-applications";
import type { FontFamily } from "@/lib/typing-preferences";
import { useCallback, useSyncExternalStore } from "react";

let snapshot = DEFAULT_FONT_APPLICATIONS;
let isReady = false;
let listeners: (() => void)[] = [];

function getSnapshot(): FontApplications {
  if (!isReady) {
    try {
      const stored = window.localStorage.getItem(FONT_APPLICATIONS_KEY);
      snapshot =
        stored === null
          ? DEFAULT_FONT_APPLICATIONS
          : parseFontApplications(stored);
    } catch {
      snapshot = DEFAULT_FONT_APPLICATIONS;
    }
    isReady = true;
  }
  return snapshot;
}

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners = [...listeners, listener];
  const handleStorage = () => {
    isReady = false;
    notify();
  };
  window.addEventListener("storage", handleStorage);
  return () => {
    listeners = listeners.filter((item) => item !== listener);
    window.removeEventListener("storage", handleStorage);
  };
}

export function useFontApplications() {
  const applications = useSyncExternalStore(
    subscribe,
    getSnapshot,
    () => DEFAULT_FONT_APPLICATIONS,
  );

  const setApplications = useCallback((next: FontApplications) => {
    window.localStorage.setItem(FONT_APPLICATIONS_KEY, JSON.stringify(next));
    snapshot = next;
    isReady = true;
    notify();
  }, []);

  const setFontApplication = useCallback(
    (scope: FontApplicationScope | "all", fontFamily: FontFamily) => {
      const current = getSnapshot();
      const next: FontApplications =
        scope === "all"
          ? { all: fontFamily, typing: null, spelling: null, social: null }
          : { ...current, all: null, [scope]: fontFamily };
      window.localStorage.setItem(
        FONT_APPLICATIONS_KEY,
        JSON.stringify(next),
      );
      snapshot = next;
      isReady = true;
      notify();
    },
    [],
  );

  return { applications, setApplications, setFontApplication };
}
