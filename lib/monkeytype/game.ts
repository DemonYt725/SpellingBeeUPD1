import { MONKEYTYPE_WORDS } from "./words";
import type {
  DeleteOnError,
  StopOnError,
} from "../typing-preferences";

export type TestMode = "time" | "words";
export type GameStatus = "idle" | "playing" | "completed";

export type GameConfig =
  | {
      testMode: "time";
      durationSeconds: number;
      stopOnError?: StopOnError;
      deleteOnError?: DeleteOnError;
      blindMode?: boolean;
      allowIncorrectLastWord?: boolean;
    }
  | {
      testMode: "words";
      wordCount: number;
      stopOnError?: StopOnError;
      deleteOnError?: DeleteOnError;
      blindMode?: boolean;
      allowIncorrectLastWord?: boolean;
    };

export interface GameState {
  status: GameStatus;
  testMode: TestMode;
  amount: number;
  durationMs: number;
  stopOnError: StopOnError;
  deleteOnError: DeleteOnError;
  blindMode: boolean;
  allowIncorrectLastWord: boolean;
  blocked: boolean;
  targetWords: readonly string[];
  typedWords: readonly string[];
  currentInput: string;
  wordIndex: number;
  completedWords: number;
  startedAt: number | null;
  endedAt: number | null;
  correctCharacters: number;
  incorrectCharacters: number;
  extraCharacters: number;
  missedCharacters: number;
  rawCharacters: number;
  typoTimesMs: readonly number[];
}

export interface SpeedSample {
  elapsedMs: number;
  wpm: number;
}

export interface GameStats {
  wpm: number;
  rawWpm: number;
  accuracy: number;
  consistency: number;
  correctCharacters: number;
  incorrectCharacters: number;
  extraCharacters: number;
  missedCharacters: number;
  completedWords: number;
  elapsedMs: number;
}

export type GameAction =
  | { type: "character"; character: string; now: number }
  | { type: "backspace" }
  | { type: "wordBackspace" }
  | {
      type: "input";
      events: readonly (
        | { type: "character"; character: string; now: number }
        | { type: "backspace" }
        | { type: "wordBackspace" }
      )[];
    }
  | { type: "finish"; now: number }
  | { type: "reset"; state: GameState };

function seededRandom(seed: number): () => number {
  let value = seed >>> 0;

  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function configSeed(config: GameConfig): number {
  const key =
    config.testMode === "time"
      ? `time:${config.durationSeconds}`
      : `words:${config.wordCount}`;
  let hash = 2166136261;

  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}

export function createSecureRandom(): number {
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    const value = new Uint32Array(1);
    globalThis.crypto.getRandomValues(value);
    return value[0] / 4294967296;
  }

  return Math.random();
}

export function createWordSequence(
  wordCount: number,
  random = seededRandom(configSeed({ testMode: "words", wordCount })),
): readonly string[] {
  const words: string[] = [];

  for (let index = 0; index < wordCount; index += 1) {
    let word = MONKEYTYPE_WORDS[Math.floor(random() * MONKEYTYPE_WORDS.length)];
    if (index > 0 && word === words[index - 1]) {
      word =
        MONKEYTYPE_WORDS[
          (MONKEYTYPE_WORDS.indexOf(word) + 1) % MONKEYTYPE_WORDS.length
        ];
    }
    words.push(word);
  }

  return words;
}

export function createInitialState(
  config: GameConfig,
  random = seededRandom(configSeed(config)),
): GameState {
  const amount =
    config.testMode === "time" ? config.durationSeconds : config.wordCount;
  const targetWordCount =
    config.testMode === "time" ? 4000 : config.wordCount;
  const targetWords = createWordSequence(targetWordCount, random);

  return {
    status: "idle",
    testMode: config.testMode,
    amount,
    durationMs:
      config.testMode === "time" ? config.durationSeconds * 1000 : 0,
    stopOnError: config.stopOnError ?? "off",
    deleteOnError: config.deleteOnError ?? "off",
    blindMode: config.blindMode ?? false,
    allowIncorrectLastWord: config.allowIncorrectLastWord ?? false,
    blocked: false,
    targetWords,
    typedWords: Array<string>(targetWords.length).fill(""),
    currentInput: "",
    wordIndex: 0,
    completedWords: 0,
    startedAt: null,
    endedAt: null,
    correctCharacters: 0,
    incorrectCharacters: 0,
    extraCharacters: 0,
    missedCharacters: 0,
    rawCharacters: 0,
    typoTimesMs: [],
  };
}

