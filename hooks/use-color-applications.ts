"use client";

import {
  COLOR_APPLICATIONS_KEY,
  DEFAULT_COLOR_APPLICATIONS,
  parseColorApplications,
  type ColorApplications,
} from "@/lib/color-applications";
import type { FontApplicationScope } from "@/lib/font-applications";
import type { FontColorCode } from "@/lib/visual-upgrades";
import { useCallback, useSyncExternalStore } from "react";

let snapshot = DEFAULT_COLOR_APPLICATIONS;
let isReady = false;
let listeners: (() => void)[] = [];

function getSnapshot(): ColorApplications {
  if (!isReady) {
    try {
      const stored = window.localStorage.getItem(COLOR_APPLICATIONS_KEY);
      snapshot =
        stored === null
          ? DEFAULT_COLOR_APPLICATIONS
          : parseColorApplications(stored);
    } catch {
      snapshot = DEFAULT_COLOR_APPLICATIONS;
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

export function useColorApplications() {
  const applications = useSyncExternalStore(
    subscribe,
    getSnapshot,
    () => DEFAULT_COLOR_APPLICATIONS,
  );

  const setApplications = useCallback((next: ColorApplications) => {
    window.localStorage.setItem(COLOR_APPLICATIONS_KEY, JSON.stringify(next));
    snapshot = next;
    isReady = true;
    notify();
  }, []);

  const setColorApplication = useCallback(
    (
      scope:
        | FontApplicationScope
        | "all"
        | "general"
        | "background",
      colorCode: FontColorCode,
    ) => {
      const current = getSnapshot();
      const next: ColorApplications =
        scope === "all"
          ? {
              ...current,
              all: colorCode,
              general: null,
              typing: null,
              spelling: null,
              social: null,
              background: colorCode,
            }
          : scope === "background"
            ? { ...current, background: colorCode }
            : scope === "general"
              ? { ...current, all: null, general: colorCode }
              : { ...current, [scope]: colorCode };
      window.localStorage.setItem(
        COLOR_APPLICATIONS_KEY,
        JSON.stringify(next),
      );
      snapshot = next;
      isReady = true;
      notify();
    },
    [],
  );

  return { applications, setApplications, setColorApplication };
}
