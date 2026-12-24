"use client";

import {
  DEFAULT_GRADIENT_SETTINGS,
  GRADIENT_SETTINGS_KEY,
  parseGradientSettings,
  type FontGradient,
  type GradientLoadout,
  type GradientSettings,
} from "@/lib/visual-upgrades";
import { useCallback, useSyncExternalStore } from "react";

let snapshot = DEFAULT_GRADIENT_SETTINGS;
let isReady = false;
let listeners: (() => void)[] = [];

function getSnapshot(): GradientSettings {
  if (!isReady) {
    try {
      const stored = window.localStorage.getItem(GRADIENT_SETTINGS_KEY);
      snapshot =
        stored === null
          ? DEFAULT_GRADIENT_SETTINGS
          : parseGradientSettings(stored);
    } catch (error) {
      console.error("Could not load saved gradient settings.", error);
      snapshot = DEFAULT_GRADIENT_SETTINGS;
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

function save(next: GradientSettings): void {
  window.localStorage.setItem(GRADIENT_SETTINGS_KEY, JSON.stringify(next));
  snapshot = next;
  isReady = true;
  notify();
}

export function useGradientSettings() {
  const settings = useSyncExternalStore(
    subscribe,
    getSnapshot,
    () => DEFAULT_GRADIENT_SETTINGS,
  );

  const setEnabled = useCallback((enabled: boolean) => {
    save({ ...getSnapshot(), enabled });
  }, []);

  const setGradients = useCallback((gradients: FontGradient[]) => {
    save({ ...getSnapshot(), gradients });
  }, []);

  const saveLoadout = useCallback(
    (
      index: number,
      capacity: number,
      snapshot: Omit<GradientLoadout, "name">,
    ) => {
      const current = getSnapshot();
      const loadouts = Array.from(
        { length: Math.max(capacity, current.loadouts.length) },
        (_, itemIndex) => current.loadouts[itemIndex] ?? null,
      );
      loadouts[index] = {
        name: `Loadout ${index + 1}`,
        gradients: snapshot.gradients.map((gradient) => ({
          ...gradient,
          colors: [...gradient.colors],
        })),
        ...(snapshot.colors
          ? { colors: { ...snapshot.colors } }
          : {}),
        ...(snapshot.fonts
          ? { fonts: { ...snapshot.fonts } }
          : {}),
      };
      save({ ...current, loadouts });
    },
    [],
  );

  const equipLoadout = useCallback((index: number) => {
    const loadout = getSnapshot().loadouts[index];
    if (!loadout) {
      throw new Error("This loadout has not been saved yet.");
    }
    save({
      ...getSnapshot(),
      enabled: true,
      gradients: loadout.gradients.map((gradient) => ({
        ...gradient,
        colors: [...gradient.colors],
      })),
    });
    return loadout;
  }, []);

  return {
    settings,
    setEnabled,
    setGradients,
    saveLoadout,
    equipLoadout,
  };
}