function calculateMissedCharacters(
  state: GameState,
  typedWords: readonly string[],
): number {
  let missed = 0;

  for (let wordIndex = 0; wordIndex <= state.wordIndex; wordIndex += 1) {
    const input =
      wordIndex === state.wordIndex
        ? state.currentInput
        : typedWords[wordIndex] ?? "";
    const targetWord = state.targetWords[wordIndex] ?? "";
    missed += Math.max(0, targetWord.length - input.length);
  }

  return missed;
}

function finishState(state: GameState, now: number): GameState {
  if (state.status === "completed" || state.startedAt === null) {
    return state;
  }

  const typedWords = [...state.typedWords];
  typedWords[state.wordIndex] = state.currentInput;

  return {
    ...state,
    status: "completed",
    typedWords,
    endedAt:
      state.testMode === "time"
        ? state.startedAt + state.durationMs
        : now,
    missedCharacters: calculateMissedCharacters(state, typedWords),
  };
}

export function countCorrectlyTypedWords(state: GameState): number {
  return state.targetWords.reduce((count, targetWord, index) => {
    const typedWord =
      index === state.wordIndex
        ? state.currentInput
        : state.typedWords[index] ?? "";

    return typedWord === targetWord ? count + 1 : count;
  }, 0);
}

function rewindToPreviousWord(state: GameState): GameState {
  if (state.wordIndex === 0) {
    return state;
  }

  const previousWordIndex = state.wordIndex - 1;
  const typedWords = [...state.typedWords];

  for (let index = state.wordIndex; index < typedWords.length; index += 1) {
    typedWords[index] = "";
  }

  return {
    ...state,
    typedWords,
    currentInput: typedWords[previousWordIndex] ?? "",
    wordIndex: previousWordIndex,
    completedWords: Math.max(0, state.completedWords - 1),
    blocked: false,
  };
}

