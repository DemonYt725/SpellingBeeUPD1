"use client";

import type { ReactNode } from "react";
import {
  ChevronDown,
  Keyboard,
  Palette,
  Search,
  SlidersHorizontal,
  Volume2,
} from "lucide-react";
import { useState } from "react";
import { playButtonSound } from "@/lib/sound-effects";
import {
  CLICK_SOUNDS,
  type DeleteOnError,
  type QuickRestart,
  type StopOnError,
  type TypingPreferences,
  type WordProgression,
} from "@/lib/typing-preferences";

type SettingsCategory = "behavior" | "input" | "appearance" | "sound";

interface TypingSettingsProps {
  preferences: TypingPreferences;
  onPreferenceChange: <K extends keyof TypingPreferences>(
    key: K,
    value: TypingPreferences[K],
  ) => void;
}

interface SettingRowProps {
  title: string;
  description: string;
  children: ReactNode;
}

function SettingRow({ title, description, children }: SettingRowProps) {
  return (
    <section className="grid gap-3 border-b border-line py-4 sm:grid-cols-[minmax(0,1fr)_minmax(280px,34%)] sm:items-center sm:gap-5 sm:py-6">
      <div>
        <h3 className="font-mono text-xs lowercase text-muted">{title}</h3>
        <p className="mt-1 max-w-3xl text-xs leading-4 text-white sm:mt-2 sm:text-sm sm:leading-5">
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
    <div className="grid grid-cols-2 gap-1 bg-surface-raised p-1 sm:grid-cols-3">
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`min-h-8 px-2 text-[10px] transition-colors sm:min-h-10 sm:px-3 sm:text-xs ${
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
  preferences,
  onPreferenceChange,
}: TypingSettingsProps) {
  const [search, setSearch] = useState("");
  const [collapsedCategories, setCollapsedCategories] = useState<
    ReadonlySet<SettingsCategory>
  >(() => new Set());
  const query = search.trim().toLowerCase();
  const matches = (category: string, title: string, description: string) =>
    !query ||
    [category, title, description].some((value) =>
      value.toLowerCase().includes(query),
    );

  const showBehavior =
    matches(
      "behavior",
      "Word progression",
      "Choose whether completed words disappear immediately, fade away, or remain visible.",
    ) ||
    matches(
      "behavior",
      "Quick restart",
      "Restart the active test with a single key.",
    ) ||
    matches(
      "behavior",
      "Allow incorrect final word",
      "End a words test when the final word reaches its target length, even if it contains mistakes. Stop-on-error rules still apply.",
    );
  const showInput =
    matches(
      "input",
      "Stop on error",
      "Stop input after an incorrect character or prevent advancing past an incorrect word.",
    ) ||
    matches(
      "input",
      "Delete on error",
      "Choose how Backspace handles an incorrect character or word.",
    );
  const showAppearance =
    matches(
      "appearance",
      "Blind mode",
      "Hide incorrect-character highlighting while preserving accuracy statistics.",
    ) ||
    matches(
      "appearance",
      "Game text size",
      "Adjust word size in Typing Test and Spelling Bee.",
    ) ||
    matches(
      "appearance",
      "Website font size",
      "Scale text throughout the website. 0.3 is the default size.",
    ) ||
    matches(
      "appearance",
      "GUI size",
      "Scale interface controls on desktop and mobile. 0.5 is the normal size.",
    );
  const soundChoiceDescription =
    "Choose a click sound. Select any option to preview it.";
  const musicVolumeDescription =
    "Set the volume for the persistent YouTube music player.";
  const musicPlaylistDescription =
    "Use the compact Music control to show the YouTube playlist.";
  const soundOptions = CLICK_SOUNDS.map((value) => ({
    value,
    label: value.replaceAll("-", " "),
  }));
  const visibleSoundOptions = soundOptions.filter(
    ({ value, label }) =>
      !query ||
      matches("sound", "Play sound on click", soundChoiceDescription) ||
      `${value} ${label}`.toLowerCase().includes(query),
  );
  const showClickSounds = visibleSoundOptions.length > 0;
  const showSound =
    matches(
      "sound",
      "Sound effects",
      "Play soft sounds for button clicks, chat messages, and correctly spelled words.",
    ) ||
    matches(
      "sound",
      "Volume",
      "Set the volume for all sound effects.",
    ) ||
    matches("sound", "Music volume", musicVolumeDescription) ||
    matches("sound", "YouTube music playlist", musicPlaylistDescription) ||
    showClickSounds;
  const showMusicVolume = matches(
    "sound",
    "Music volume",
    musicVolumeDescription,
  );
  const showMusicPlaylist =
    showMusicVolume ||
    matches(
      "sound",
      "YouTube music playlist",
      musicPlaylistDescription,
    );
  const anyResults =
    showBehavior || showInput || showAppearance || showSound;

  const categories: readonly {
    value: SettingsCategory;
    label: string;
    Icon: typeof SlidersHorizontal;
  }[] = [
    { value: "behavior", label: "behavior", Icon: SlidersHorizontal },
    { value: "input", label: "input", Icon: Keyboard },
    { value: "sound", label: "sound", Icon: Volume2 },
    { value: "appearance", label: "appearance", Icon: Palette },
  ];

  const scrollToCategory = (category: SettingsCategory) => {
    setSearch("");
    setCollapsedCategories((current) => {
      const next = new Set(current);
      next.delete(category);
      return next;
    });
    window.requestAnimationFrame(() => {
      document
        .getElementById(`settings-${category}`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const toggleCategory = (category: SettingsCategory) => {
    setCollapsedCategories((current) => {
      const next = new Set(current);
      if (next.has(category)) {
        next.delete(category);
      } else {
        next.add(category);
      }
      return next;
    });
  };

  const categoryHeader = (category: SettingsCategory, label: string) => {
    const expanded = !collapsedCategories.has(category);
    return (
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={`settings-${category}-content`}
        onClick={() => toggleCategory(category)}
        className="category-toggle-button flex items-center gap-2 text-left text-2xl font-medium lowercase text-white sm:gap-3 sm:text-5xl"
      >
        <ChevronDown
          aria-hidden="true"
          className={`size-5 text-muted transition-transform duration-300 sm:size-8 ${
            expanded ? "" : "-rotate-90"
          }`}
        />
        {label}
      </button>
    );
  };

  const categoryContent = (
    category: SettingsCategory,
    children: ReactNode,
  ) => (
    <div
      id={`settings-${category}-content`}
      aria-hidden={collapsedCategories.has(category)}
      inert={collapsedCategories.has(category)}
      className={`settings-category-content ${
        collapsedCategories.has(category)
          ? "settings-category-content-collapsed"
          : ""
      }`}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );

  return (
    <main className="mx-auto w-full max-w-[1600px] px-5 pb-16 pt-8 sm:px-8 sm:pt-10">
      <h1 className="sr-only">Settings</h1>

      <nav
        aria-label="Settings categories"
        className="sticky top-0 z-20 grid grid-cols-2 gap-1 rounded-md border border-line bg-surface px-2 py-2 sm:flex sm:overflow-x-auto"
      >
        {categories.map(({ value, label, Icon }) => (
          <button
            key={value}
            type="button"
            onClick={() => scrollToCategory(value)}
            className="flex min-h-9 w-full items-center justify-center gap-2 px-2 font-mono text-[11px] lowercase text-muted transition-colors hover:bg-surface-raised hover:text-white sm:w-auto sm:shrink-0 sm:justify-start sm:px-3"
          >
            <Icon aria-hidden="true" className="size-3.5" />
            {label}
          </button>
        ))}
      </nav>

      <label className="mt-3 flex h-11 items-center gap-3 rounded-md border border-line bg-surface px-4 text-muted focus-within:border-line-strong">
        <Search aria-hidden="true" className="size-4 shrink-0" />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="search settings"
          aria-label="Search settings"
          className="h-full w-full bg-transparent font-mono text-sm text-white outline-none placeholder:text-muted"
        />
      </label>

      {!anyResults && (
        <p className="mt-8 border border-line bg-surface p-5 text-sm text-muted">
          No settings match “{search}”.
        </p>
      )}

      {showBehavior && (
        <section
          id="settings-behavior"
          aria-labelledby="settings-behavior-title"
          className="scroll-mt-24 pt-6 sm:pt-10"
        >
          <h2 id="settings-behavior-title">
            {categoryHeader("behavior", "behavior")}
          </h2>
          {categoryContent("behavior", (
            <>
          {matches(
            "behavior",
            "Word progression",
            "Choose whether completed words disappear immediately, fade away, or remain visible.",
          ) && (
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
          )}
          {matches(
            "behavior",
            "Quick restart",
            "Restart the active test with a single key.",
          ) && (
            <SettingRow
              title="Quick restart"
              description="Restart the active test with a single key."
            >
              <OptionButtons<QuickRestart>
                value={preferences.quickRestart}
                onChange={(value) => onPreferenceChange("quickRestart", value)}
                options={[
                  { value: "off", label: "Off" },
                  { value: "esc", label: "Esc" },
                  { value: "tab", label: "Tab" },
                  { value: "enter", label: "Enter" },
                ]}
              />
            </SettingRow>
          )}
          {matches(
            "behavior",
            "Allow incorrect final word",
            "End a words test when the final word reaches its target length, even if it contains mistakes. Stop-on-error rules still apply.",
          ) && (
            <SettingRow
              title="Allow incorrect final word"
              description="End a words test when the final word reaches its target length, even if it contains mistakes. Stop-on-error rules still apply."
            >
              <OptionButtons<"off" | "on">
                value={preferences.allowIncorrectLastWord ? "on" : "off"}
                onChange={(value) =>
                  onPreferenceChange(
                    "allowIncorrectLastWord",
                    value === "on",
                  )
                }
                options={[
                  { value: "off", label: "Off" },
                  { value: "on", label: "On" },
                ]}
              />
            </SettingRow>
          )}
            </>
          ))}
        </section>
      )}

      {showInput && (
        <section
          id="settings-input"
          aria-labelledby="settings-input-title"
          className="scroll-mt-24 pt-6 sm:pt-10"
        >
          <h2 id="settings-input-title">
            {categoryHeader("input", "input")}
          </h2>
          {categoryContent("input", (
            <>
          {matches(
            "input",
            "Stop on error",
            "Stop input after an incorrect character or prevent advancing past an incorrect word.",
          ) && (
            <SettingRow
              title="Stop on error"
              description="Stop input after an incorrect character or prevent advancing past an incorrect word."
            >
              <OptionButtons<StopOnError>
                value={preferences.stopOnError}
                onChange={(value) => onPreferenceChange("stopOnError", value)}
                options={[
                  { value: "off", label: "Off" },
                  { value: "word", label: "Word" },
                  { value: "letter", label: "Letter" },
                ]}
              />
            </SettingRow>
          )}
          {matches(
            "input",
            "Delete on error",
            "Choose how Backspace handles an incorrect character or word.",
          ) && (
            <SettingRow
              title="Delete on error"
              description="Choose how Backspace handles an incorrect character or word."
            >
              <OptionButtons<DeleteOnError>
                value={preferences.deleteOnError}
                onChange={(value) => onPreferenceChange("deleteOnError", value)}
                options={[
                  { value: "off", label: "Off" },
                  { value: "letter", label: "Letter" },
                  { value: "letter-hard", label: "Letter hard" },
                  { value: "word", label: "Word" },
                  { value: "word-hard", label: "Word hard" },
                ]}
              />
            </SettingRow>
          )}
            </>
          ))}
        </section>
      )}

      {showSound && (
        <section
          id="settings-sound"
          aria-labelledby="settings-sound-title"
          className="scroll-mt-24 pt-6 sm:pt-10"
        >
          <h2 id="settings-sound-title">
            {categoryHeader("sound", "sound")}
          </h2>
          {categoryContent("sound", (
            <>
          {matches(
            "sound",
            "Sound effects",
            "Play soft sounds for button clicks, chat messages, and correctly spelled words.",
          ) && (
            <SettingRow
              title="Sound effects"
              description="Play soft sounds for button clicks, chat messages, and correctly spelled words."
            >
              <OptionButtons
                value={preferences.soundEffectsEnabled ? "on" : "off"}
                onChange={(value) =>
                  onPreferenceChange("soundEffectsEnabled", value === "on")
                }
                options={[
                  { value: "off", label: "Off" },
                  { value: "on", label: "On" },
                ]}
              />
            </SettingRow>
          )}
          {matches(
            "sound",
            "Volume",
            "Set the volume for all sound effects.",
          ) && (
            <SettingRow
              title="Sound volume"
              description="Set the volume for all sound effects."
            >
              <div className="flex items-center gap-4">
                <input
                  id="sound-volume"
                  aria-label="Sound volume"
                  type="range"
                  min="0"
                  max="100"
                  step="0.1"
                  value={preferences.soundVolume}
                  onChange={(event) =>
                    onPreferenceChange("soundVolume", Number(event.target.value))
                  }
                  className="w-full accent-accent"
                />
                <output
                  htmlFor="sound-volume"
                  className="w-12 text-right font-mono text-xs text-muted"
                >
                  {preferences.soundVolume.toFixed(1)}%
                </output>
              </div>
            </SettingRow>
          )}
          {showMusicVolume && (
            <SettingRow
              title="Music volume"
              description={musicVolumeDescription}
            >
              <div className="flex items-center gap-4">
                <input
                  id="music-volume"
                  aria-label="Music volume"
                  type="range"
                  min="0"
                  max="100"
                  step="0.1"
                  value={preferences.backgroundMusicVolume}
                  onChange={(event) =>
                    onPreferenceChange(
                      "backgroundMusicVolume",
                      Number(event.target.value),
                    )
                  }
                  className="w-full accent-accent"
                />
                <output
                  htmlFor="music-volume"
                  className="w-12 text-right font-mono text-xs text-muted"
                >
                  {preferences.backgroundMusicVolume.toFixed(1)}%
                </output>
              </div>
            </SettingRow>
          )}
          {showMusicPlaylist && (
            <section className="border-b border-line py-6">
              <h3 className="font-mono text-xs lowercase text-muted">Music player</h3>
              <p className="mt-2 text-sm leading-5 text-white">
                {musicPlaylistDescription}
              </p>
            </section>
          )}
          {showClickSounds && (
            <section className="border-b border-line py-6">
              <h3 className="font-mono text-xs lowercase text-muted">
                Play sound on click
              </h3>
              <p className="mt-2 text-sm leading-5 text-white">
                {soundChoiceDescription}
              </p>
              <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {visibleSoundOptions.map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={preferences.clickSound === value}
                    aria-label={`Select ${label} click sound`}
                    onClick={() => {
                      onPreferenceChange("clickSound", value);
                      if (
                        preferences.soundEffectsEnabled &&
                        preferences.soundVolume > 0
                      ) {
                        playButtonSound(
                          preferences.soundVolume / 100,
                          value,
                        );
                      }
                    }}
                    className={`min-h-10 rounded-md px-3 text-xs capitalize transition-colors ${
                      preferences.clickSound === value
                        ? "bg-foreground text-background"
                        : "bg-surface-raised text-muted hover:text-white"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </section>
          )}
            </>
          ))}
        </section>
      )}

      {showAppearance && (
        <section
          id="settings-appearance"
          aria-labelledby="settings-appearance-title"
          className="scroll-mt-24 pt-6 sm:pt-10"
        >
          <h2 id="settings-appearance-title">
            {categoryHeader("appearance", "appearance")}
          </h2>
          {categoryContent("appearance", (
            <>
          {matches(
            "appearance",
            "Blind mode",
            "Hide incorrect-character highlighting while preserving accuracy statistics.",
          ) && (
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
          )}
          {matches(
            "appearance",
            "Website font size",
            "Scale text throughout the website. 0.3 is the default size.",
          ) && (
            <SettingRow
              title="Website font size"
              description="Scale text throughout the website. 0.3 is the default size."
            >
              <div className="flex items-center gap-4">
                <input
                  id="website-font-size"
                  aria-label="Website font size"
                  type="range"
                  min="0.1"
                  max="0.7"
                  step="0.1"
                  value={preferences.websiteFontSize}
                  onChange={(event) =>
                    onPreferenceChange(
                      "websiteFontSize",
                      Number(Number(event.target.value).toFixed(1)),
                    )
                  }
                  className="w-full accent-accent"
                />
                <output
                  htmlFor="website-font-size"
                  className="w-10 text-right font-mono text-xs text-muted"
                >
                  {preferences.websiteFontSize.toFixed(1)}
                </output>
              </div>
            </SettingRow>
          )}
          {matches(
            "appearance",
            "GUI size",
            "Scale interface controls on desktop and mobile. 0.5 is the normal size.",
          ) && (
            <SettingRow
              title="GUI size"
              description="Scale interface controls on desktop and mobile. 0.5 is the normal size."
            >
              <div className="flex items-center gap-4">
                <input
                  id="gui-size"
                  aria-label="GUI size"
                  type="range"
                  min="0.1"
                  max="1"
                  step="0.1"
                  value={preferences.guiSize}
                  onChange={(event) =>
                    onPreferenceChange(
                      "guiSize",
                      Number(Number(event.target.value).toFixed(1)),
                    )
                  }
                  className="w-full accent-accent"
                />
                <output
                  htmlFor="gui-size"
                  className="w-10 text-right font-mono text-xs text-muted"
                >
                  {preferences.guiSize.toFixed(1)}
                </output>
              </div>
            </SettingRow>
          )}
          {matches(
            "appearance",
            "Game text size",
            "Adjust word size in Typing Test and Spelling Bee.",
          ) && (
            <SettingRow
              title="Game text size"
              description="Choose a size from 0.3 to 1.2. The default 0.5 keeps the current size."
            >
              <div className="flex items-center gap-4">
                <input
                  id="game-font-size"
                  aria-label="Game text size"
                  type="range"
                  min="0.3"
                  max="1.2"
                  step="0.1"
                  value={preferences.fontSize}
                  onChange={(event) =>
                    onPreferenceChange(
                      "fontSize",
                      Number(Number(event.target.value).toFixed(1)),
                    )
                  }
                  className="w-full accent-accent"
                />
                <output
                  htmlFor="game-font-size"
                  className="w-10 text-right font-mono text-xs text-muted"
                >
                  {preferences.fontSize.toFixed(1)}
                </output>
              </div>
            </SettingRow>
          )}
            </>
          ))}
        </section>
      )}
    </main>
  );
}
