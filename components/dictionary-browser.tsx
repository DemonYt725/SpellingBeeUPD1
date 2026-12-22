"use client";

import { supabase } from "@/lib/supabase/client";
import type {
  SpellingDictionaryEntry,
} from "@/lib/supabase/types";
import {
  SPELLING_DIFFICULTIES,
  type SpellingDifficulty,
} from "@/lib/spelling-bee/words";
import type { SpellingPracticeSelection } from "@/lib/spelling-bee/game";
import { saveSpellingPractice } from "@/lib/spelling-bee/practice-storage";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

function getErrorMessage(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }

  return "Unable to load the spelling dictionary.";
}

function formatWpm(value: number): string {
  return value === 0 ? "0" : value.toFixed(1);
}

export function DictionaryBrowser() {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [difficulty, setDifficulty] =
    useState<SpellingDifficulty>("beginner");
  const [multipleSelection, setMultipleSelection] = useState(false);
  const [selectedWords, setSelectedWords] = useState<
    SpellingPracticeSelection[]
  >([]);
  const [practiceError, setPracticeError] = useState<string | null>(null);
  const [response, setResponse] = useState<{
    queryKey: string;
    entries: SpellingDictionaryEntry[];
    error: string | null;
  } | null>(null);
  const queryKey = `${userId ?? "guest"}:${difficulty}`;

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let active = true;

    void (async () => {
      try {
        const { data, error } = await supabase.schema("public").rpc(
          "get_spelling_dictionary",
          { p_difficulty: difficulty },
        );

        if (!active) {
          return;
        }

        if (error) {
          setResponse({
            queryKey,
            entries: [],
            error: getErrorMessage(error),
          });
          return;
        }

        setResponse({
          queryKey,
          entries: data,
          error: null,
        });
      } catch (caughtError: unknown) {
        if (active) {
          setResponse({
            queryKey,
            entries: [],
            error: getErrorMessage(caughtError),
          });
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [difficulty, queryKey]);

  const entries = response?.queryKey === queryKey
    ? response.entries
    : [];
  const error = response?.queryKey === queryKey
    ? response.error
    : null;
  const loading = response?.queryKey !== queryKey;

  const startPractice = (words: readonly SpellingPracticeSelection[]) => {
    setPracticeError(null);
    try {
      saveSpellingPractice(words);
    } catch (caughtError: unknown) {
      setPracticeError(
        caughtError instanceof Error
          ? `Unable to save practice words: ${caughtError.message}`
          : "Unable to save practice words.",
      );
      return;
    }

    router.push("/");
  };

  const togglePracticeWord = (word: string) => {
    setSelectedWords((current) => {
      const alreadySelected = current.some(
        (selection) =>
          selection.difficulty === difficulty && selection.word === word,
      );
      if (alreadySelected) {
        return current.filter(
          (selection) =>
            selection.difficulty !== difficulty || selection.word !== word,
        );
      }

      return [...current, { difficulty, word }];
    });
  };

  return (
    <main
      className={`mx-auto w-full max-w-6xl px-5 pt-12 sm:px-8 sm:pt-16 ${
        multipleSelection ? "pb-28" : "pb-12 sm:pb-16"
      }`}
    >
      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
        Spelling Bee
      </p>
      <h1 className="mt-3 text-3xl font-semibold text-white">
        Dictionary
      </h1>
      <p className="mt-3 text-sm text-muted">
        Browse words by difficulty, with current world records and your
        personal bests.
      </p>

      <nav
        aria-label="Dictionary difficulty"
        className="mt-8 grid grid-cols-2 gap-1 border border-line bg-surface p-1 sm:flex sm:flex-wrap"
      >
        {SPELLING_DIFFICULTIES.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={difficulty === option}
            onClick={() => setDifficulty(option)}
            className={`h-10 px-4 font-mono text-xs capitalize transition-colors ${
              difficulty === option
                ? "bg-surface-raised text-accent"
                : "text-muted hover:text-white"
            }`}
          >
            {option}
          </button>
        ))}
      </nav>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          aria-pressed={multipleSelection}
          onClick={() => {
            const nextMode = !multipleSelection;
            setMultipleSelection(nextMode);
            if (!nextMode) {
              setSelectedWords([]);
            }
            setPracticeError(null);
          }}
          className={`min-h-10 border px-4 text-xs transition-colors ${
            multipleSelection
              ? "border-accent/60 bg-accent/10 text-accent"
              : "border-line text-muted hover:border-line-strong hover:text-white"
          }`}
        >
          Multiple word selection (for practice mode)
        </button>
        {multipleSelection && (
          <p aria-live="polite" className="font-mono text-xs text-muted">
            {selectedWords.length} selected
          </p>
        )}
      </div>
      {practiceError && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {practiceError}
        </p>
      )}

      <section
        aria-label={`${difficulty} spelling words`}
        aria-live="polite"
        className="mt-6"
      >
        {loading && (
          <p role="status" className="border border-line bg-surface p-5 text-sm text-muted">
            Loading words...
          </p>
        )}
        {error && (
          <p role="alert" className="border border-line bg-surface p-5 text-sm text-red-400">
            {error}
          </p>
        )}
        {!loading && !error && entries.length === 0 && (
          <p className="border border-line bg-surface p-5 text-sm text-muted">
            No words are available for this difficulty.
          </p>
        )}
        {!loading && !error && entries.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {entries.map((entry) => (
              <article
                key={entry.word}
                className={`min-h-36 border bg-surface p-5 transition-colors ${
                  multipleSelection &&
                  selectedWords.some(
                    (selection) =>
                      selection.difficulty === difficulty &&
                      selection.word === entry.word,
                  )
                    ? "border-accent/60"
                    : "border-line hover:border-line-strong"
                }`}
              >
                <h2
                  className={`font-semibold text-white ${
                    difficulty === "genius" || difficulty === "master"
                      ? "break-all text-base sm:text-lg"
                      : "text-2xl sm:text-3xl"
                  }`}
                >
                  {entry.word}
                </h2>
                <p className="mt-4 font-mono text-xs text-muted">
                  WR - {formatWpm(entry.world_record_wpm)} by{" "}
                  {entry.world_record_username}
                </p>
                <p className="mt-1 font-mono text-xs text-muted">
                  your PB - {formatWpm(entry.personal_best_wpm)}
                </p>
                <button
                  type="button"
                  aria-pressed={
                    multipleSelection
                      ? selectedWords.some(
                          (selection) =>
                            selection.difficulty === difficulty &&
                            selection.word === entry.word,
                        )
                      : undefined
                  }
                  onClick={() => {
                    if (multipleSelection) {
                      togglePracticeWord(entry.word);
                    } else {
                      startPractice([{ difficulty, word: entry.word }]);
                    }
                  }}
                  className="mt-4 h-9 border border-accent/40 px-3 text-xs text-accent transition-colors hover:border-accent hover:bg-accent/10"
                >
                  {multipleSelection
                    ? selectedWords.some(
                        (selection) =>
                          selection.difficulty === difficulty &&
                          selection.word === entry.word,
                      )
                      ? "Remove word"
                      : "Add word"
                    : "Practice Word"}
                </button>
              </article>
            ))}
          </div>
        )}
        {multipleSelection && (
          <div className="pointer-events-none fixed inset-x-0 bottom-3 z-40 flex justify-center px-4">
            <div className="pointer-events-auto flex w-full max-w-sm items-center justify-between gap-3 border border-line bg-surface/95 p-2 shadow-xl backdrop-blur">
              <p aria-live="polite" className="font-mono text-xs text-muted">
                {selectedWords.length} selected
              </p>
              <button
                type="button"
                disabled={selectedWords.length === 0}
                onClick={() => startPractice(selectedWords)}
                className="h-8 border border-accent/50 px-3 text-[11px] text-accent transition-colors hover:border-accent hover:bg-accent/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Start practice
              </button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
