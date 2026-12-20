"use client";

import { supabase } from "@/lib/supabase/client";
import type { UserStats } from "@/lib/supabase/types";
import { X } from "lucide-react";
import { useEffect, useState } from "react";

type PublicPlayerStats = Pick<
  UserStats,
  | "typing_tests_completed"
  | "typing_time_ms"
  | "typing_max_wpm"
  | "typing_average_wpm"
  | "spelling_words_typed"
  | "spelling_time_ms"
  | "spelling_max_wpm"
  | "spelling_average_wpm"
> &
  Partial<Pick<UserStats, "typing_words_typed">>;

type PlayerStatsState =
  | { userId: string; status: "loading" }
  | { userId: string; status: "loaded"; stats: PublicPlayerStats }
  | { userId: string; status: "error"; error: string };

interface PlayerStatsDialogProps {
  userId: string;
  username: string;
  onClose: () => void;
}

function formatMetric(value: number): string {
  return Number.isFinite(value) ? value.toFixed(1) : "0.0";
}

function formatElapsed(milliseconds: number): string {
  const seconds = Math.round(Math.max(0, milliseconds) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;

  return `${hours}:${minutes.toString().padStart(2, "0")}:${remainingSeconds
    .toString()
    .padStart(2, "0")}`;
}

export function PlayerStatsDialog({
  userId,
  username,
  onClose,
}: PlayerStatsDialogProps) {
  const [result, setResult] = useState<PlayerStatsState>({
    userId: "",
    status: "loading",
  });

  useEffect(() => {
    let active = true;

    const loadStats = async () => {
      const { data, error } = await supabase
        .from("user_stats")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();

      if (!active) {
        return;
      }

      if (error) {
        setResult({ userId, status: "error", error: error.message });
      } else if (!data) {
        setResult({
          userId,
          status: "error",
          error: "No stats are available for this player yet.",
        });
      } else {
        setResult({ userId, status: "loaded", stats: data });
      }
    };

    void loadStats().catch((caughtError: unknown) => {
      if (!active) {
        return;
      }

      setResult({
        userId,
        status: "error",
        error:
          caughtError instanceof Error
            ? caughtError.message
            : "Could not load player stats.",
      });
    });

    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const currentResult =
    result.userId === userId
      ? result
      : { userId, status: "loading" as const };
  const statGroups: Array<{
    title: string;
    items: Array<[string, string]>;
  }> =
    currentResult.status === "loaded"
      ? [
          {
            title: "Typing Test",
            items: [
              [
                "tests completed",
                currentResult.stats.typing_tests_completed.toString(),
              ],
              [
                "words typed",
                currentResult.stats.typing_words_typed?.toString() ?? "—",
              ],
              [
                "max WPM",
                formatMetric(currentResult.stats.typing_max_wpm),
              ],
              [
                "average WPM",
                formatMetric(currentResult.stats.typing_average_wpm),
              ],
              [
                "time typing",
                formatElapsed(currentResult.stats.typing_time_ms),
              ],
            ],
          },
          {
            title: "Spelling Bee",
            items: [
              [
                "words typed",
                currentResult.stats.spelling_words_typed.toString(),
              ],
              [
                "max WPM",
                formatMetric(currentResult.stats.spelling_max_wpm),
              ],
              [
                "average WPM",
                formatMetric(currentResult.stats.spelling_average_wpm),
              ],
              [
                "time typing",
                formatElapsed(currentResult.stats.spelling_time_ms),
              ],
            ],
          },
        ]
      : [];

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-5">
      <button
        type="button"
        aria-label="Close player stats"
        className="absolute inset-0 bg-black/70"
        onClick={onClose}
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="player-stats-title"
        className="relative z-10 max-h-[85vh] w-full max-w-2xl overflow-y-auto border border-line bg-surface p-5 shadow-2xl sm:p-7"
      >
        <div className="flex items-start justify-between">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted">
              player stats
            </p>
            <h2
              id="player-stats-title"
              className="mt-2 text-2xl font-semibold text-white"
            >
              {username}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close player stats"
            onClick={onClose}
            className="text-muted transition-colors hover:text-white"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>

        {currentResult.status === "loading" && (
          <p className="mt-6 font-mono text-xs uppercase tracking-[0.14em] text-muted">
            Loading stats...
          </p>
        )}

        {currentResult.status === "error" && (
          <p role="alert" className="mt-6 text-xs text-red-400">
            {currentResult.error}
          </p>
        )}

        {currentResult.status === "loaded" && (
          <div className="mt-6 grid gap-6 md:grid-cols-2">
            {statGroups.map((group) => (
              <section key={group.title}>
                <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
                  {group.title}
                </h3>
                <div className="mt-3 grid grid-cols-2 gap-px bg-line">
                  {group.items.map(([label, value]) => (
                    <div key={label} className="bg-background p-3">
                      <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted">
                        {label}
                      </p>
                      <p className="mt-2 text-lg text-white">{value}</p>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
