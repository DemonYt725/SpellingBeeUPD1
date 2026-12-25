"use client";

import { useTypingPreferences } from "@/hooks/use-typing-preferences";
import { useEffect } from "react";

export function SiteDisplaySettings() {
  const { preferences } = useTypingPreferences();

  useEffect(() => {
    const root = document.documentElement;
    const fontScale =
      0.75 + ((preferences.websiteFontSize - 0.1) / 0.6) * 0.75;
    const guiScale = preferences.guiSize / 0.5;

    root.style.setProperty("--site-font-scale", fontScale.toFixed(3));
    root.style.setProperty("--site-gui-scale", guiScale.toFixed(3));
  }, [preferences.guiSize, preferences.websiteFontSize]);

  return null;
}
