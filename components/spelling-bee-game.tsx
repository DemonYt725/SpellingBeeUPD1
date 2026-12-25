"use client";

import { useSpellingBee } from "@/hooks/use-spelling-bee";
import { useColorApplications } from "@/hooks/use-color-applications";
import { useFontApplications } from "@/hooks/use-font-applications";
import { useGradientSettings } from "@/hooks/use-gradient-settings";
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
import { getAppliedFont } from "@/lib/font-applications";
import { getAppliedColor } from "@/lib/color-applications";
import {
  getFontColor,
  getGradientCss,
  getGradientForScope,
} from "@/lib/visual-upgrades";
import { RotateCcw } from "lucide-react";
import {
  useEffect,
  useCallback,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type CSSProperties,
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

type CoinNotice = {
  id: number;
  result: SpellingWordResult;
  isExiting: boolean;
};

export function SpellingBeeGame({
  difficulty,
  practiceWords,
  preferences,
  onSpellingWordComplete,
}: SpellingBeeGameProps) {
  const { applications: colorApplications } = useColorApplications();
  const { applications } = useFontApplications();
  const { settings: gradientSettings } = useGradientSettings();
  const activeFont = getAppliedFont(
    applications,
    "spelling",
    preferences.fontFamily,
  );
  const activeGradient = getGradientForScope(
    gradientSettings,
    "spelling",
  );
  const solidColorCode = activeGradient
    ? null
    : getAppliedColor(colorApplications, "spelling");
  const solidColor = solidColorCode
    ? getFontColor(solidColorCode)?.hex
    : undefined;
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
  const boardRef = useRef<HTMLDivElement>(null);
  const typedWordRef = useRef<HTMLDivElement>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [coinNotices, setCoinNotices] = useState<CoinNotice[]>([]);
  const coinNoticeIdRef = useRef(0);
  const recordedWordRef = useRef(false);
  const playedSuccessSoundRef = useRef(false);
  const showCoinNotice = useCallback((result: SpellingWordResult) => {
    const id = ++coinNoticeIdRef.current;
    setCoinNotices((current) => [
      ...current.map((notice) => ({ ...notice, isExiting: true })),
      { id, result, isExiting: false },
    ]);
  }, []);
  const restartForInterruption = useCallback(() => {
    setSaveError(null);
    restart();
  }, [restart]);
  const resumeAfterInterruption = useRestartOnInterruption(
    gameRef,
    restartForInterruption,
  );

  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, []);

  useEffect(() => {
    const timers = coinNotices.map((notice) =>
      window.setTimeout(() => {
        setCoinNotices((current) =>
          notice.isExiting
            ? current.filter((item) => item.id !== notice.id)
            : current.map((item) =>
                item.id === notice.id
                  ? { ...item, isExiting: true }
                  : item,
              ),
        );
      }, notice.isExiting ? 350 : 6500),
    );
    return () => timers.forEach(window.clearTimeout);
  }, [coinNotices]);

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
    })
      .then((savedResult) => {
        setSaveError(null);
        if (savedResult.base_coins > 0 || savedResult.daily_bonus > 0) {
          showCoinNotice(savedResult);
        }
      })
      .catch((caughtError: unknown) => {
        setSaveError(
          caughtError instanceof Error
            ? `Could not save this word: ${caughtError.message}`
            : "Could not save this word.",
        );
      });
  }, [
    elapsedMs,
    onSpellingWordComplete,
    showCoinNotice,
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

  const handleMobileInput = (event: ChangeEvent<HTMLInputElement>) => {
    if (state.status !== "typing") {
      return;
    }

    for (const character of event.currentTarget.value) {
      if (/^[a-z]$/i.test(character)) {
        handleCharacter(character);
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

  useEffect(() => {
    const board = boardRef.current;
    const typedWord = typedWordRef.current;
    if (!board || !typedWord || state.status !== "typing") {
      return;
    }

    const fitTypedWord = () => {
      const fontScale = preferences.fontSize / 0.5;
      const preferredSize = Math.max(
        48 * fontScale,
        Math.min(60 * fontScale, window.innerWidth * 0.075 * fontScale),
      );
      const availableWidth = Math.max(0, board.clientWidth - 32);
      typedWord.style.fontSize = `${preferredSize}px`;

      const measuredWidth = typedWord.scrollWidth;
      if (measuredWidth > availableWidth && measuredWidth > 0) {
        typedWord.style.fontSize = `${Math.max(
          10,
          (preferredSize * availableWidth * 0.96) / measuredWidth,
        )}px`;
      }
    };

    fitTypedWord();
    const observer = new ResizeObserver(fitTypedWord);
    observer.observe(board);
    return () => observer.disconnect();
  }, [
    activeFont,
    preferences.fontSize,
    state.currentInput,
    state.status,
  ]);

  return (
    <>
      {coinNotices.map(({ id, result, isExiting }) => (
        <div
          key={id}
          role="status"
          className={`coin-reward-toast pointer-events-none fixed right-0 top-20 z-[70] w-72 max-w-[calc(100vw-1rem)] border border-line bg-black/95 px-3 py-2 font-mono text-xs shadow-xl ${
            isExiting ? "coin-reward-toast-exit" : ""
          }`}
        >
          <p className="text-right text-sm font-semibold text-white">
            +{result.coins_awarded} coins
          </p>
          {[
            ["word length", `${result.word_length} letters`],
            ["typing speed", `${formatMetric(result.wpm)} WPM`],
            ["letter reward", `+${result.letter_coins} coins`],
            ["speed bonus", `+${result.speed_bonus_coins} coins`],
            ["completion bonus", `+${result.completion_bonus} coin`],
            ["base reward", `+${result.base_coins} coins`],
            ...(result.daily_bonus > 0
              ? [["first Spelling Bee of the day", `+${result.daily_bonus} coins`]]
              : []),
          ].map(([label, value], index) => (
            <div
              key={label}
              className="coin-reward-detail mt-1 flex items-center justify-between gap-4 text-white"
              style={{ animationDelay: `${350 + index * 320}ms` }}
            >
              <span className="text-muted">{label}</span>
              <span className="shrink-0">{value}</span>
            </div>
          ))}
          <p className="mt-2 text-[10px] leading-relaxed text-muted">
            Earn 1 coin per letter (max 25), 1 for completing the word, and 1
            for each 40 WPM (up to 120 WPM), then ×3. Limits: 87 per word,
            360 per minute. First test of each mode daily adds 500.
          </p>
          {result.reward_limited && (
            <p className="mt-1 text-[10px] text-amber-300">
              The 360-coins-per-minute limit reduced this reward.
            </p>
          )}
        </div>
      ))}
      <div
      ref={gameRef}
      className={`spelling-font-scope mx-auto w-full max-w-5xl ${
        activeGradient
          ? "gradient-text-scope"
          : solidColor
            ? "color-text-scope"
            : ""
      }`}
      aria-label="Spelling Bee typing challenge"
      style={
        activeGradient
          ? ({
              "--scope-font-gradient": getGradientCss(
                activeGradient.colors,
              ),
            } as CSSProperties & { "--scope-font-gradient": string })
          : solidColor
            ? ({
                "--scope-font-color": solidColor,
              } as CSSProperties & { "--scope-font-color": string })
            : undefined
      }
    >
      <input
        ref={inputRef}
        aria-label="Spelling Bee typing input"
        aria-describedby="spelling-bee-instructions"
        className="sr-only"
        type="text"
        value=""
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        onKeyDown={handleKeyDown}
        onChange={handleMobileInput}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        onPaste={(event) => event.preventDefault()}
        onCut={(event) => event.preventDefault()}
        onDrop={(event) => event.preventDefault()}
      />

      <div className="mb-3 flex items-end justify-between sm:mb-5">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted">
            Streak:{" "}
            <span className="text-accent">{state.completedWords}</span>
          </p>
          <p className="mt-1 font-mono text-2xl font-medium text-white sm:mt-2 sm:text-3xl">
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
        <div className="flex items-center gap-3 font-mono text-xs sm:gap-6 sm:text-sm">
          <div>
            <p className="text-[9px] uppercase tracking-[0.14em] text-muted">
              wpm
            </p>
            <p className="mt-1 text-lg text-white sm:text-xl">{currentWpm}</p>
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
        ref={boardRef}
        className="relative flex min-h-[220px] cursor-text items-center justify-center overflow-hidden border border-line bg-surface px-4 sm:min-h-[320px]"
        aria-live="polite"
        onClick={handleBoardClick}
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
            ref={typedWordRef}
            className="max-w-full min-w-0 whitespace-nowrap leading-none tracking-[0.02em]"
            style={{
              fontFamily: getFontFamilyStack(activeFont),
              fontSize: `clamp(${48 * (preferences.fontSize / 0.5)}px, ${7.5 * (preferences.fontSize / 0.5)}vw, ${60 * (preferences.fontSize / 0.5)}px)`,
            }}
          >
            {state.currentInput || (
              <span className="typing-caret inline-block h-[1em] w-px bg-accent" />
            )}
            {state.currentInput && (
              <span
                aria-hidden="true"
                className="typing-caret ml-1 inline-block h-[1em] w-px bg-accent"
              />
            )}
          </div>
        )}

        {state.status === "success" && (
          <div className="text-center">
            <p
              className="font-semibold tracking-[0.02em] text-white"
              style={{
                fontFamily: getFontFamilyStack(activeFont),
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
            <div className="mt-4 grid gap-2 sm:mt-6 sm:grid-cols-2 sm:gap-3">
              <div className="break-all border border-red-500/60 bg-red-500/15 px-2 py-3 font-mono text-sm text-red-300 sm:px-4 sm:py-5 sm:text-xl">
                {state.currentInput || "—"}
              </div>
              <div className="break-all border border-emerald-500/60 bg-emerald-500/15 px-2 py-3 font-mono text-sm text-emerald-300 sm:px-4 sm:py-5 sm:text-xl">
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
              className="mt-4 border border-line px-4 py-2 text-[10px] text-muted transition-colors hover:text-white sm:mt-6 sm:px-5 sm:py-3 sm:text-xs"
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
        className="mt-3 text-center font-mono text-[10px] uppercase tracking-[0.16em] text-muted sm:mt-4"
      >
        {isFocused
          ? state.status === "typing"
            ? "type the word and press enter"
            : "keyboard capture active"
          : "tap the center of the board to start typing"}
      </p>
      {saveError && (
        <p role="alert" className="mt-3 text-center text-xs text-red-400">
          {saveError}
        </p>
      )}
      </div>
    </>
  );
}
