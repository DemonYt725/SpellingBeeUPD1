import {
  getSpellingWords,
  type SpellingDifficulty,
  type SpellingWord,
} from "./words";

export type GameStatus =
  | "idle"
  | "announcing"
  | "typing"
  | "success"
  | "correction";

export interface GameConfig {
  difficulty: SpellingDifficulty;
  practiceWords?: readonly SpellingPracticeWord[];
}

export interface SpellingPracticeWord {
  difficulty: SpellingDifficulty;
  word: SpellingWord;
}

export interface SpellingPracticeSelection {
  difficulty: SpellingDifficulty;
  word: string;
}

export interface WordResult {
  typed: string;
  target: string;
  wpm: number;
  correct: boolean;
}

export interface GameState {
  status: GameStatus;
  difficulty: SpellingDifficulty;
  practiceWords: readonly SpellingPracticeWord[] | null;
  practiceWordIndex: number;
  targetWords: readonly SpellingWord[];
  wordIndex: number;
  currentInput: string;
  typingStartedAt: number | null;
  typingEndedAt: number | null;
  completedWords: number;
  bestStreak: number;
  attemptedWords: number;
  typedCharacters: number;
  backspaceCount: number;
  wordResults: readonly WordResult[];
  highestWpm: number;
  averageWpm: number;
  failedWpm: number;
}

export interface GameStats {
  wpm: number;
  highestWpm: number;
  averageWpm: number;
  failedWpm: number;
  completedWords: number;
  typedCharacters: number;
  backspaceCount: number;
  elapsedMs: number;
}

export type GameAction =
  | { type: "character"; character: string; now: number }
  | { type: "backspace" }
  | { type: "wordBackspace" }
  | { type: "enableTyping" }
  | { type: "submit"; now: number }
  | { type: "timeout"; now: number }
  | {
      type: "next";
      word: SpellingWord;
      difficulty: SpellingDifficulty;
      practiceWordIndex: number;
    }
  | { type: "reset"; state: GameState };