function reduceInput(
  state: GameState,
  action:
    | { type: "character"; character: string; now: number }
    | { type: "backspace" }
    | { type: "wordBackspace" },
): GameState {
  if (action.type === "backspace" || action.type === "wordBackspace") {
    if (
      state.status === "idle" ||
      state.status === "completed"
    ) {
      return state;
    }

    if (action.type === "wordBackspace") {
      if (state.currentInput.length === 0) {
        return rewindToPreviousWord(state);
      }

      const typedWords = [...state.typedWords];
      typedWords[state.wordIndex] = "";

      return {
        ...state,
        typedWords,
        currentInput: "",
        blocked: false,
      };
    }

    if (state.currentInput.length === 0) {
      return rewindToPreviousWord(state);
    }

    const targetWord = state.targetWords[state.wordIndex] ?? "";
    const input = state.currentInput;
    const lastCharacterIsIncorrect =
      input.length > 0 &&
      input[input.length - 1] !== targetWord[input.length - 1];
    const hasIncorrectCharacter = input
      .split("")
      .some((character, index) => character !== targetWord[index]);

    if (
      (state.deleteOnError === "word" ||
        state.deleteOnError === "word-hard") &&
      hasIncorrectCharacter
    ) {
      if (
        state.deleteOnError === "word-hard" &&
        state.wordIndex > 0
      ) {
        return rewindToPreviousWord(state);
      }

      return {
        ...state,
        currentInput: "",
        blocked: false,
      };
    }

    if (
      (state.deleteOnError === "letter" ||
        state.deleteOnError === "letter-hard") &&
      lastCharacterIsIncorrect
    ) {
      const removeCount =
        state.deleteOnError === "letter-hard" ? 2 : 1;

      return {
        ...state,
        currentInput: input.slice(0, -removeCount),
        blocked: false,
      };
    }

    return {
      ...state,
      currentInput: input.slice(0, -1),
      blocked: false,
    };
  }

  if (
    state.status === "completed" ||
    state.blocked ||
    action.character.length !== 1 ||
    action.character === "\n" ||
    action.character === "\r"
  ) {
    return state;
  }

  const targetWord = state.targetWords[state.wordIndex] ?? "";
  const startedAt = state.startedAt ?? action.now;

  if (
    state.blindMode &&
    action.character !== " " &&
    state.currentInput.length >= targetWord.length
  ) {
    return state;
  }

  if (action.character === " ") {
    if (state.currentInput.length === 0) {
      return state;
    }

    if (
      state.stopOnError === "word" &&
      state.currentInput !== targetWord
    ) {
      return state;
    }

    const typedWords = [...state.typedWords];
    typedWords[state.wordIndex] = state.currentInput;
    const isWordCorrect = state.currentInput === targetWord;
    const completedWords = state.completedWords + 1;
    const isComplete =
      state.testMode === "words" && completedWords === state.amount;

    return {
      ...state,
      status: isComplete ? "completed" : "playing",
      startedAt,
      endedAt: isComplete ? action.now : state.endedAt,
      typedWords,
      currentInput: "",
      wordIndex: isComplete ? state.wordIndex : state.wordIndex + 1,
      completedWords,
      correctCharacters: state.correctCharacters + 1,
      rawCharacters: state.rawCharacters + 1,
      typoTimesMs: isWordCorrect
        ? state.typoTimesMs
        : [
            ...state.typoTimesMs,
            Math.max(0, action.now - startedAt),
          ],
      missedCharacters: isComplete
        ? calculateMissedCharacters(
            {
              ...state,
              currentInput: state.currentInput,
            },
            typedWords,
          )
        : state.missedCharacters,
    };
  }

  const currentInput = `${state.currentInput}${action.character}`;
  const expectedCharacter = targetWord[state.currentInput.length];
  const isExtra = state.currentInput.length >= targetWord.length;
  const isCorrect = !isExtra && action.character === expectedCharacter;
  const blocked =
    state.stopOnError === "letter" && !isCorrect;
  const typoTimesMs = isCorrect
    ? state.typoTimesMs
    : [...state.typoTimesMs, Math.max(0, action.now - startedAt)];
  const isFinalWord =
    state.testMode === "words" &&
    state.wordIndex === state.amount - 1 &&
    (currentInput === targetWord ||
      (state.allowIncorrectLastWord &&
        currentInput.length >= targetWord.length));

  if (isFinalWord) {
    const typedWords = [...state.typedWords];
    typedWords[state.wordIndex] = currentInput;

    return {
      ...state,
      status: "completed",
      startedAt,
      endedAt: action.now,
      typedWords,
      currentInput,
      completedWords: state.amount,
      correctCharacters:
        state.correctCharacters + (isCorrect ? 1 : 0),
      incorrectCharacters:
        state.incorrectCharacters + (isCorrect ? 0 : 1),
      extraCharacters:
        state.extraCharacters + (isExtra ? 1 : 0),
      rawCharacters: state.rawCharacters + 1,
      typoTimesMs,
      missedCharacters: 0,
    };
  }

  return {
    ...state,
    status: "playing",
    startedAt,
    currentInput,
    blocked,
    correctCharacters:
      state.correctCharacters + (isCorrect ? 1 : 0),
    incorrectCharacters:
      state.incorrectCharacters + (isCorrect ? 0 : 1),
    extraCharacters:
      state.extraCharacters + (isExtra ? 1 : 0),
    rawCharacters: state.rawCharacters + 1,
    typoTimesMs,
  };
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  if (action.type === "reset") {
    return action.state;
  }

  if (action.type === "input") {
    let nextState = state;

    for (const event of action.events) {
      nextState = reduceInput(nextState, event);
    }

    return nextState;
  }

  if (action.type === "finish") {
    return finishState(state, action.now);
  }

  return reduceInput(state, action);
}

export function calculateStats(
  state: GameState,
  elapsedMs: number,
  consistency = 0,
): GameStats {
  const minutes = Math.max(0, elapsedMs) / 60000;
  const wpm = minutes > 0 ? state.correctCharacters / 5 / minutes : 0;
  const rawWpm = minutes > 0 ? state.rawCharacters / 5 / minutes : 0;
  const accuracy =
    state.rawCharacters > 0
      ? (state.correctCharacters / state.rawCharacters) * 100
      : 0;

  return {
    wpm,
    rawWpm,
    accuracy,
    consistency,
    correctCharacters: state.correctCharacters,
    incorrectCharacters: state.incorrectCharacters,
    extraCharacters: state.extraCharacters,
    missedCharacters: state.missedCharacters,
    completedWords: state.completedWords,
    elapsedMs: Math.max(0, elapsedMs),
  };
}

export function calculateConsistency(wpmSamples: readonly number[]): number {
  if (wpmSamples.length < 2) {
    return 0;
  }

  const mean =
    wpmSamples.reduce((total, sample) => total + sample, 0) /
    wpmSamples.length;

  if (mean <= 0) {
    return 0;
  }

  const variance =
    wpmSamples.reduce(
      (total, sample) => total + (sample - mean) ** 2,
      0,
    ) / wpmSamples.length;
  const coefficientOfVariation = Math.sqrt(variance) / mean;

  return Math.max(0, Math.min(100, 100 - coefficientOfVariation * 100));
}
