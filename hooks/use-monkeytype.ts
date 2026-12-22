"use client";

import {
  calculateConsistency,
  calculateStats,
  createInitialState,
  createSecureRandom,
  gameReducer,
  type GameConfig,
  type GameState,
  type SpeedSample,
} from "@/lib/monkeytype/game";
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";

type InputEvent =
  | { type: "character"; character: string; now: number }
  | { type: "backspace" }
  | { type: "wordBackspace" };

interface CorrectCharacterSample {
  elapsedMs: number;
  correctCharacters: number;
}

const SPEED_SAMPLE_INTERVAL_MS = 500;
const SPEED_WINDOW_MS = 2000;
const MIN_SPEED_WINDOW_MS = 1000;

function calculateWindowWpm(
  samples: readonly CorrectCharacterSample[],
  current: CorrectCharacterSample,
): number {
  const firstSample = samples[0];
  if (!firstSample) {
    return 0;
  }

  const cutoff = Math.max(0, current.elapsedMs - SPEED_WINDOW_MS);
  let baseline = firstSample;

  for (const sample of samples) {
    if (sample.elapsedMs > cutoff) {
      break;
    }
    baseline = sample;
  }

  const windowMs = current.elapsedMs - baseline.elapsedMs;
  if (windowMs < MIN_SPEED_WINDOW_MS) {
    return 0;
  }

  const correctCharacters = Math.max(
    0,
    current.correctCharacters - baseline.correctCharacters,
  );
  return (correctCharacters * 12000) / windowMs;
}

function configKey(config: GameConfig): string {
  return config.testMode === "time"
    ? `time:${config.durationSeconds}:${config.stopOnError ?? "off"}:${config.deleteOnError ?? "off"}:${config.blindMode ?? false}:${config.allowIncorrectLastWord ?? false}`
    : `words:${config.wordCount}:${config.stopOnError ?? "off"}:${config.deleteOnError ?? "off"}:${config.blindMode ?? false}:${config.allowIncorrectLastWord ?? false}`;
}

