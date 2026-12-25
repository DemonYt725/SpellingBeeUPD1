"use client";

import { MonkeytypeResults } from "@/components/monkeytype-results";
import { useMonkeytype } from "@/hooks/use-monkeytype";
import { useColorApplications } from "@/hooks/use-color-applications";
import { useFontApplications } from "@/hooks/use-font-applications";
import { useGradientSettings } from "@/hooks/use-gradient-settings";
import { useRestartOnInterruption } from "@/hooks/use-restart-on-interruption";
import type {
  TypingResultInput,
  TypingResultSaveResult,
} from "@/hooks/use-account";
import {
  countCorrectlyTypedWords,
  type GameConfig,
} from "@/lib/monkeytype/game";
import { playButtonSound } from "@/lib/sound-effects";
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

interface MonkeytypeGameProps {
  config: GameConfig;
  preferences: TypingPreferences;
  chatVisible: boolean;
  onCompletionChange: (completed: boolean) => void;
  onTypingStart: (
    testMode: TypingResultInput["testMode"],
    amount: number,
  ) => Promise<string | null>;
  onTypingActivity: (
    sessionId: string,
    activityCount: number,
  ) => Promise<void>;
  onTypingComplete: (
    input: TypingResultInput,
  ) => Promise<TypingResultSaveResult>;
}

type CoinNotice = {
  coinsAwarded: number;
  error: string | null;
  breakdown: TypingResultSaveResult["coinBreakdown"];
};

function formatMetric(value: number): string {
  return Number.isFinite(value) ? value.toFixed(1) : "0.0";
}

function formatCountdown(milliseconds: number): string {
  return (Math.max(0, milliseconds) / 1000).toFixed(1);
}

function formatCoinMultiplier(value: number): string {
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 3,
  }).format(value);
}

function CoinRewardToast({
  notice,
  onDismiss,
}: {
  notice: CoinNotice;
  onDismiss: () => void;
}) {
  const [isExiting, setIsExiting] = useState(false);
  const breakdown = notice.breakdown;
  const details = breakdown
    ? [
        {
          label: "active typing",
          value: `${breakdown.activeSeconds.toFixed(1)}s`,
        },
        {
          label: "accuracy",
          value: `${breakdown.accuracy.toFixed(1)}%`,
        },
        {
          label: "coin multiplier",
          value: `×${formatCoinMultiplier(breakdown.multiplier)}`,
        },
        {
          label: "base reward",
          value: `+${breakdown.baseCoins}`,
        },
        ...(breakdown.perfectBonus > 0
          ? [
              {
                label: "perfect accuracy bonus",
                value: `+${breakdown.perfectBonus}`,
              },
            ]
          : []),
        ...(breakdown.dailyBonus > 0
            ? [
                {
                  label: "first test of the day",
                  value: `+${breakdown.dailyBonus}`,
                },
              ]
            : []),
      ]
    : [];

  useEffect(() => {
    const exitDelay =
      notice.coinsAwarded > 0 ? 450 + details.length * 320 + 900 : 6000;
    const exitTimer = window.setTimeout(
      () => setIsExiting(true),
      exitDelay,
    );
    const dismissTimer = window.setTimeout(onDismiss, exitDelay + 350);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(dismissTimer);
    };
  }, [details.length, notice.coinsAwarded, onDismiss]);

  return (
    <div
      role="status"
      className={`coin-reward-toast pointer-events-none fixed right-0 top-20 z-[70] w-64 max-w-[calc(100vw-1rem)] border border-line bg-black/95 px-3 py-2 font-mono text-xs shadow-xl ${
        isExiting ? "coin-reward-toast-exit" : ""
      }`}
    >
      {notice.coinsAwarded > 0 && (
        <p className="text-right text-sm font-semibold text-white">
          +{notice.coinsAwarded} coins
        </p>
      )}
      {details.map((detail, index) => (
        <div
          key={detail.label}
          className="coin-reward-detail mt-1 flex items-center justify-between gap-4 text-white"
          style={{ animationDelay: `${350 + index * 320}ms` }}
        >
          <span className="text-muted">{detail.label}</span>
          <span className="shrink-0">{detail.value}</span>
        </div>
      ))}
      {notice.error && <p className="text-red-300">{notice.error}</p>}
    </div>
  );
}

