"use client";

import { TypingSettings } from "@/components/typing-settings";
import { useTypingPreferences } from "@/hooks/use-typing-preferences";
import { useRouter } from "next/navigation";

export default function SettingsPage() {
  const router = useRouter();
  const { preferences, updatePreference } = useTypingPreferences();

  return (
    <main>
      <TypingSettings
        isOpen
        preferences={preferences}
        onPreferenceChange={updatePreference}
        onClose={() => router.push("/")}
      />
    </main>
  );
}
