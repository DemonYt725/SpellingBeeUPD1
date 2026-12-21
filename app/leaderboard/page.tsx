"use client";

import { AccountGate } from "@/components/account-ui";
import { useAccount } from "@/hooks/use-account";
import type { LeaderboardEntry } from "@/lib/supabase/types";
import Link from "next/link";
import { useEffect, useState } from "react";

export default function LeaderboardPage() {
  const account = useAccount();
  const { getLeaderboard, loading: accountLoading, session } = account;
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (accountLoading || !session) {
      return;
    }

    let active = true;

    void getLeaderboard(100)
      .then((data) => {
        if (active) {
          setEntries(data);
          setLoading(false);
        }
      })
      .catch((caughtError: unknown) => {
        if (active) {
          setError(
            caughtError instanceof Error
              ? caughtError.message
              : "Unable to load the leaderboard.",
          );
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [accountLoading, getLeaderboard, session]);

  return (
    <>
      <AccountGate account={account} />
      <main className="mx-auto w-full max-w-4xl px-5 py-12 sm:px-8 sm:py-16">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
          Spelling Bee
        </p>
        <h1 className="mt-3 text-3xl font-semibold text-white">
          Global leaderboard
        </h1>
        <p className="mt-3 text-sm text-muted">
          Players ranked by total words spelled.
        </p>

        <section
          aria-label="Global leaderboard"
          className="mt-8 overflow-hidden border border-line"
        >
          <div className="grid grid-cols-[4rem_1fr_auto] gap-4 border-b border-line bg-surface-raised px-4 py-3 font-mono text-[10px] uppercase tracking-[0.12em] text-muted sm:px-6">
            <span>Rank</span>
            <span>Player</span>
            <span className="text-right">Words spelled</span>
          </div>
          {loading && (
            <p className="bg-surface px-4 py-6 text-xs text-muted sm:px-6">
              Loading leaderboard...
            </p>
          )}
          {error && (
            <p role="alert" className="bg-surface px-4 py-6 text-xs text-red-400 sm:px-6">
              {error}
            </p>
          )}
          {!loading && !error && entries.length === 0 && (
            <p className="bg-surface px-4 py-6 text-xs text-muted sm:px-6">
              No leaderboard entries yet.
            </p>
          )}
          {!loading &&
            !error &&
            entries.map((entry, index) => (
              <div
                key={entry.username}
                className="grid grid-cols-[4rem_1fr_auto] items-center gap-4 border-b border-line bg-surface px-4 py-4 last:border-b-0 sm:px-6"
              >
                <span className="font-mono text-xs text-muted">
                  {index + 1}
                </span>
                <Link
                  href={`/profile/${encodeURIComponent(entry.username)}`}
                  className="min-w-0 truncate text-sm font-medium text-white hover:text-accent hover:underline"
                >
                  {entry.username}
                </Link>
                <span className="text-right font-mono text-xs text-accent">
                  {entry.words_typed.toLocaleString()}
                </span>
              </div>
            ))}
        </section>
      </main>
    </>
  );
}