export function MonkeytypeGame({
  config,
  preferences,
  chatVisible,
  onCompletionChange,
  onTypingStart,
  onTypingActivity,
  onTypingComplete,
}: MonkeytypeGameProps) {
  const { applications: colorApplications } = useColorApplications();
  const { applications } = useFontApplications();
  const { settings: gradientSettings } = useGradientSettings();
  const activeFont = getAppliedFont(
    applications,
    "typing",
    preferences.fontFamily,
  );
  const activeGradient = getGradientForScope(
    gradientSettings,
    "typing",
  );
  const solidColorCode = activeGradient
    ? null
    : getAppliedColor(colorApplications, "typing");
  const solidColor = solidColorCode
    ? getFontColor(solidColorCode)?.hex
    : undefined;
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
  const gameRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const currentWordRef = useRef<HTMLSpanElement>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [windowStart, setWindowStart] = useState(0);
  const [coinNotice, setCoinNotice] = useState<CoinNotice | null>(null);
  const dismissCoinNotice = useCallback(() => setCoinNotice(null), []);
  const coinSessionPromiseRef = useRef<Promise<string | null> | null>(null);
  const activityCountRef = useRef(0);
  const lastSentActivityCountRef = useRef(0);
  const activitySyncInFlightRef = useRef(false);
  const activitySyncPromiseRef = useRef<Promise<void> | null>(null);
  const recordedCompletionRef = useRef(false);
  const resetCoinTracking = useCallback(() => {
    coinSessionPromiseRef.current = null;
    activityCountRef.current = 0;
    lastSentActivityCountRef.current = 0;
    activitySyncInFlightRef.current = false;
    activitySyncPromiseRef.current = null;
    setCoinNotice(null);
  }, []);
  const restartForInterruption = useCallback(() => {
    setSaveError(null);
    setWindowStart(0);
    resetCoinTracking();
    restart();
  }, [resetCoinTracking, restart]);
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
    onCompletionChange(state.status === "completed");
  }, [onCompletionChange, state.status]);

  useEffect(() => {
    if (
      state.status !== "playing" ||
      state.startedAt === null ||
      coinSessionPromiseRef.current
    ) {
      return;
    }

    coinSessionPromiseRef.current = onTypingStart(
      state.testMode,
      state.amount,
    ).catch((caughtError: unknown) => {
      setCoinNotice({
        coinsAwarded: 0,
        error:
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to start coin tracking for this test.",
        breakdown: null,
      });
      return null;
    });
  }, [
    onTypingStart,
    state.amount,
    state.startedAt,
    state.status,
    state.testMode,
  ]);

  useEffect(() => {
    if (state.status !== "playing" || state.startedAt === null) {
      return;
    }

    const interval = window.setInterval(() => {
      const currentActivityCount = activityCountRef.current;
      const sessionPromise = coinSessionPromiseRef.current;

      if (
        !sessionPromise ||
        currentActivityCount <= lastSentActivityCountRef.current ||
        activitySyncInFlightRef.current
      ) {
        return;
      }

      activitySyncInFlightRef.current = true;
      const syncPromise = (async () => {
        const sessionId = await sessionPromise;
        if (!sessionId) {
          lastSentActivityCountRef.current = currentActivityCount;
          return;
        }

        await onTypingActivity(sessionId, currentActivityCount);
        lastSentActivityCountRef.current = currentActivityCount;
      })();
      activitySyncPromiseRef.current = syncPromise;

      void syncPromise
        .catch((caughtError: unknown) => {
          setCoinNotice({
            coinsAwarded: 0,
            error:
              caughtError instanceof Error
                ? caughtError.message
                : "Unable to record typing activity for coin rewards.",
            breakdown: null,
          });
        })
        .finally(() => {
          activitySyncInFlightRef.current = false;
        });
    }, 5000);

    return () => window.clearInterval(interval);
  }, [onTypingActivity, state.startedAt, state.status]);

  useEffect(() => {
    if (state.status !== "completed") {
      recordedCompletionRef.current = false;
      return;
    }

    if (recordedCompletionRef.current) {
      return;
    }

    recordedCompletionRef.current = true;
    void (async () => {
      try {
        await activitySyncPromiseRef.current?.catch(() => undefined);
        const coinSessionId = coinSessionPromiseRef.current
          ? await coinSessionPromiseRef.current
          : null;
        const result = await onTypingComplete({
          testMode: state.testMode,
          amount: state.amount,
          wordsTyped: countCorrectlyTypedWords(state),
          wpm: stats.wpm,
          rawWpm: stats.rawWpm,
          accuracy: stats.accuracy,
          consistency: stats.consistency,
          correctCharacters: stats.correctCharacters,
          incorrectCharacters: stats.incorrectCharacters,
          elapsedMs: Math.max(0, Math.round(elapsedMs)),
          coinSessionId,
          coinActivityCount: activityCountRef.current,
        });

        if (result.coinsAwarded > 0 || result.coinError) {
          setCoinNotice({
            coinsAwarded: result.coinsAwarded,
            error: result.coinError,
            breakdown: result.coinBreakdown,
          });
        }
      } catch (caughtError: unknown) {
        setSaveError(
          caughtError instanceof Error
            ? `Could not save this test: ${caughtError.message}`
            : "Could not save this test.",
        );
      }
    })();
  }, [
    elapsedMs,
    onTypingComplete,
    state.amount,
    state.completedWords,
    state.status,
    state,
    state.testMode,
    stats,
  ]);

  useEffect(() => {
    const container = containerRef.current;
    const text = textRef.current;
    const currentWord = currentWordRef.current;

    if (!container || !text) {
      return;
    }

    if (!currentWord) {
      return;
    }

    const advanceWindow = () => {
      const lineHeight = Number.parseFloat(
        window.getComputedStyle(text).lineHeight,
      );
      if (!Number.isFinite(lineHeight) || lineHeight <= 0) {
        return;
      }

      const containerTop = container.getBoundingClientRect().top;
      const currentTop = currentWord.getBoundingClientRect().top;
      if (currentTop - containerTop < lineHeight * 2 - 1) {
        return;
      }

      const words = Array.from(
        text.querySelectorAll<HTMLElement>("[data-word-index]"),
      );
      const lineStartIndex = words.findIndex((word) => {
        const top = word.getBoundingClientRect().top;
        return Math.abs(currentTop - top) < lineHeight / 2;
      });
      const previousLineTop =
        lineStartIndex > 0
          ? words
              .slice(0, lineStartIndex)
              .reduce(
                (latestTop, word) =>
                  Math.max(latestTop, word.getBoundingClientRect().top),
                Number.NEGATIVE_INFINITY,
              )
          : Number.NaN;
      const previousLineStart = words.find((word) => {
        return (
          Math.abs(word.getBoundingClientRect().top - previousLineTop) <
          lineHeight / 2
        );
      });
      const nextStart = previousLineStart
        ? Number(previousLineStart.dataset.wordIndex)
        : state.wordIndex;

      if (Number.isFinite(nextStart) && nextStart > windowStart) {
        setWindowStart(nextStart);
      }
    };

    advanceWindow();
    const observer = new ResizeObserver(advanceWindow);
    observer.observe(container);
    return () => observer.disconnect();
  }, [
    activeFont,
    preferences.fontSize,
    state.wordIndex,
    windowStart,
  ]);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }

    const playTypingKeySound = () => {
      if (
        preferences.soundEffectsEnabled &&
        preferences.soundVolume > 0
      ) {
        playButtonSound(
          preferences.soundVolume / 100,
          preferences.clickSound,
        );
      }
    };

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
      playTypingKeySound();
      handleRestart();
      return;
    }

    if (event.key === "Backspace") {
      event.preventDefault();
      playTypingKeySound();
      activityCountRef.current += 1;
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
      playTypingKeySound();
      activityCountRef.current += 1;
      handleCharacter(event.key);
    }
  };

  const handleMobileInput = (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    for (const character of event.currentTarget.value) {
      handleCharacter(character);
      activityCountRef.current += 1;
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

  const handleRestart = useCallback(() => {
    setSaveError(null);
    setWindowStart(0);
    resetCoinTracking();
    restart();
    requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
  }, [resetCoinTracking, restart]);

  useEffect(() => {
    if (state.status !== "completed") {
      return;
    }

    const handleCompletedEnter = (event: globalThis.KeyboardEvent) => {
      if (
        event.key !== "Enter" ||
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.defaultPrevented
      ) {
        return;
      }

      if (
        event.target instanceof Element &&
        event.target.closest(
          "button, a, input, textarea, select, [role='button'], [contenteditable]:not([contenteditable='false'])",
        )
      ) {
        return;
      }

      event.preventDefault();
      handleRestart();
    };

    document.addEventListener("keydown", handleCompletedEnter);
    return () => document.removeEventListener("keydown", handleCompletedEnter);
  }, [handleRestart, state.status]);

  if (state.status === "completed") {
    return (
      <>
        {coinNotice && (
          <CoinRewardToast
            notice={coinNotice}
            onDismiss={dismissCoinNotice}
          />
        )}
        <MonkeytypeResults
          state={state}
          stats={stats}
          speedSamples={speedSamples}
          saveError={saveError}
          onRestart={handleRestart}
          chatVisible={chatVisible}
        />
      </>
    );
  }

  const visibleWords = state.targetWords.slice(windowStart, windowStart + 80);

  return (
    <>
    {coinNotice && (
      <CoinRewardToast
        notice={coinNotice}
        onDismiss={dismissCoinNotice}
      />
    )}
    <div
      ref={gameRef}
      className={`typing-font-scope mx-auto w-full max-w-5xl ${
        activeGradient
          ? "gradient-text-scope"
          : solidColor
            ? "color-text-scope"
            : ""
      }`}
      aria-label="Typing Test continuous typing challenge"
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
        aria-label="Typing Test typing input"
        aria-describedby="monkeytype-instructions"
        className="sr-only"
        type="text"
        value=""
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        onKeyDown={handleKeyDown}
        onChange={handleMobileInput}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        onPaste={(event) => event.preventDefault()}
        onCut={(event) => event.preventDefault()}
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
        className="relative h-[5.25em] cursor-text overflow-hidden pr-3"
        aria-label="Continuous typing text"
        onClick={handleBoardClick}
        style={{
          fontFamily: getFontFamilyStack(activeFont),
          fontSize: `clamp(${24 * (preferences.fontSize / 0.5)}px, ${3.75 * (preferences.fontSize / 0.5)}vw, ${30 * (preferences.fontSize / 0.5)}px)`,
        }}
      >
        <div
          ref={textRef}
          className="leading-[1.75] tracking-[0.02em]"
        >
          {visibleWords.map((targetWord, visibleIndex) => {
            const wordIndex = windowStart + visibleIndex;
            const isCurrentWord = wordIndex === state.wordIndex;
            const input =
              wordIndex < state.wordIndex
                ? state.typedWords[wordIndex] ?? ""
                : isCurrentWord
                  ? state.currentInput
                  : "";

            return (
              <span
                key={`${wordIndex}-${targetWord}`}
                data-word-index={wordIndex}
              >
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
                      {isTyped
                        ? preferences.blindMode
                          ? targetCharacter
                          : typedCharacter
                        : targetCharacter}
                    </span>
                  );
                  })}
                  {!preferences.blindMode &&
                    input.length > targetWord.length && (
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
        className="mt-4 text-center font-mono text-[10px] uppercase tracking-[0.16em] text-muted sm:mt-8"
      >
        {isFocused
          ? "keyboard capture active"
          : "tap the text to start typing"}
      </p>
    </div>
    </>
  );
}
