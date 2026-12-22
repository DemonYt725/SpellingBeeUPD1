"use client";

import { useSpellingBee } from "@/hooks/use-spelling-bee";
import { useRestartOnInterruption } from "@/hooks/use-restart-on-interruption";
import { getWordTimeLimitMs } from "@/lib/spelling-bee/game";
import type {
  SpellingWordInput,
  SpellingWordResult,
} from "@/hooks/use-account";
import type { SpellingPracticeWord } from "@/lib/spelling-bee/game";
import type { SpellingDifficulty } from "@/lib/spelling-bee/words";
import { playSuccessSound } from "@/lib/sound-effects";
import {
  getFontFamilyStack,
  type TypingPreferences,
} from "@/lib/typing-preferences";
import { RotateCcw } from "lucide-react";
import {
  useEffect,
  useCallback,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";

interface SpellingBeeGameProps {
  difficulty: SpellingDifficulty;
  practiceWords?: readonly SpellingPracticeWord[] | null;
  preferences: TypingPreferences;
  onSpellingWordComplete: (
    input: SpellingWordInput,
  ) => Promise<SpellingWordResult>;
}

function formatMetric(value: number): string {
  return Number.isFinite(value) ? value.toFixed(1) : "0.0";
}

function formatElapsed(milliseconds: number): string {
  return `${(Math.max(0, milliseconds) / 1000).toFixed(1)}s`;
}

export function SpellingBeeGame({
  difficulty,
  practiceWords,
  preferences,
  onSpellingWordComplete,
}: SpellingBeeGameProps) {
  const {
    state,
    stats,
    elapsedMs,
    handleCharacter,
    handleBackspace,
    handleWordBackspace,
    submit,
    advanceToNextWord,
    restart,
  } = useSpellingBee({
    difficulty,
    practiceWords: practiceWords ?? undefined,
  });
  const inputRef = useRef<HTMLInputElement>(null);
  const gameRef = useRef<HTMLDivElement>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const recordedWordRef = useRef(false);
  const playedSuccessSoundRef = useRef(false);
  const restartForInterruption = useCallback(() => {
    setSaveError(null);
    restart();
  }, [restart]);
  const resumeAfterInterruption = useRestartOnInterruption(
    gameRef,
    restartForInterruption,
  );

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (state.status !== "success") {
      recordedWordRef.current = false;
      return;
    }

    if (recordedWordRef.current) {
      return;
    }

    const result = state.wordResults[state.wordResults.length - 1];
    if (!result) {
      return;
    }

    recordedWordRef.current = true;
    void onSpellingWordComplete({
      difficulty: state.difficulty,
      challengeLength: 1,
      word: result.typed,
      wpm: result.wpm,
      elapsedMs: Math.max(1, Math.round(elapsedMs)),
    }).catch((caughtError: unknown) => {
      setSaveError(
        caughtError instanceof Error
          ? `Could not save this word: ${caughtError.message}`
          : "Could not save this word.",
      );
    });
  }, [
    elapsedMs,
    onSpellingWordComplete,
    state.difficulty,
    state.status,
    state.wordResults,
  ]);

  useEffect(() => {
    if (state.status !== "success") {
      playedSuccessSoundRef.current = false;
      return;
    }

    if (playedSuccessSoundRef.current) {
      return;
    }

    playedSuccessSoundRef.current = true;
    if (preferences.soundEffectsEnabled && preferences.soundVolume > 0) {
      playSuccessSound(preferences.soundVolume / 100);
    }
  }, [
    preferences.soundEffectsEnabled,
    preferences.soundVolume,
    state.status,
  ]);

  const handleRestart = () => {
    setSaveError(null);
    restart();
    requestAnimationFrame(() =>
      inputRef.current?.focus({ preventScroll: true }),
    );
  };

  const handleContinue = () => {
    setSaveError(null);
    advanceToNextWord();
    requestAnimationFrame(() =>
      inputRef.current?.focus({ preventScroll: true }),
    );
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();

      if (state.status === "typing") {
        setSaveError(null);
        submit();
      } else if (state.status === "correction") {
        handleContinue();
      }
      return;
    }

    if (state.status !== "typing") {
      return;
    }

    if (event.key === "Backspace") {
      event.preventDefault();
      if (event.ctrlKey) {
        handleWordBackspace();
      } else {
        handleBackspace();
      }
      return;
    }

    if (
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      event.preventDefault();
      if (/^[a-z]$/i.test(event.key)) {
        handleCharacter(event.key);
      }
    }
  };

  const handleBoardClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (
      event.target instanceof Element &&
      event.target.closest("button")
    ) {
      return;
    }

    resumeAfterInterruption();
    inputRef.current?.focus({ preventScroll: true });
  };

  const targetWord = state.targetWords[state.wordIndex];
  const timeLimitMs = getWordTimeLimitMs(state.completedWords);
  const remainingMs = Math.max(0, timeLimitMs - elapsedMs);
  const progress =
    state.status === "typing"
      ? Math.min(100, (elapsedMs / timeLimitMs) * 100)
      : 0;
  const currentWpm = formatMetric(stats.wpm);
  const lastResult = state.wordResults[state.wordResults.length - 1];

  return (
    <div
      ref={gameRef}
      className="mx-auto w-full max-w-5xl"
      onClick={handleBoardClick}
      aria-label="Spelling Bee typing challenge"
    >
      <input
        ref={inputRef}
        aria-label="Spelling Bee typing input"
        aria-describedby="spelling-bee-instructions"
        className="sr-only"
        type="text"
        value=""
        readOnly
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        onKeyDown={handleKeyDown}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        onPaste={(event) => event.preventDefault()}
        onCut={(event) => event.preventDefault()}
        onBeforeInput={(event) => event.preventDefault()}
        onDrop={(event) => event.preventDefault()}
      />

      <div className="mb-5 flex items-end justify-between">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted">
            Streak:{" "}
            <span className="text-accent">{state.completedWords}</span>
          </p>
          <p className="mt-2 font-mono text-3xl font-medium text-white">
            {state.status === "announcing"
              ? "listen"
              : state.status === "typing"
                ? `${(remainingMs / 1000).toFixed(1)}s left`
                : state.status === "success"
                  ? formatMetric(lastResult?.wpm ?? 0)
                  : "streak ended"}
          </p>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
            best streak {state.bestStreak}
          </p>
          {state.practiceWords && (
            <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-accent">
              practice mode · {state.practiceWords.length}{" "}
              {state.practiceWords.length === 1 ? "word" : "words"}
            </p>
          )}
        </div>
        <div className="flex items-center gap-6 font-mono text-sm">
          <div>
            <p className="text-[9px] uppercase tracking-[0.14em] text-muted">
              wpm
            </p>
            <p className="mt-1 text-xl text-white">{currentWpm}</p>
          </div>
          <button
            type="button"
            onClick={handleRestart}
            className="text-muted transition-colors hover:text-white"
            aria-label="Restart Spelling Bee challenge"
          >
            <RotateCcw aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>

      <div
        className="relative flex min-h-[390px] items-center justify-center overflow-hidden border border-line bg-surface"
        aria-live="polite"
      >
        {state.status === "announcing" && (
          <div className="text-center">
            <p className="font-mono text-xs uppercase tracking-[0.22em] text-muted">
              word is being pronounced
            </p>
            <div className="typing-caret mx-auto mt-6 h-9 w-px bg-accent" />
          </div>
        )}

        {state.status === "typing" && (
          <div
            className="leading-[1.6] tracking-[0.02em]"
            style={{
              fontFamily: getFontFamilyStack(preferences.fontFamily),
              fontSize: `clamp(${48 * (preferences.fontSize / 0.5)}px, ${7.5 * (preferences.fontSize / 0.5)}vw, ${60 * (preferences.fontSize / 0.5)}px)`,
            }}
          >
            {state.currentInput || (
              <span className="typing-caret inline-block h-12 w-px bg-accent" />
            )}
            {state.currentInput && (
              <span
                aria-hidden="true"
                className="typing-caret ml-1 inline-block h-12 w-px bg-accent"
              />
            )}
          </div>
        )}

        {state.status === "success" && (
          <div className="text-center">
            <p
              className="font-semibold tracking-[0.02em] text-white"
              style={{
                fontFamily: getFontFamilyStack(preferences.fontFamily),
                fontSize: `${60 * (preferences.fontSize / 0.5)}px`,
              }}
            >
              {targetWord.canonical}
            </p>
            <p className="mt-8 font-mono text-3xl text-accent">
              {formatMetric(lastResult?.wpm ?? 0)} WPM
            </p>
          </div>
        )}

        {state.status === "correction" && (
          <div className="w-full px-5 text-center sm:px-10">
            <p className="font-mono text-xl font-semibold text-white">
              Streak ended
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <div className="border border-red-500/60 bg-red-500/15 px-4 py-5 font-mono text-xl text-red-300">
                {state.currentInput || "—"}
              </div>
              <div className="border border-emerald-500/60 bg-emerald-500/15 px-4 py-5 font-mono text-xl text-emerald-300">
                {targetWord.canonical}
              </div>
            </div>
            <div className="mt-6 grid grid-cols-3 gap-px bg-line">
              {[
                ["highest WPM", formatMetric(stats.highestWpm)],
                ["average WPM", formatMetric(stats.averageWpm)],
                ["failed WPM", formatMetric(stats.failedWpm)],
              ].map(([label, value]) => (
                <div key={label} className="bg-surface p-3">
                  <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted">
                    {label}
                  </p>
                  <p className="mt-2 text-lg text-white">{value}</p>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={handleContinue}
              className="mt-6 border border-line px-5 py-3 text-xs text-muted transition-colors hover:text-white"
            >
              Next word
            </button>
          </div>
        )}

        <div className="absolute inset-x-0 bottom-0">
          <div className="flex items-end justify-between px-4 pb-2 font-mono text-xs text-muted">
            <span>
              {state.status === "typing"
                ? `${(remainingMs / 1000).toFixed(1)}s left`
                : formatElapsed(elapsedMs)}
            </span>
            <span>{state.status === "typing" ? "type + enter" : ""}</span>
          </div>
          <div className="h-px bg-line">
            <div
              className={`h-px transition-[width] duration-75 ${
                state.status === "typing" && remainingMs < 2000
                  ? "bg-red-400"
                  : "bg-accent"
              }`}
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>

      <p
        id="spelling-bee-instructions"
        className="mt-4 text-center font-mono text-[10px] uppercase tracking-[0.16em] text-muted"
      >
        {isFocused
          ? state.status === "typing"
            ? "type the word and press enter"
            : "keyboard capture active"
          : "click the board to focus"}
      </p>
      {saveError && (
        <p role="alert" className="mt-3 text-center text-xs text-red-400">
          {saveError}
        </p>
      )}
    </div>
  );
}
