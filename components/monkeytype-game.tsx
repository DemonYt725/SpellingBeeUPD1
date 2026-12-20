"use client";

import { MonkeytypeResults } from "@/components/monkeytype-results";
import { useMonkeytype } from "@/hooks/use-monkeytype";
import type { TypingResultInput } from "@/hooks/use-account";
import type { GameConfig } from "@/lib/monkeytype/game";
import type { TypingPreferences } from "@/lib/typing-preferences";
import { RotateCcw } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";

interface MonkeytypeGameProps {
  config: GameConfig;
  preferences: TypingPreferences;
  settingsOpen: boolean;
  chatVisible: boolean;
  onCompletionChange: (completed: boolean) => void;
  onTypingComplete: (input: TypingResultInput) => Promise<void>;
}

function formatMetric(value: number): string {
  return Number.isFinite(value) ? value.toFixed(1) : "0.0";
}

function formatCountdown(milliseconds: number): string {
  return (Math.max(0, milliseconds) / 1000).toFixed(1);
}

export function MonkeytypeGame({
  config,
  preferences,
  settingsOpen,
  chatVisible,
  onCompletionChange,
  onTypingComplete,
}: MonkeytypeGameProps) {
  const {
    state,
    stats,
    speedSamples,
    elapsedMs,
    remainingMs,
    handleCharacter,
    handleBackspace,
    handleWordBackspace,
    restart,
  } = useMonkeytype(config);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const currentWordRef = useRef<HTMLSpanElement>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const recordedCompletionRef = useRef(false);

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!settingsOpen) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [settingsOpen]);

  useEffect(() => {
    onCompletionChange(state.status === "completed");
  }, [onCompletionChange, state.status]);

  useEffect(() => {
    if (state.status !== "completed") {
      recordedCompletionRef.current = false;
      return;
    }

    if (recordedCompletionRef.current) {
      return;
    }

    recordedCompletionRef.current = true;
    void onTypingComplete({
      testMode: state.testMode,
      amount: state.amount,
      wordsTyped: state.completedWords,
      wpm: stats.wpm,
      rawWpm: stats.rawWpm,
      accuracy: stats.accuracy,
      consistency: stats.consistency,
      correctCharacters: stats.correctCharacters,
      incorrectCharacters: stats.incorrectCharacters,
      elapsedMs: Math.max(0, Math.round(elapsedMs)),
    }).catch((caughtError: unknown) => {
      setSaveError(
        caughtError instanceof Error
          ? `Could not save this test: ${caughtError.message}`
          : "Could not save this test.",
      );
    });
  }, [
    elapsedMs,
    onTypingComplete,
    state.amount,
    state.completedWords,
    state.status,
    state.testMode,
    stats,
  ]);

  useEffect(() => {
    const container = containerRef.current;
    const currentWord = currentWordRef.current;

    if (!container || !currentWord) {
      return;
    }

    const targetTop = currentWord.offsetTop - container.offsetTop;
    container.scrollTo({
      top: Math.max(0, targetTop - container.clientHeight / 2),
      behavior: "smooth",
    });
  }, [state.wordIndex]);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }

    const quickRestartKey =
      preferences.quickRestart === "esc"
        ? "Escape"
        : preferences.quickRestart === "tab"
          ? "Tab"
          : preferences.quickRestart === "enter"
            ? "Enter"
            : null;

    if (quickRestartKey && event.key === quickRestartKey) {
      event.preventDefault();
      handleRestart();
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
      event.key !== "Unidentified" &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      event.preventDefault();
      handleCharacter(event.key);
    }
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button")) {
      return;
    }
    inputRef.current?.focus({ preventScroll: true });
  };

  const handleRestart = () => {
    setSaveError(null);
    restart();
    requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
  };

  if (state.status === "completed") {
    return (
      <MonkeytypeResults
        state={state}
        stats={stats}
        speedSamples={speedSamples}
        saveError={saveError}
        onRestart={handleRestart}
        chatVisible={chatVisible}
      />
    );
  }

  const visibleStart =
    preferences.wordProgression === "notebook"
      ? 0
      : Math.max(
          0,
          state.wordIndex -
            (preferences.wordProgression === "smooth" ? 3 : 2),
        );
  const visibleEnd = Math.min(
    state.targetWords.length,
    visibleStart + 60,
  );
  const visibleWords = state.targetWords.slice(visibleStart, visibleEnd);
  const departingWordIndex =
    preferences.wordProgression === "smooth" ? state.wordIndex - 4 : -1;
  const departingWord =
    departingWordIndex >= 0
      ? state.targetWords[departingWordIndex]
      : undefined;

  return (
    <div
      className="mx-auto w-full max-w-5xl"
      onPointerDown={handlePointerDown}
      aria-label="Typing Test continuous typing challenge"
    >
      <input
        ref={inputRef}
        aria-label="Typing Test typing input"
        aria-describedby="monkeytype-instructions"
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

      <div className="mb-8 flex items-end justify-between">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted">
            {state.testMode === "time" ? "time" : "words"}
          </p>
          <p className="mt-2 font-mono text-3xl font-medium text-white">
            {state.testMode === "time"
              ? formatCountdown(remainingMs)
              : `${state.completedWords}/${state.amount}`}
          </p>
        </div>
        <div className="flex items-center gap-8 font-mono text-sm">
          <div>
            <p className="text-[9px] uppercase tracking-[0.14em] text-muted">
              wpm
            </p>
            <p className="mt-1 text-xl text-white">
              {formatMetric(stats.wpm)}
            </p>
          </div>
          <div>
            <p className="text-[9px] uppercase tracking-[0.14em] text-muted">
              acc
            </p>
            <p className="mt-1 text-xl text-white">
              {formatMetric(stats.accuracy)}%
            </p>
          </div>
          <button
            type="button"
            onClick={handleRestart}
            className="text-muted transition-colors hover:text-white"
            aria-label="Restart Typing Test"
          >
            <RotateCcw aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>

      <div
        ref={containerRef}
        className="relative max-h-[340px] overflow-y-auto pr-3"
        aria-label="Continuous typing text"
      >
        <div
          className={`font-mono leading-[1.75] tracking-[0.02em] ${{
            1: "text-xl sm:text-2xl",
            2: "text-2xl sm:text-3xl",
            3: "text-3xl sm:text-4xl",
            4: "text-4xl sm:text-5xl",
          }[preferences.fontSize]} ${{
            "geist-mono": "font-mono",
            "system-mono": "font-system-mono",
            sans: "font-sans",
            serif: "font-serif",
          }[preferences.fontFamily]}`}
        >
          {preferences.wordProgression === "smooth" && departingWord && (
            <span
              key={`departing-${state.wordIndex}-${departingWordIndex}`}
              aria-hidden="true"
              className="word-departing"
            >
              {departingWord}{" "}
            </span>
          )}
          {visibleWords.map((targetWord, visibleIndex) => {
            const wordIndex = visibleStart + visibleIndex;
            const isCurrentWord = wordIndex === state.wordIndex;
            const input =
              wordIndex < state.wordIndex
                ? state.typedWords[wordIndex] ?? ""
                : isCurrentWord
                  ? state.currentInput
                  : "";

            return (
              <span key={`${wordIndex}-${targetWord}`}>
                <span
                  ref={isCurrentWord ? currentWordRef : undefined}
                  className="inline-block whitespace-nowrap"
                >
                  {targetWord.split("").map((targetCharacter, index) => {
                  const typedCharacter = input[index];
                  const isTyped = index < input.length;
                  const isCurrent =
                    isCurrentWord && index === state.currentInput.length;
                  const isCorrect =
                    typedCharacter === targetCharacter ||
                    preferences.blindMode;

                  return (
                    <span
                      key={`${wordIndex}-${index}`}
                      className={
                        isTyped
                          ? isCorrect
                            ? "text-white"
                            : "text-red-400"
                          : isCurrent
                            ? "border-b border-accent text-muted-strong"
                            : "text-muted"
                      }
                    >
                      {isTyped ? typedCharacter : targetCharacter}
                    </span>
                  );
                  })}
                  {input.length > targetWord.length && (
                    <span className="text-red-400">
                      {input.slice(targetWord.length)}
                    </span>
                  )}
                </span>{" "}
              </span>
            );
          })}
        </div>
      </div>

      <p
        id="monkeytype-instructions"
        className="mt-8 text-center font-mono text-[10px] uppercase tracking-[0.16em] text-muted"
      >
        {isFocused
          ? "keyboard capture active"
          : "click the text to focus"}
      </p>
    </div>
  );
}
