export type WordProgression = "teleport" | "smooth" | "notebook";
export type QuickRestart = "off" | "esc" | "tab" | "enter";
export type StopOnError = "off" | "word" | "letter";
export type DeleteOnError =
  | "off"
  | "letter"
  | "letter-hard"
  | "word"
  | "word-hard";
export type FontSize = number;
export const FONT_FAMILY_OPTIONS = [
  {
    value: "geist-mono",
    label: "Geist Mono",
    stack: "var(--font-geist-mono), monospace",
  },
  {
    value: "system-mono",
    label: "System Mono",
    stack:
      "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace",
  },
  {
    value: "courier-new",
    label: "Courier New",
    stack: "'Courier New', Courier, monospace",
  },
  {
    value: "consolas",
    label: "Consolas",
    stack: "Consolas, 'Lucida Console', monospace",
  },
  {
    value: "lucida-console",
    label: "Lucida Console",
    stack: "'Lucida Console', Monaco, monospace",
  },
  {
    value: "sans",
    label: "Arial",
    stack: "Arial, Helvetica, sans-serif",
  },
  {
    value: "system-sans",
    label: "System Sans",
    stack: "system-ui, sans-serif",
  },
  {
    value: "verdana",
    label: "Verdana",
    stack: "Verdana, sans-serif",
  },
  {
    value: "trebuchet",
    label: "Trebuchet MS",
    stack: "'Trebuchet MS', sans-serif",
  },
  {
    value: "comic-sans",
    label: "Comic Sans MS",
    stack: "'Comic Sans MS', 'Comic Sans', cursive",
  },
  {
    value: "serif",
    label: "Georgia",
    stack: "Georgia, serif",
  },
  {
    value: "times-new-roman",
    label: "Times New Roman",
    stack: "'Times New Roman', Times, serif",
  },
  {
    value: "impact",
    label: "Impact",
    stack: "Impact, sans-serif",
  },
] as const;
export type FontFamily = (typeof FONT_FAMILY_OPTIONS)[number]["value"];

export function getFontFamilyStack(fontFamily: FontFamily): string {
  return (
    FONT_FAMILY_OPTIONS.find((option) => option.value === fontFamily)?.stack ??
    FONT_FAMILY_OPTIONS[0].stack
  );
}

export const CLICK_SOUNDS = [
  "off",
  "click",
  "beep",
  "pop",
  "typewriter",
  "osu",
  "hitmarker",
  "sine",
  "sawtooth",
  "square",
  "triangle",
  "pentatonic",
  "wholetone",
  "rubber-keys",
] as const;
export type ClickSound = (typeof CLICK_SOUNDS)[number];

export interface TypingPreferences {
  wordProgression: WordProgression;
  quickRestart: QuickRestart;
  blindMode: boolean;
  stopOnError: StopOnError;
  deleteOnError: DeleteOnError;
  allowIncorrectLastWord: boolean;
  fontSize: FontSize;
  fontSizeScaleVersion: 2;
  websiteFontSize: number;
  guiSize: number;
  fontFamily: FontFamily;
  spellingDifficulty: SpellingDifficulty;
  soundEffectsEnabled: boolean;
  soundVolume: number;
  backgroundMusicVolume: number;
  clickSound: ClickSound;
}

export const DEFAULT_TYPING_PREFERENCES: TypingPreferences = {
  wordProgression: "notebook",
  quickRestart: "off",
  blindMode: false,
  stopOnError: "off",
  deleteOnError: "off",
  allowIncorrectLastWord: false,
  fontSize: 0.5,
  fontSizeScaleVersion: 2,
  websiteFontSize: 0.3,
  guiSize: 0.5,
  fontFamily: "geist-mono",
  spellingDifficulty: "beginner",
  soundEffectsEnabled: true,
  soundVolume: 35,
  backgroundMusicVolume: 18,
  clickSound: "click",
};

export const TYPING_PREFERENCES_KEY = "typing-test-preferences";

