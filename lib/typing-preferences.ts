export type WordProgression = "teleport" | "smooth" | "notebook";
export type QuickRestart = "off" | "esc" | "tab" | "enter";
export type StopOnError = "off" | "word" | "letter";
export type DeleteOnError =
  | "off"
  | "letter"
  | "letter-hard"
  | "word"
  | "word-hard";
export type FontSize = 1 | 2 | 3 | 4;
export type FontFamily = "geist-mono" | "system-mono" | "sans" | "serif";

export interface TypingPreferences {
  wordProgression: WordProgression;
  quickRestart: QuickRestart;
  blindMode: boolean;
  stopOnError: StopOnError;
  deleteOnError: DeleteOnError;
  fontSize: FontSize;
  fontFamily: FontFamily;
  spellingDifficulty: SpellingDifficulty;
  soundEffectsEnabled: boolean;
  soundVolume: number;
}

export const DEFAULT_TYPING_PREFERENCES: TypingPreferences = {
  wordProgression: "teleport",
  quickRestart: "off",
  blindMode: false,
  stopOnError: "off",
  deleteOnError: "off",
  fontSize: 2,
  fontFamily: "geist-mono",
  spellingDifficulty: "beginner",
  soundEffectsEnabled: true,
  soundVolume: 35,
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
  const validFontSizes = [1, 2, 3, 4];
  const validFontFamilies = ["geist-mono", "system-mono", "sans", "serif"];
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
    !validFontSizes.includes(candidate.fontSize as number) ||
    !validFontFamilies.includes(String(candidate.fontFamily)) ||
    !validSpellingDifficulties.includes(
      String(candidate.spellingDifficulty),
    ) ||
    typeof soundEffectsEnabled !== "boolean" ||
    typeof soundVolume !== "number" ||
    !Number.isInteger(soundVolume) ||
    soundVolume < 0 ||
    soundVolume > 100
  ) {
    throw new Error("Invalid typing preferences");
  }

  return {
    wordProgression: candidate.wordProgression as WordProgression,
    quickRestart: candidate.quickRestart as QuickRestart,
    blindMode: candidate.blindMode,
    stopOnError: candidate.stopOnError as StopOnError,
    deleteOnError: candidate.deleteOnError as DeleteOnError,
    fontSize: candidate.fontSize as FontSize,
    fontFamily: candidate.fontFamily as FontFamily,
    spellingDifficulty:
      candidate.spellingDifficulty as SpellingDifficulty,
    soundEffectsEnabled,
    soundVolume,
  };
}
import type { SpellingDifficulty } from "@/lib/spelling-bee/words";

