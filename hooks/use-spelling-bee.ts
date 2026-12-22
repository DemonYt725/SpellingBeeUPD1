"use client";

import {
  calculateStats,
  createSpellingWord,
  createInitialState,
  getWordTimeLimitMs,
  gameReducer,
  type GameConfig,
  type GameState,
} from "@/lib/spelling-bee/game";
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";

const phrases = [
  "Please spell",
  "Alright, now spell",
  "Spell me",
  "Next up",
] as const;

function countSyllables(word: string): number {
  const normalized = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!normalized) {
    return 1;
  }

  const groups = normalized.match(/[aeiouy]+/g);
  return Math.max(1, groups?.length ?? 1);
}

function getAnnouncementDelay(
  phrase: (typeof phrases)[number],
  word: string,
): number {
  const phraseBase =
    phrase === "Please spell"
      ? 1400
      : phrase === "Alright, now spell"
        ? 1800
        : phrase === "Spell me"
          ? 1100
          : 1000;
  const wordDuration =
    350 + countSyllables(word) * 330;
  return phraseBase + wordDuration;
}

function speakWord(
  word: string,
  onReady: () => void,
  setReadyTimer: (callback: () => void, delay: number) => void,
): { cancel: () => void; delay: number } {
  if (
    typeof window === "undefined" ||
    !("speechSynthesis" in window)
  ) {
    return {
      delay: getAnnouncementDelay(
        phrases[0],
        word,
      ),
      cancel: () => undefined,
    };
  }

  const phrase = phrases[Math.floor(Math.random() * phrases.length)];
  const delay = getAnnouncementDelay(phrase, word);
  const utterance = new SpeechSynthesisUtterance(
    `${phrase}... ${word}`,
  );
  utterance.onstart = () => {
    setReadyTimer(onReady, delay);
  };
  utterance.rate = 0.85;
  utterance.pitch = 1;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);

  return {
    delay,
    cancel: () => {
      window.speechSynthesis.cancel();
    },
  };
}

export function useSpellingBee(config: GameConfig) {
  const [state, dispatch] = useReducer(
    gameReducer,
    config,
    createInitialState,
  );
  const [clock, setClock] = useState(0);
  const enableTypingTimerRef = useRef<number | null>(null);
  const nextWordTimerRef = useRef<number | null>(null);
  const advanceToNextWord = useCallback(() => {
    const currentWord = state.targetWords[state.wordIndex]?.canonical;
    const nextPracticeWordIndex = state.practiceWords
      ? (state.practiceWordIndex + 1) % state.practiceWords.length
      : state.practiceWordIndex;
    const nextPracticeWord =
      state.practiceWords?.[nextPracticeWordIndex];

    dispatch({
      type: "next",
      word:
        nextPracticeWord?.word ??
        createSpellingWord(state.difficulty, Math.random, currentWord),
      difficulty: nextPracticeWord?.difficulty ?? state.difficulty,
      practiceWordIndex: nextPracticeWordIndex,
    });
  }, [
    state.difficulty,
    state.practiceWordIndex,
    state.practiceWords,
    state.targetWords,
    state.wordIndex,
  ]);

  useEffect(() => {
    return () => {
      if (enableTypingTimerRef.current !== null) {
        window.clearTimeout(enableTypingTimerRef.current);
      }
      if (nextWordTimerRef.current !== null) {
        window.clearTimeout(nextWordTimerRef.current);
      }
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (state.status !== "announcing") {
      return;
    }

    const targetWord = state.targetWords[state.wordIndex];
    const enableTyping = () => {
      dispatch({ type: "enableTyping" });
    };
    const speech = speakWord(
      targetWord.canonical,
      enableTyping,
      (callback, delay) => {
        enableTypingTimerRef.current = window.setTimeout(
          callback,
          delay,
        );
      },
    );
    const fallbackTimer = window.setTimeout(
      enableTyping,
      speech.delay + 1000,
    );

    return () => {
      window.clearTimeout(fallbackTimer);
      if (enableTypingTimerRef.current !== null) {
        window.clearTimeout(enableTypingTimerRef.current);
      }
      speech.cancel();
    };
  }, [state.status, state.targetWords, state.wordIndex]);

  useEffect(() => {
    if (state.status !== "success") {
      return;
    }

    nextWordTimerRef.current = window.setTimeout(() => {
      advanceToNextWord();
    }, 1200);

    return () => {
      if (nextWordTimerRef.current !== null) {
        window.clearTimeout(nextWordTimerRef.current);
      }
    };
  }, [advanceToNextWord, state.status]);

  useEffect(() => {
    if (state.status !== "typing" || state.typingStartedAt === null) {
      return;
    }

    const updateClock = () => setClock(performance.now());
    updateClock();
    const interval = window.setInterval(updateClock, 50);

    return () => window.clearInterval(interval);
  }, [state.status, state.typingStartedAt]);

  useEffect(() => {
    if (state.status !== "typing" || state.typingStartedAt === null) {
      return;
    }

    const timeoutMs = Math.max(
      0,
      state.typingStartedAt +
        getWordTimeLimitMs(state.completedWords) -
        performance.now(),
    );
    const timeout = window.setTimeout(() => {
      dispatch({
        type: "timeout",
        now: performance.now(),
      });
    }, timeoutMs);

    return () => window.clearTimeout(timeout);
  }, [state.completedWords, state.status, state.typingStartedAt]);

  const elapsedMs = useMemo(() => {
    if (state.typingStartedAt === null) {
      return 0;
    }

    return Math.max(
      0,
      (state.typingEndedAt ?? clock) - state.typingStartedAt,
    );
  }, [
    clock,
    state.typingStartedAt,
    state.typingEndedAt,
  ]);

  const stats = useMemo(
    () => calculateStats(state, elapsedMs),
    [elapsedMs, state],
  );

  const handleCharacter = useCallback((character: string) => {
    dispatch({
      type: "character",
      character,
      now: performance.now(),
    });
  }, []);

  const handleBackspace = useCallback(() => {
    dispatch({ type: "backspace" });
  }, []);

  const handleWordBackspace = useCallback(() => {
    dispatch({ type: "wordBackspace" });
  }, []);

  const submit = useCallback(() => {
    dispatch({ type: "submit", now: performance.now() });
  }, []);

  const restart = useCallback(() => {
    if (enableTypingTimerRef.current !== null) {
      window.clearTimeout(enableTypingTimerRef.current);
    }
    if (nextWordTimerRef.current !== null) {
      window.clearTimeout(nextWordTimerRef.current);
    }
    dispatch({
      type: "reset",
      state: createInitialState(config, Math.random),
    });
    setClock(0);
  }, [config]);

  return {
    state,
    stats,
    elapsedMs,
    handleCharacter,
    handleBackspace,
    handleWordBackspace,
    submit,
    advanceToNextWord,
    restart,
  };
}

export type SpellingBeeState = GameState;