export function parseTypingPreferences(value: string): TypingPreferences {
  const parsed: unknown = JSON.parse(value);

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("wordProgression" in parsed) ||
    !("quickRestart" in parsed) ||
    !("blindMode" in parsed) ||
    !("stopOnError" in parsed) ||
    !("deleteOnError" in parsed) ||
    !("fontSize" in parsed) ||
    !("fontFamily" in parsed) ||
    !("spellingDifficulty" in parsed)
  ) {
    throw new Error("Invalid typing preferences");
  }

  const candidate = parsed as Record<string, unknown>;
  const soundEffectsEnabled =
    candidate.soundEffectsEnabled === undefined
      ? DEFAULT_TYPING_PREFERENCES.soundEffectsEnabled
      : candidate.soundEffectsEnabled;
  const soundVolume =
    candidate.soundVolume === undefined
      ? DEFAULT_TYPING_PREFERENCES.soundVolume
      : candidate.soundVolume;
  const backgroundMusicVolume =
    candidate.backgroundMusicVolume === undefined
      ? DEFAULT_TYPING_PREFERENCES.backgroundMusicVolume
      : candidate.backgroundMusicVolume;
  const validClickSounds: readonly string[] = CLICK_SOUNDS;
  const clickSound =
    typeof candidate.clickSound === "string" &&
    validClickSounds.includes(candidate.clickSound)
      ? candidate.clickSound
      : DEFAULT_TYPING_PREFERENCES.clickSound;
  const allowIncorrectLastWord =
    candidate.allowIncorrectLastWord === undefined
      ? DEFAULT_TYPING_PREFERENCES.allowIncorrectLastWord
      : candidate.allowIncorrectLastWord;
  const websiteFontSize =
    candidate.websiteFontSize === undefined
      ? DEFAULT_TYPING_PREFERENCES.websiteFontSize
      : candidate.websiteFontSize;
  const guiSize =
    candidate.guiSize === undefined
      ? DEFAULT_TYPING_PREFERENCES.guiSize
      : candidate.guiSize;
  const validProgressions = ["teleport", "smooth", "notebook"];
  const validQuickRestart = ["off", "esc", "tab", "enter"];
  const validStopOnError = ["off", "word", "letter"];
  const validDeleteOnError = [
    "off",
    "letter",
    "letter-hard",
    "word",
    "word-hard",
  ];
  const validFontFamilies: readonly string[] = FONT_FAMILY_OPTIONS.map(
    ({ value }) => value,
  );
  const legacyFontSizes: Record<number, number> = {
    1: 0.4,
    2: 0.5,
    3: 0.8,
    4: 1.2,
  };
  const fontSize =
    candidate.fontSizeScaleVersion === 2
      ? candidate.fontSize
      : typeof candidate.fontSize === "number"
        ? legacyFontSizes[candidate.fontSize]
        : undefined;
  const validSpellingDifficulties = [
    "beginner",
    "novice",
    "moderate",
    "advanced",
    "expert",
    "genius",
    "master",
  ];
  if (
    !validProgressions.includes(String(candidate.wordProgression)) ||
    !validQuickRestart.includes(String(candidate.quickRestart)) ||
    typeof candidate.blindMode !== "boolean" ||
    !validStopOnError.includes(String(candidate.stopOnError)) ||
    !validDeleteOnError.includes(String(candidate.deleteOnError)) ||
    typeof allowIncorrectLastWord !== "boolean" ||
    typeof websiteFontSize !== "number" ||
    !Number.isFinite(websiteFontSize) ||
    websiteFontSize < 0.1 ||
    websiteFontSize > 0.7 ||
    typeof guiSize !== "number" ||
    !Number.isFinite(guiSize) ||
    guiSize < 0.1 ||
    guiSize > 1 ||
    typeof fontSize !== "number" ||
    !Number.isFinite(fontSize) ||
    fontSize < 0.3 ||
    fontSize > 1.2 ||
    !validFontFamilies.includes(String(candidate.fontFamily)) ||
    !validSpellingDifficulties.includes(
      String(candidate.spellingDifficulty),
    ) ||
    typeof soundEffectsEnabled !== "boolean" ||
    typeof soundVolume !== "number" ||
    !Number.isFinite(soundVolume) ||
    soundVolume < 0 ||
    soundVolume > 100 ||
    typeof backgroundMusicVolume !== "number" ||
    !Number.isFinite(backgroundMusicVolume) ||
    backgroundMusicVolume < 0 ||
    backgroundMusicVolume > 100
  ) {
    throw new Error("Invalid typing preferences");
  }

  return {
    wordProgression: candidate.wordProgression as WordProgression,
    quickRestart: candidate.quickRestart as QuickRestart,
    blindMode: candidate.blindMode,
    stopOnError: candidate.stopOnError as StopOnError,
    deleteOnError: candidate.deleteOnError as DeleteOnError,
    allowIncorrectLastWord,
    fontSize,
    fontSizeScaleVersion: 2,
    websiteFontSize,
    guiSize,
    fontFamily: candidate.fontFamily as FontFamily,
    spellingDifficulty:
      candidate.spellingDifficulty as SpellingDifficulty,
    soundEffectsEnabled,
    soundVolume,
    backgroundMusicVolume,
    clickSound: clickSound as ClickSound,
  };
}
import type { SpellingDifficulty } from "@/lib/spelling-bee/words";