export function useMonkeytype(config: GameConfig) {
  const [state, dispatch] = useReducer(
    gameReducer,
    config,
    createInitialState,
  );
  const [clock, setClock] = useState(0);
  const [consistency, setConsistency] = useState(0);
  const [speedSamples, setSpeedSamples] =
    useState<readonly SpeedSample[]>([]);
  const inputQueueRef = useRef<InputEvent[]>([]);
  const animationFrameRef = useRef<number | null>(null);
  const previousConfigRef = useRef(configKey(config));
  const initialConfigRef = useRef(config);
  const stateRef = useRef<GameState>(state);
  const wpmSamplesRef = useRef<SpeedSample[]>([]);
  const correctCharacterSamplesRef = useRef<CorrectCharacterSample[]>([]);
  const lastSampleAtRef = useRef<number | null>(null);

  const flushInput = useCallback(() => {
    animationFrameRef.current = null;
    const events = inputQueueRef.current;
    inputQueueRef.current = [];

    if (events.length > 0) {
      dispatch({ type: "input", events });
    }
  }, []);

  const queueInput = useCallback(
    (event: InputEvent) => {
      inputQueueRef.current.push(event);

      if (animationFrameRef.current === null) {
        animationFrameRef.current = window.requestAnimationFrame(flushInput);
      }
    },
    [flushInput],
  );

  useEffect(() => {
    return () => {
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, []);

  useEffect(() => {
    dispatch({
      type: "reset",
      state: createInitialState(
        initialConfigRef.current,
        createSecureRandom,
      ),
    });
  }, []);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    if (state.status !== "completed") {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      const completedElapsedMs =
        state.startedAt !== null && state.endedAt !== null
          ? Math.max(0, state.endedAt - state.startedAt)
          : 0;
      const finalCharacterSample = {
        elapsedMs: completedElapsedMs,
        correctCharacters: state.correctCharacters,
      };
      const characterSamples = [
        { elapsedMs: 0, correctCharacters: 0 },
        ...correctCharacterSamplesRef.current.filter(
          (sample) =>
            sample.elapsedMs > 0 &&
            sample.elapsedMs < completedElapsedMs,
        ),
        finalCharacterSample,
      ];
      const completedSamples = wpmSamplesRef.current.filter(
        (sample) => sample.elapsedMs <= completedElapsedMs,
      );

      if (
        completedSamples.length === 0 ||
        completedSamples[0].elapsedMs > 0
      ) {
        completedSamples.unshift({ elapsedMs: 0, wpm: 0 });
      }

      const finalSample = {
        elapsedMs: completedElapsedMs,
        wpm: calculateWindowWpm(characterSamples, finalCharacterSample),
      };
      const lastSample = completedSamples[completedSamples.length - 1];
      if (lastSample && lastSample.elapsedMs >= completedElapsedMs) {
        completedSamples[completedSamples.length - 1] = finalSample;
      } else {
        completedSamples.push(finalSample);
      }

      setSpeedSamples(completedSamples);
      setConsistency(
        calculateConsistency(
          wpmSamplesRef.current.map((sample) => sample.wpm),
        ),
      );
    });

    return () => window.cancelAnimationFrame(frame);
  }, [state]);

  useEffect(() => {
    const key = configKey(config);
    if (previousConfigRef.current === key) {
      return;
    }

    previousConfigRef.current = key;
    if (animationFrameRef.current !== null) {
      window.cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    inputQueueRef.current = [];
    wpmSamplesRef.current = [];
    correctCharacterSamplesRef.current = [];
    lastSampleAtRef.current = null;
    setSpeedSamples([]);
    setConsistency(0);
    dispatch({
      type: "reset",
      state: createInitialState(config, createSecureRandom),
    });
    setClock(0);
  }, [config]);

  useEffect(() => {
    if (state.status !== "playing" || state.startedAt === null) {
      return;
    }

    const startedAt = state.startedAt;
    const durationMs = state.durationMs;

    const updateClock = () => {
      const now = performance.now();
      const elapsedMs = Math.max(0, now - startedAt);
      setClock(now);

      if (
        stateRef.current.testMode === "time" &&
        elapsedMs >= durationMs
      ) {
        if (animationFrameRef.current !== null) {
          window.cancelAnimationFrame(animationFrameRef.current);
          animationFrameRef.current = null;
        }
        flushInput();
        dispatch({ type: "finish", now });
        return;
      }

      if (
        lastSampleAtRef.current === null
      ) {
        lastSampleAtRef.current = startedAt;
        correctCharacterSamplesRef.current = [
          { elapsedMs: 0, correctCharacters: 0 },
        ];
      }

      if (now - lastSampleAtRef.current >= SPEED_SAMPLE_INTERVAL_MS) {
        const characterSample = {
          elapsedMs,
          correctCharacters: stateRef.current.correctCharacters,
        };
        correctCharacterSamplesRef.current.push(characterSample);

        if (elapsedMs >= MIN_SPEED_WINDOW_MS) {
          wpmSamplesRef.current.push({
            elapsedMs,
            wpm: calculateWindowWpm(
              correctCharacterSamplesRef.current,
              characterSample,
            ),
          });
        }

        lastSampleAtRef.current = now;
      }
    };

    updateClock();
    const interval = window.setInterval(updateClock, 50);

    return () => window.clearInterval(interval);
  }, [flushInput, state.durationMs, state.startedAt, state.status]);

  const elapsedMs = useMemo(() => {
    if (state.status === "idle" || state.startedAt === null) {
      return 0;
    }

    if (state.status === "completed" && state.endedAt !== null) {
      return Math.max(0, state.endedAt - state.startedAt);
    }

    return Math.max(0, clock - state.startedAt);
  }, [clock, state.endedAt, state.startedAt, state.status]);

  const remainingMs = useMemo(
    () =>
      state.testMode === "time"
        ? Math.max(0, state.durationMs - elapsedMs)
        : 0,
    [elapsedMs, state.durationMs, state.testMode],
  );

  const stats = useMemo(
    () => calculateStats(state, elapsedMs, consistency),
    [consistency, elapsedMs, state],
  );

  const handleCharacter = useCallback(
    (character: string) => {
      queueInput({
        type: "character",
        character,
        now: performance.now(),
      });
    },
    [queueInput],
  );

  const handleBackspace = useCallback(() => {
    queueInput({ type: "backspace" });
  }, [queueInput]);

  const handleWordBackspace = useCallback(() => {
    queueInput({ type: "wordBackspace" });
  }, [queueInput]);

  const restart = useCallback(() => {
    if (animationFrameRef.current !== null) {
      window.cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    inputQueueRef.current = [];
    wpmSamplesRef.current = [];
    correctCharacterSamplesRef.current = [];
    lastSampleAtRef.current = null;
    setSpeedSamples([]);
    setConsistency(0);
    dispatch({
      type: "reset",
      state: createInitialState(config, createSecureRandom),
    });
    setClock(0);
  }, [config]);

  return {
    state,
    stats,
    speedSamples,
    elapsedMs,
    remainingMs,
    handleCharacter,
    handleBackspace,
    handleWordBackspace,
    restart,
  };
}
