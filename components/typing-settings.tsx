"use client";

import type {
  DeleteOnError,
  FontFamily,
  FontSize,
  QuickRestart,
  StopOnError,
  TypingPreferences,
  WordProgression,
} from "@/lib/typing-preferences";
import type { SpellingDifficulty } from "@/lib/spelling-bee/words";
import { Settings2, X } from "lucide-react";
import { useEffect, useState } from "react";

type SettingsCategory =
  | "typing"
  | "behavior"
  | "appearance"
  | "spelling"
  | "sound";

interface TypingSettingsProps {
  isOpen: boolean;
  preferences: TypingPreferences;
  onPreferenceChange: <K extends keyof TypingPreferences>(
    key: K,
    value: TypingPreferences[K],
  ) => void;
  onClose: () => void;
}

interface SettingRowProps {
  title: string;
  description: string;
  children: React.ReactNode;
}

function SettingRow({ title, description, children }: SettingRowProps) {
  return (
    <section className="grid gap-5 border-b border-line py-7 sm:grid-cols-[1fr_280px] sm:items-center">
      <div>
        <h3 className="text-sm font-semibold text-white">{title}</h3>
        <p className="mt-2 max-w-xl text-xs leading-5 text-muted">
          {description}
        </p>
      </div>
      <div>{children}</div>
    </section>
  );
}

