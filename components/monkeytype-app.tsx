"use client";

import { MonkeytypeGame } from "@/components/monkeytype-game";
import { SpellingBeeGame } from "@/components/spelling-bee-game";
import { AccountGate } from "@/components/account-ui";
import { PlayerChat } from "@/components/player-chat";
import { useAccount } from "@/hooks/use-account";
import { useOnlinePlayers } from "@/hooks/use-online-players";
import { useTypingPreferences } from "@/hooks/use-typing-preferences";
import type { GameConfig, TestMode } from "@/lib/monkeytype/game";
import {
  playButtonSound,
  unlockSoundEffects,
} from "@/lib/sound-effects";
import {
  SPELLING_DIFFICULTIES,
  type SpellingDifficulty,
} from "@/lib/spelling-bee/words";
import type { SpellingPracticeWord } from "@/lib/spelling-bee/game";
import {
  clearSpellingPractice,
  getServerSpellingPracticeSnapshot,
  getSpellingPracticeSnapshot,
  SPELLING_PRACTICE_STORAGE_ERROR,
  subscribeToSpellingPractice,
} from "@/lib/spelling-bee/practice-storage";
import { BookOpen, Clock3, Hash, Type } from "lucide-react";
import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

const amounts: Record<TestMode, readonly number[]> = {
  time: [15, 30, 60],
  words: [10, 25, 50, 100],
};

type AppMode = "typing" | "spelling";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSpellingDifficulty(
  value: unknown,
): value is SpellingDifficulty {
  return SPELLING_DIFFICULTIES.some((difficulty) => difficulty === value);
}

function parsePracticeWords(
  value: string,
): readonly SpellingPracticeWord[] | null {
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed) || parsed.length === 0) {
    return null;
  }

  const practiceWords: SpellingPracticeWord[] = [];
  for (const item of parsed) {
    if (
      !isRecord(item) ||
      !isSpellingDifficulty(item.difficulty) ||
      typeof item.word !== "string"
    ) {
      return null;
    }

    const alternatives = item.word.split("/");
    if (!alternatives.every((word) => /^[a-z]+$/.test(word))) {
      return null;
    }

    practiceWords.push({
      difficulty: item.difficulty,
      word: {
        canonical: alternatives[0],
        alternatives,
      },
    });
  }

  return practiceWords;
}

