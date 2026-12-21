"use client";

import { AccountGate } from "@/components/account-ui";
import { useAccount } from "@/hooks/use-account";
import type {
  LeaderboardEntry,
  WorldRecordLeaderboardEntry,
} from "@/lib/supabase/types";
import Link from "next/link";
import { useEffect, useState } from "react";

type LeaderboardMode = "typing" | "spelling";
type LeaderboardPeriod = "weekly" | "all_time";
type OpenMenu = "mode" | "period" | null;

const modeOptions: { value: LeaderboardMode; label: string }[] = [
  { value: "typing", label: "Typing mode" },
  { value: "spelling", label: "Spelling Bee" },
];

const periodOptions: { value: LeaderboardPeriod; label: string }[] = [
  { value: "weekly", label: "Weekly" },
  { value: "all_time", label: "All time" },
];

function formatElapsed(milliseconds: number): string {
  const seconds = Math.floor(Math.max(0, milliseconds) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;

  return `${hours}:${minutes.toString().padStart(2, "0")}:${remainingSeconds
    .toString()
    .padStart(2, "0")}`;
}

function errorMessage(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }

  return error instanceof Error
    ? error.message
    : "Unable to load the leaderboard.";
}

export default function LeaderboardPage() {
  const account = useAccount();
  const {
    getLeaderboard,
    getWorldRecordLeaderboard,
    loading: accountLoading,
    session,
  } = account;
  const [response, setResponse] = useState<{
    queryKey: string;
    entries: LeaderboardEntry[];
    error: string | null;
  } | null>(null);
  const [worldRecordResponse, setWorldRecordResponse] = useState<{
    userId: string;
    entries: WorldRecordLeaderboardEntry[];
    error: string | null;
  } | null>(null);
  const [mode, setMode] = useState<LeaderboardMode>("spelling");
  const [period, setPeriod] = useState<LeaderboardPeriod>("all_time");
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const queryKey = session
    ? `${session.user.id}:${mode}:${period}`
    : null;
  const worldRecordUserId = session?.user.id ?? null;

  useEffect(() => {
    if (accountLoading || !session || !queryKey) {
      return;
    }

    let active = true;

    void getLeaderboard(100, { mode, period })
      .then((data) => {
        if (active) {
          setResponse({ queryKey, entries: data, error: null });
        }
      })
      .catch((caughtError: unknown) => {
        if (active) {
          setResponse({
            queryKey,
            entries: [],
            error: errorMessage(caughtError),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [accountLoading, getLeaderboard, mode, period, queryKey, session]);

  useEffect(() => {
    if (accountLoading || !session) {
      return;
    }

    let active = true;

    void getWorldRecordLeaderboard(100)
      .then((data) => {
        if (active) {
          setWorldRecordResponse({
            userId: session.user.id,
            entries: data,
            error: null,
          });
        }
      })
      .catch((caughtError: unknown) => {
        if (active) {
          setWorldRecordResponse({
            userId: session.user.id,
            entries: [],
            error: errorMessage(caughtError),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [accountLoading, getWorldRecordLeaderboard, session]);

  const entries = response?.queryKey === queryKey ? response.entries : [];
  const error = response?.queryKey === queryKey ? response.error : null;
  const loading =
    accountLoading || (queryKey !== null && response?.queryKey !== queryKey);
  const worldRecordEntries =
    worldRecordResponse?.userId === worldRecordUserId
      ? worldRecordResponse.entries
      : [];
  const worldRecordError =
    worldRecordResponse?.userId === worldRecordUserId
      ? worldRecordResponse.error
      : null;
  const worldRecordLoading =
    accountLoading ||
    (worldRecordUserId !== null &&
      worldRecordResponse?.userId !== worldRecordUserId);
  const selectedMode = modeOptions.find((option) => option.value === mode)!;
  const selectedPeriod = periodOptions.find(
    (option) => option.value === period,
  )!;

  return (
    <>
      <AccountGate account={account} />
      <main className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
          Spelling Bee
        </p>
        <h1 className="mt-3 text-3xl font-semibold text-white">
          Global leaderboard
        </h1>
        <p className="mt-3 text-sm text-muted">
          Overall ranking balances total words, typing time, average WPM, and
          max WPM equally in {selectedMode.label} ·{" "}
          {selectedPeriod.label.toLowerCase()}.
        </p>

        <div className="mt-6 flex flex-wrap gap-2">
          <div className="relative">
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={openMenu === "mode"}
              onClick={() =>
                setOpenMenu((current) =>
                  current === "mode" ? null : "mode",
                )
              }
              className="h-10 border border-line bg-surface px-4 text-xs text-white hover:border-line-strong"
            >
              Mode: {selectedMode.label}
            </button>
            {openMenu === "mode" && (
              <div
                role="listbox"
                aria-label="Select mode"
                className="absolute left-0 top-11 z-20 min-w-44 border border-line bg-surface p-1 shadow-xl"
              >
                {modeOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={mode === option.value}
                    onClick={() => {
                      setMode(option.value);
                      setOpenMenu(null);
                    }}
                    className={`block h-9 w-full px-3 text-left text-xs ${
                      mode === option.value
                        ? "bg-surface-raised text-accent"
                        : "text-muted hover:bg-surface-raised hover:text-white"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={openMenu === "period"}
              onClick={() =>
                setOpenMenu((current) =>
                  current === "period" ? null : "period",
                )
              }
              className="h-10 border border-line bg-surface px-4 text-xs text-white hover:border-line-strong"
            >
              Period: {selectedPeriod.label}
            </button>
            {openMenu === "period" && (
              <div
                role="listbox"
                aria-label="Select period"
                className="absolute left-0 top-11 z-20 min-w-36 border border-line bg-surface p-1 shadow-xl"
              >
                {periodOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={period === option.value}
                    onClick={() => {
                      setPeriod(option.value);
                      setOpenMenu(null);
                    }}
                    className={`block h-9 w-full px-3 text-left text-xs ${
                      period === option.value
                        ? "bg-surface-raised text-accent"
                        : "text-muted hover:bg-surface-raised hover:text-white"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {!loading && !error && entries[0] && (
          <section
            aria-label="Top overall player"
            className="mt-6 border border-accent/40 bg-surface p-5 sm:p-6"
          >
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-accent">
              Top overall player
            </p>
            <div className="mt-3 flex flex-wrap items-baseline justify-between gap-3">
              <Link
                href={`/profile/${encodeURIComponent(entries[0].username)}`}
                className="text-xl font-semibold text-white hover:text-accent hover:underline"
              >
                {entries[0].username}
              </Link>
              <span className="font-mono text-sm text-accent">
                {entries[0].overall_score.toFixed(2)} / 100
              </span>
            </div>
            <p className="mt-3 text-xs text-muted">
              {entries[0].total_words.toLocaleString()} words ·{" "}
              {formatElapsed(entries[0].time_ms)} ·{" "}
              {entries[0].average_wpm.toFixed(1)} average WPM ·{" "}
              {entries[0].max_wpm.toFixed(1)} max WPM
            </p>
          </section>
        )}

        <section
          aria-label="Global leaderboard"
          className="mt-8 overflow-hidden border border-line"
        >
          <div className="overflow-x-auto">
            <div className="min-w-[900px]">
              <div className="grid grid-cols-[4rem_minmax(10rem,1fr)_8rem_9rem_8rem_8rem_7rem] gap-4 border-b border-line bg-surface-raised px-4 py-3 font-mono text-[10px] uppercase tracking-[0.12em] text-muted sm:px-6">
                <span>Rank</span>
                <span>Player</span>
                <span>Total words</span>
                <span>Time typing</span>
                <span>Avg. WPM</span>
                <span>Max WPM</span>
                <span>Overall</span>
              </div>
              {loading && (
                <p className="bg-surface px-4 py-6 text-xs text-muted sm:px-6">
                  Loading leaderboard...
                </p>
              )}
              {error && (
                <p
                  role="alert"
                  className="bg-surface px-4 py-6 text-xs text-red-400 sm:px-6"
                >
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
                    className={`grid grid-cols-[4rem_minmax(10rem,1fr)_8rem_9rem_8rem_8rem_7rem] items-center gap-4 border-b border-line px-4 py-4 last:border-b-0 sm:px-6 ${
                      index === 0 ? "bg-accent/5" : "bg-surface"
                    }`}
                  >
                    <span
                      className={`font-mono text-xs ${
                        index === 0 ? "text-accent" : "text-muted"
                      }`}
                    >
                      {index + 1}
                    </span>
                    <Link
                      href={`/profile/${encodeURIComponent(entry.username)}`}
                      className="min-w-0 truncate text-sm font-medium text-white hover:text-accent hover:underline"
                    >
                      {entry.username}
                    </Link>
                    <span className="font-mono text-xs text-muted">
                      {entry.total_words.toLocaleString()}
                    </span>
                    <span className="font-mono text-xs text-muted">
                      {formatElapsed(entry.time_ms)}
                    </span>
                    <span className="font-mono text-xs text-muted">
                      {entry.average_wpm.toFixed(1)}
                    </span>
                    <span className="font-mono text-xs text-muted">
                      {entry.max_wpm.toFixed(1)}
                    </span>
                    <span className="font-mono text-xs text-accent">
                      {entry.overall_score.toFixed(2)}
                    </span>
                  </div>
                ))}
            </div>
          </div>
        </section>

        <section
          aria-label="World records leaderboard"
          className="mt-10 overflow-hidden border border-line"
        >
          <div className="border-b border-line bg-surface-raised px-4 py-4 sm:px-6">
            <h2 className="text-sm font-semibold text-white">
              World records claimed
            </h2>
            <p className="mt-1 text-xs text-muted">
              Ranked by the number of word records each player currently
              holds. This count can decrease when a record is beaten.
            </p>
          </div>
          <div className="grid grid-cols-[4rem_minmax(10rem,1fr)_8rem] gap-4 border-b border-line bg-surface-raised px-4 py-3 font-mono text-[10px] uppercase tracking-[0.12em] text-muted sm:px-6">
            <span>Rank</span>
            <span>Player</span>
            <span>WRs held</span>
          </div>
          {worldRecordLoading && (
            <p className="bg-surface px-4 py-6 text-xs text-muted sm:px-6">
              Loading world records...
            </p>
          )}
          {worldRecordError && (
            <p
              role="alert"
              className="bg-surface px-4 py-6 text-xs text-red-400 sm:px-6"
            >
              {worldRecordError}
            </p>
          )}
          {!worldRecordLoading &&
            !worldRecordError &&
            worldRecordEntries.length === 0 && (
              <p className="bg-surface px-4 py-6 text-xs text-muted sm:px-6">
                No world records have been claimed yet.
              </p>
            )}
          {!worldRecordLoading &&
            !worldRecordError &&
            worldRecordEntries.map((entry, index) => (
              <div
                key={entry.username}
                className={`grid grid-cols-[4rem_minmax(10rem,1fr)_8rem] items-center gap-4 border-b border-line px-4 py-4 last:border-b-0 sm:px-6 ${
                  index === 0 ? "bg-accent/5" : "bg-surface"
                }`}
              >
                <span
                  className={`font-mono text-xs ${
                    index === 0 ? "text-accent" : "text-muted"
                  }`}
                >
                  {index + 1}
                </span>
                <Link
                  href={`/profile/${encodeURIComponent(entry.username)}`}
                  className="min-w-0 truncate text-sm font-medium text-white hover:text-accent hover:underline"
                >
                  {entry.username}
                </Link>
                <span className="font-mono text-xs text-accent">
                  {entry.wrs_claimed.toLocaleString()}
                </span>
              </div>
            ))}
        </section>
      </main>
    </>
  );
}
