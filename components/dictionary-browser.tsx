"use client";

import { supabase } from "@/lib/supabase/client";
import type {
  SpellingDictionaryEntry,
} from "@/lib/supabase/types";
import {
  SPELLING_DIFFICULTIES,
  type SpellingDifficulty,
} from "@/lib/spelling-bee/words";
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
  const [userId, setUserId] = useState<string | null>(null);
  const [difficulty, setDifficulty] =
    useState<SpellingDifficulty>("beginner");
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

  return (
    <main className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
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
                className="min-h-36 border border-line bg-surface p-5 transition-colors hover:border-line-strong"
              >
                <h2 className="text-2xl font-semibold text-white sm:text-3xl">
                  {entry.word}
                </h2>
                <p className="mt-4 font-mono text-xs text-muted">
                  WR - {formatWpm(entry.world_record_wpm)} by{" "}
                  {entry.world_record_username}
                </p>
                <p className="mt-1 font-mono text-xs text-muted">
                  your PB - {formatWpm(entry.personal_best_wpm)}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