export function MonkeytypeApp() {
  const [testMode, setTestMode] = useState<TestMode>("time");
  const [amount, setAmount] = useState(30);
  const [appMode, setAppMode] = useState<AppMode>("typing");
  const [typingResultsVisible, setTypingResultsVisible] =
    useState(false);
  const [practiceActionError, setPracticeActionError] =
    useState<string | null>(null);
  const { preferences, updatePreference } = useTypingPreferences();
  const account = useAccount();
  const chatVisible = Boolean(account.session && account.profile);
  const onlineUserId =
    account.session && account.profile && !account.ban
      ? account.session.user.id
      : null;
  const onlineUsername = onlineUserId ? account.profile?.username ?? null : null;
  const { count: onlineCount, error: onlineError } =
    useOnlinePlayers(onlineUserId, onlineUsername);
  const practiceStorageSnapshot = useSyncExternalStore(
    subscribeToSpellingPractice,
    getSpellingPracticeSnapshot,
    getServerSpellingPracticeSnapshot,
  );
  const practiceState = useMemo(() => {
    if (practiceStorageSnapshot === SPELLING_PRACTICE_STORAGE_ERROR) {
      return {
        words: null,
        error: "Unable to read your saved practice words.",
      };
    }

    if (!practiceStorageSnapshot) {
      return { words: null, error: null };
    }

    try {
      const words = parsePracticeWords(practiceStorageSnapshot);
      return words
        ? { words, error: null }
        : { words: null, error: "The saved practice word list is invalid." };
    } catch {
      return { words: null, error: "The saved practice word list is invalid." };
    }
  }, [practiceStorageSnapshot]);
  const practiceWords = practiceState.words;
  const practiceError = practiceActionError ?? practiceState.error;
  const displayedMode: AppMode = practiceWords ? "spelling" : appMode;

  useEffect(() => {
    if (
      !preferences.soundEffectsEnabled ||
      preferences.soundVolume === 0
    ) {
      return;
    }

    const unlock = () => unlockSoundEffects();
    const handleClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) {
        return;
      }

      const button = event.target.closest("button");
      if (!button || button.disabled) {
        return;
      }

      playButtonSound(
        preferences.soundVolume / 100,
        preferences.clickSound,
      );
    };

    document.addEventListener("pointerdown", unlock);
    document.addEventListener("keydown", unlock);
    document.addEventListener("click", handleClick);

    return () => {
      document.removeEventListener("pointerdown", unlock);
      document.removeEventListener("keydown", unlock);
      document.removeEventListener("click", handleClick);
    };
  }, [
    preferences.soundEffectsEnabled,
    preferences.soundVolume,
    preferences.clickSound,
  ]);

  const selectMode = (nextMode: TestMode) => {
    setTypingResultsVisible(false);
    setTestMode(nextMode);
    setAmount(nextMode === "time" ? 30 : 25);
  };

  const config: GameConfig =
    testMode === "time"
      ? {
          testMode,
          durationSeconds: amount,
          stopOnError: preferences.stopOnError,
          deleteOnError: preferences.deleteOnError,
          blindMode: preferences.blindMode,
          allowIncorrectLastWord: preferences.allowIncorrectLastWord,
        }
      : {
          testMode,
          wordCount: amount,
          stopOnError: preferences.stopOnError,
          deleteOnError: preferences.deleteOnError,
          blindMode: preferences.blindMode,
          allowIncorrectLastWord: preferences.allowIncorrectLastWord,
        };

  return (
    <>
      <AccountGate account={account} />
      <PlayerChat
        isAuthenticated={chatVisible}
        currentUserId={account.session?.user.id ?? null}
        soundEnabled={preferences.soundEffectsEnabled}
        soundVolume={preferences.soundVolume / 100}
      />
      <main className="flex-1">
      <div className="mx-auto w-full max-w-[1900px] px-5 pb-16 pt-10 sm:px-8 sm:pt-16 lg:px-10">
        <div className="mb-8 flex flex-col items-center gap-2">
          <div
            role="status"
            aria-live="polite"
            aria-label={
              onlineError
                ? "Online player count unavailable"
                : `${onlineCount ?? "Loading"} players online`
            }
            title={onlineError ?? undefined}
            className={`flex h-7 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[10px] ${
              onlineError
                ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
            }`}
          >
            <span
              aria-hidden="true"
              className={`size-1.5 rounded-full ${
                onlineError ? "bg-amber-400" : "bg-emerald-400"
              }`}
            />
            {onlineError ? (
              <span>unavailable</span>
            ) : onlineCount === null ? (
              <span>connecting</span>
            ) : (
              <>
                <span className="font-semibold">{onlineCount}</span>
                <span>online</span>
              </>
            )}
          </div>
          <div className="flex gap-1 rounded-sm border border-line bg-surface p-1 font-mono text-xs">
            <button
              type="button"
              aria-pressed={displayedMode === "typing"}
              onClick={() => {
                if (displayedMode !== "typing") {
                  setTypingResultsVisible(false);
                }
                try {
                  clearSpellingPractice();
                  setPracticeActionError(null);
                } catch (caughtError: unknown) {
                  setPracticeActionError(
                    caughtError instanceof Error
                      ? `Unable to clear practice words: ${caughtError.message}`
                      : "Unable to clear practice words.",
                  );
                }
                setAppMode("typing");
              }}
              className={`flex h-9 items-center gap-2 px-4 transition-colors ${
                displayedMode === "typing"
                  ? "bg-accent/10 text-accent ring-2 ring-inset ring-accent"
                  : "text-muted hover:text-white"
              }`}
            >
              <Type aria-hidden="true" className="size-3.5" />
              Typing Test
            </button>
            <button
              type="button"
              aria-pressed={displayedMode === "spelling"}
              onClick={() => {
                setTypingResultsVisible(false);
                setPracticeActionError(null);
                setAppMode("spelling");
              }}
              className={`flex h-9 items-center gap-2 px-4 transition-colors ${
                displayedMode === "spelling"
                  ? "bg-accent/10 text-accent ring-2 ring-inset ring-accent"
                  : "text-muted hover:text-white"
              }`}
            >
              <BookOpen aria-hidden="true" className="size-3.5" />
              Spelling Bee
            </button>
          </div>
        </div>

        {practiceError && (
          <p role="alert" className="mb-5 text-center text-sm text-red-400">
            {practiceError}
          </p>
        )}

        {!typingResultsVisible && (
        <div className="mb-10 flex items-center justify-center">
          <div className="flex flex-wrap items-center justify-center gap-1 rounded-sm border border-line bg-surface p-1 font-mono text-xs">
            {displayedMode === "typing" ? (
              <>
            <button
              type="button"
              aria-pressed={testMode === "time"}
              onClick={() => selectMode("time")}
              className={`flex h-9 items-center gap-2 px-4 transition-colors ${
                testMode === "time"
                  ? "bg-accent/10 text-accent ring-2 ring-inset ring-accent"
                  : "text-muted hover:text-white"
              }`}
            >
              <Clock3 aria-hidden="true" className="size-3.5" />
              time
            </button>
            <button
              type="button"
              aria-pressed={testMode === "words"}
              onClick={() => selectMode("words")}
              className={`flex h-9 items-center gap-2 px-4 transition-colors ${
                testMode === "words"
                  ? "bg-accent/10 text-accent ring-2 ring-inset ring-accent"
                  : "text-muted hover:text-white"
              }`}
            >
              <Hash aria-hidden="true" className="size-3.5" />
              words
            </button>
            <span aria-hidden="true" className="mx-2 h-5 w-px bg-line" />
            {amounts[testMode].map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={amount === value}
                onClick={() => setAmount(value)}
                className={`h-9 min-w-10 px-3 transition-colors ${
                  amount === value
                    ? "bg-accent/10 text-accent ring-2 ring-inset ring-accent"
                    : "text-muted hover:text-white"
                }`}
              >
                {value}
              </button>
            ))}
              </>
            ) : (
              <>
                {SPELLING_DIFFICULTIES.map((difficulty) => (
                  <button
                    key={difficulty}
                    type="button"
                    aria-pressed={
                      preferences.spellingDifficulty === difficulty
                    }
                    onClick={() => {
                      setTypingResultsVisible(false);
                      updatePreference(
                        "spellingDifficulty",
                        difficulty,
                      );
                    }}
                    className={`h-9 px-3 capitalize transition-colors ${
                      preferences.spellingDifficulty === difficulty
                        ? "bg-accent/10 text-accent ring-2 ring-inset ring-accent"
                        : "text-muted hover:text-white"
                    }`}
                  >
                    {difficulty}
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
        )}

        {displayedMode === "typing" ? (
          <MonkeytypeGame
            key={`${testMode}:${amount}:${preferences.stopOnError}:${preferences.deleteOnError}:${preferences.allowIncorrectLastWord}`}
            config={config}
            preferences={preferences}
            chatVisible={chatVisible}
            onCompletionChange={setTypingResultsVisible}
            onTypingStart={account.startCoinTypingSession}
            onTypingActivity={account.recordCoinTypingActivity}
            onTypingComplete={account.saveTypingResult}
          />
        ) : (
          <SpellingBeeGame
            key={`${preferences.spellingDifficulty}:${
              practiceWords
                ?.map(({ difficulty, word }) =>
                  `${difficulty}:${word.canonical}:${word.alternatives.join("/")}`,
                )
                .join(",") ?? "normal"
            }`}
            difficulty={preferences.spellingDifficulty}
            practiceWords={practiceWords}
            preferences={preferences}
            onSpellingWordComplete={account.saveSpellingWord}
          />
        )}
      </div>

      </main>
    </>
  );
}