function seededRandom(seed: number): () => number {
  let value = seed >>> 0;

  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function configSeed(config: GameConfig): number {
  const key = config.difficulty;
  let hash = 2166136261;

  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}

export function createSpellingWord(
  difficulty: SpellingDifficulty,
  random = Math.random,
  previousWord?: string,
): SpellingWord {
  const pool = getSpellingWords(difficulty);
  const index = Math.min(
    pool.length - 1,
    Math.floor(random() * pool.length),
  );
  let word = pool[index];

  if (pool.length > 1 && word.canonical === previousWord) {
    word = pool[(index + 1) % pool.length];
  }

  return word;
}

export function getWordTimeLimitMs(streak: number): number {
  const safeStreak = Number.isFinite(streak) ? Math.max(0, streak) : 0;
  return Math.max(2500, 10000 * 0.96 ** safeStreak);
}

export function createInitialState(
  config: GameConfig,
  random = seededRandom(configSeed(config)),
): GameState {
  const practiceWords =
    config.practiceWords && config.practiceWords.length > 0
      ? config.practiceWords
      : null;
  const firstPracticeWord = practiceWords?.[0];

  return {
    status: "announcing",
    difficulty: firstPracticeWord?.difficulty ?? config.difficulty,
    practiceWords,
    practiceWordIndex: 0,
    targetWords: [
      firstPracticeWord?.word ??
        createSpellingWord(config.difficulty, random),
    ],
    wordIndex: 0,
    currentInput: "",
    typingStartedAt: null,
    typingEndedAt: null,
    completedWords: 0,
    bestStreak: 0,
    attemptedWords: 0,
    typedCharacters: 0,
    backspaceCount: 0,
    wordResults: [],
    highestWpm: 0,
    averageWpm: 0,
    failedWpm: 0,
  };
}

export function isValidWord(
  input: string,
  alternatives: readonly string[],
): boolean {
  const normalizedInput = input.toLowerCase();
  return alternatives.some(
    (alternative) => alternative.toLowerCase() === normalizedInput,
  );
}

export function calculateWpm(
  typedCharacters: number,
  elapsedMs: number,
): number {
  if (
    !Number.isFinite(typedCharacters) ||
    !Number.isFinite(elapsedMs) ||
    typedCharacters <= 0 ||
    elapsedMs <= 0
  ) {
    return 0;
  }

  return (typedCharacters * 12000) / Math.max(1, Math.round(elapsedMs));
}

function reduceInput(
  state: GameState,
  action:
    | { type: "character"; character: string; now: number }
    | { type: "backspace" }
    | { type: "wordBackspace" },
): GameState {
  if (state.status !== "typing") {
    return state;
  }

  if (action.type === "backspace") {
    return {
      ...state,
      currentInput: state.currentInput.slice(0, -1),
      backspaceCount: state.backspaceCount + 1,
    };
  }

  if (action.type === "wordBackspace") {
    return {
      ...state,
      currentInput: "",
      backspaceCount: state.backspaceCount + state.currentInput.length,
    };
  }

  if (
    !/^[a-z]$/i.test(action.character)
  ) {
    return state;
  }

  return {
    ...state,
    typingStartedAt: state.typingStartedAt ?? action.now,
    currentInput: `${state.currentInput}${action.character.toLowerCase()}`,
    typedCharacters: state.typedCharacters + 1,
  };
}

export function gameReducer(
  state: GameState,
  action: GameAction,
): GameState {
  if (action.type === "reset") {
    return action.state;
  }

  if (action.type === "enableTyping") {
    if (state.status !== "announcing") {
      return state;
    }

    return {
      ...state,
      status: "typing",
      typingStartedAt: null,
      typingEndedAt: null,
      currentInput: "",
    };
  }

  if (action.type === "submit") {
    if (state.status !== "typing") {
      return state;
    }

    const targetWord = state.targetWords[state.wordIndex];
    const correct = isValidWord(
      state.currentInput,
      targetWord.alternatives,
    );
    const elapsedMs =
      state.typingStartedAt === null
        ? 0
        : Math.max(0, action.now - state.typingStartedAt);
    const wpm = calculateWpm(
      state.currentInput.length,
      elapsedMs,
    );
    const result: WordResult = {
      typed: state.currentInput,
      target: targetWord.canonical,
      wpm,
      correct,
    };
    const wordResults = [...state.wordResults, result];
    const attemptedWords = state.attemptedWords + 1;
    const completedWords = correct ? state.completedWords + 1 : 0;
    const averageWpm =
      (state.averageWpm * state.attemptedWords + wpm) /
      attemptedWords;

    return {
      ...state,
      status: correct ? "success" : "correction",
      typingEndedAt: action.now,
      completedWords,
      bestStreak: Math.max(state.bestStreak, completedWords),
      attemptedWords,
      wordResults,
      highestWpm: Math.max(state.highestWpm, wpm),
      averageWpm,
      failedWpm: correct ? state.failedWpm : wpm,
    };
  }

  if (action.type === "timeout") {
    if (
      state.status !== "typing" ||
      state.typingStartedAt === null ||
      action.now - state.typingStartedAt <
        getWordTimeLimitMs(state.completedWords)
    ) {
      return state;
    }

    const targetWord = state.targetWords[state.wordIndex];
    const elapsedMs =
      state.typingStartedAt === null
        ? 0
        : Math.max(0, action.now - state.typingStartedAt);
    const wpm = calculateWpm(
      state.currentInput.length,
      elapsedMs,
    );
    const result: WordResult = {
      typed: state.currentInput,
      target: targetWord.canonical,
      wpm,
      correct: false,
    };
    const wordResults = [...state.wordResults, result];
    const attemptedWords = state.attemptedWords + 1;

    return {
      ...state,
      status: "correction",
      typingEndedAt: action.now,
      completedWords: 0,
      attemptedWords,
      wordResults,
      highestWpm: Math.max(state.highestWpm, wpm),
      averageWpm:
        (state.averageWpm * state.attemptedWords + wpm) /
        attemptedWords,
      failedWpm: wpm,
    };
  }

  if (action.type === "next") {
    if (
      state.status !== "success" &&
      state.status !== "correction"
    ) {
      return state;
    }

    return {
      ...state,
      status: "announcing",
      difficulty: action.difficulty,
      practiceWordIndex: action.practiceWordIndex,
      targetWords: [action.word],
      wordIndex: 0,
      currentInput: "",
      typingStartedAt: null,
      typingEndedAt: null,
      typedCharacters: 0,
      backspaceCount: 0,
      wordResults: [],
    };
  }

  return reduceInput(state, action);
}

export function calculateStats(
  state: GameState,
  elapsedMs: number,
): GameStats {
  const lastResult =
    state.wordResults[state.wordResults.length - 1];
  const currentWpm =
    state.status === "typing"
      ? calculateWpm(state.currentInput.length, elapsedMs)
      : lastResult?.wpm ?? 0;

  return {
    wpm: currentWpm,
    highestWpm: state.highestWpm,
    averageWpm: state.averageWpm,
    failedWpm: state.failedWpm,
    completedWords: state.completedWords,
    typedCharacters: state.typedCharacters,
    backspaceCount: state.backspaceCount,
    elapsedMs: Math.max(0, elapsedMs),
  };
}