function OptionButtons<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-1 rounded-sm bg-surface-raised p-1 sm:grid-cols-3">
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`min-h-10 px-3 text-xs transition-colors ${
            value === option.value
              ? "bg-foreground text-background"
              : "text-muted hover:text-white"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function TypingSettings({
  isOpen,
  preferences,
  onPreferenceChange,
  onClose,
}: TypingSettingsProps) {
  const [category, setCategory] =
    useState<SettingsCategory>("typing");

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const categories: readonly {
    value: SettingsCategory;
    label: string;
  }[] = [
    { value: "typing", label: "Typing Test" },
    { value: "behavior", label: "Behavior" },
    { value: "appearance", label: "Appearance" },
    { value: "spelling", label: "Spelling Bee" },
    { value: "sound", label: "Sound" },
  ];

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-background"
      role="dialog"
      aria-modal="true"
      aria-labelledby="typing-settings-title"
    >
      <header className="sticky top-0 z-10 border-b border-line bg-background/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <Settings2 aria-hidden="true" className="size-4 text-accent" />
            <h2
              id="typing-settings-title"
              className="text-sm font-semibold text-white"
            >
              Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex items-center gap-2 text-xs text-muted transition-colors hover:text-white"
          >
            <span className="hidden sm:inline">close</span>
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl sm:grid-cols-[210px_1fr]">
        <aside className="border-b border-line px-5 py-5 sm:min-h-[calc(100vh-64px)] sm:border-b-0 sm:border-r sm:px-6">
          <nav aria-label="Settings categories">
            {categories.map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={category === item.value}
                onClick={() => setCategory(item.value)}
                className={`mb-1 w-full px-3 py-2 text-left text-xs transition-colors ${
                  category === item.value
                    ? "bg-surface-raised text-white"
                    : "text-muted hover:text-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </aside>

        <div className="px-5 py-8 sm:px-10 sm:py-10">
          {category === "typing" && (
            <>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
                Typing Test
              </p>
              <h3 className="mt-3 text-2xl font-semibold text-white">
                Test behavior
              </h3>

              <SettingRow
                title="Word progression"
                description="Choose whether completed words disappear immediately, fade away, or remain visible."
              >
                <OptionButtons<WordProgression>
                  value={preferences.wordProgression}
                  onChange={(value) =>
                    onPreferenceChange("wordProgression", value)
                  }
                  options={[
                    { value: "teleport", label: "Teleport" },
                    { value: "smooth", label: "Smooth" },
                    { value: "notebook", label: "Notebook" },
                  ]}
                />
              </SettingRow>

              <SettingRow
                title="Blind mode"
                description="Hide incorrect-character highlighting while preserving accuracy statistics."
              >
                <OptionButtons
                  value={preferences.blindMode ? "on" : "off"}
                  onChange={(value) =>
                    onPreferenceChange("blindMode", value === "on")
                  }
                  options={[
                    { value: "off", label: "Off" },
                    { value: "on", label: "On" },
                  ]}
                />
              </SettingRow>
            </>
          )}

          {category === "behavior" && (
            <>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
                Behavior
              </p>
              <h3 className="mt-3 text-2xl font-semibold text-white">
                Input controls
              </h3>

              <SettingRow
                title="Quick restart"
                description="Restart the active test with a single key."
              >
                <OptionButtons<QuickRestart>
                  value={preferences.quickRestart}
                  onChange={(value) =>
                    onPreferenceChange("quickRestart", value)
                  }
                  options={[
                    { value: "off", label: "Off" },
                    { value: "esc", label: "Esc" },
                    { value: "tab", label: "Tab" },
                    { value: "enter", label: "Enter" },
                  ]}
                />
              </SettingRow>

              <SettingRow
                title="Stop on error"
                description="Stop input after an incorrect character or prevent advancing past an incorrect word."
              >
                <OptionButtons<StopOnError>
                  value={preferences.stopOnError}
                  onChange={(value) =>
                    onPreferenceChange("stopOnError", value)
                  }
                  options={[
                    { value: "off", label: "Off" },
                    { value: "word", label: "Word" },
                    { value: "letter", label: "Letter" },
                  ]}
                />
              </SettingRow>

              <SettingRow
                title="Delete on error"
                description="Choose how Backspace handles an incorrect character or word."
              >
                <OptionButtons<DeleteOnError>
                  value={preferences.deleteOnError}
                  onChange={(value) =>
                    onPreferenceChange("deleteOnError", value)
                  }
                  options={[
                    { value: "off", label: "Off" },
                    { value: "letter", label: "Letter" },
                    { value: "letter-hard", label: "Letter hard" },
                    { value: "word", label: "Word" },
                    { value: "word-hard", label: "Word hard" },
                  ]}
                />
              </SettingRow>
            </>
          )}

          {category === "appearance" && (
            <>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
                Appearance
              </p>
              <h3 className="mt-3 text-2xl font-semibold text-white">
                Reading style
              </h3>

              <SettingRow
                title="Font size"
                description="Change the size of the test words."
              >
                <OptionButtons<FontSize>
                  value={preferences.fontSize}
                  onChange={(value) =>
                    onPreferenceChange("fontSize", value)
                  }
                  options={[
                    { value: 1, label: "Small" },
                    { value: 2, label: "Normal" },
                    { value: 3, label: "Large" },
                    { value: 4, label: "XL" },
                  ]}
                />
              </SettingRow>

              <SettingRow
                title="Font family"
                description="Choose the typeface used by the test."
              >
                <OptionButtons<FontFamily>
                  value={preferences.fontFamily}
                  onChange={(value) =>
                    onPreferenceChange("fontFamily", value)
                  }
                  options={[
                    { value: "geist-mono", label: "Geist Mono" },
                    { value: "system-mono", label: "System Mono" },
                    { value: "sans", label: "Sans" },
                    { value: "serif", label: "Serif" },
                  ]}
                />
              </SettingRow>
            </>
          )}

          {category === "spelling" && (
            <>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
                Spelling Bee
              </p>
              <h3 className="mt-3 text-2xl font-semibold text-white">
                Word difficulty
              </h3>

              <SettingRow
                title="Difficulty"
                description="Choose a vocabulary level for the next Spelling Bee challenge."
              >
                <OptionButtons<SpellingDifficulty>
                  value={preferences.spellingDifficulty}
                  onChange={(value) =>
                    onPreferenceChange("spellingDifficulty", value)
                  }
                  options={[
                    { value: "beginner", label: "Beginner" },
                    { value: "novice", label: "Novice" },
                    { value: "moderate", label: "Moderate" },
                    { value: "advanced", label: "Advanced" },
                    { value: "expert", label: "Expert" },
                    { value: "genius", label: "Genius" },
                    { value: "master", label: "Master" },
                  ]}
                />
              </SettingRow>
            </>
          )}

          {category === "sound" && (
            <>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
                Sound
              </p>
              <h3 className="mt-3 text-2xl font-semibold text-white">
                Sound effects
              </h3>

              <SettingRow
                title="Sound effects"
                description="Play soft sounds for button clicks, chat messages, and correctly spelled words."
              >
                <OptionButtons
                  value={preferences.soundEffectsEnabled ? "on" : "off"}
                  onChange={(value) =>
                    onPreferenceChange(
                      "soundEffectsEnabled",
                      value === "on",
                    )
                  }
                  options={[
                    { value: "off", label: "Off" },
                    { value: "on", label: "On" },
                  ]}
                />
              </SettingRow>

              <SettingRow
                title="Volume"
                description="Set the volume for button and global chat sounds."
              >
                <div className="flex items-center gap-4">
                  <input
                    id="sound-volume"
                    aria-label="Sound volume"
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    value={preferences.soundVolume}
                    onChange={(event) =>
                      onPreferenceChange(
                        "soundVolume",
                        Number(event.target.value),
                      )
                    }
                    className="w-full accent-accent"
                  />
                  <output
                    htmlFor="sound-volume"
                    className="w-12 text-right font-mono text-xs text-muted"
                  >
                    {preferences.soundVolume}%
                  </output>
                </div>
              </SettingRow>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
