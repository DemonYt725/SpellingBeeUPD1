"use client";

import { TypingSettings } from "@/components/typing-settings";
import { useTypingPreferences } from "@/hooks/use-typing-preferences";

export default function SettingsPage() {
  const { preferences, updatePreference } = useTypingPreferences();

  return (
    <TypingSettings
      preferences={preferences}
      onPreferenceChange={updatePreference}
    />
  );
}
