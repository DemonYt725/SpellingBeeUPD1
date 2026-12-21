"use client";

import Link from "next/link";
import { useAccount } from "@/hooks/use-account";
import {
  validatePassword,
  validateUsername,
} from "@/lib/account-validation";
import type { BannedPlayersPage } from "@/lib/supabase/types";
import {
  Crown,
  Ellipsis,
  LogOut,
  ShieldBan,
  UserRound,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";

type Account = ReturnType<typeof useAccount>;

function formatElapsed(milliseconds: number): string {
  const seconds = Math.round(Math.max(0, milliseconds) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = Math.floor(seconds % 60);

  return `${hours}:${minutes.toString().padStart(2, "0")}:${remainingSeconds
    .toString()
    .padStart(2, "0")}`;
}

function OwnerPanel({ account }: { account: Account }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<BannedPlayersPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const getBannedPlayers = account.getBannedPlayers;

  const loadPage = useCallback(
    async (nextPage: number) => {
      setLoading(true);
      setError(null);

      try {
        const nextData = await getBannedPlayers(nextPage);
        setData(nextData);
        setPage(nextPage);
      } catch (caughtError) {
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load banned players.",
        );
      } finally {
        setLoading(false);
      }
    },
    [getBannedPlayers],
  );

  useEffect(() => {
    if (open) {
      const frame = window.requestAnimationFrame(() => {
        void loadPage(page);
      });
      return () => window.cancelAnimationFrame(frame);
    }
  }, [loadPage, open, page]);

  if (!account.profile?.is_owner) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-4 flex h-10 w-full items-center justify-center gap-2 border border-yellow-400/40 text-xs text-yellow-300"
      >
        <Crown aria-hidden="true" className="size-4" />
        Owner panel
      </button>

      {open && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-5">
          <section
            role="dialog"
            aria-label="Owner panel"
            className="w-full max-w-3xl border border-yellow-400/50 bg-surface p-5 sm:p-7"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Crown aria-hidden="true" className="size-5 text-yellow-300" />
                <h2 className="text-lg font-semibold text-white">
                  Owner panel
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-xs text-muted hover:text-white"
              >
                Close
              </button>
            </div>

            <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.18em] text-yellow-300">
              Banned players
            </p>

            {loading && (
              <p className="mt-4 text-xs text-muted">Loading...</p>
            )}
            {error && (
              <p role="alert" className="mt-4 text-xs text-red-400">
                {error}
              </p>
            )}

            <div className="mt-4 grid gap-px bg-line sm:grid-cols-2">
              {data?.items.map((item) => (
                <div key={item.username} className="bg-surface p-4">
                  <Link
                    href={`/profile/${encodeURIComponent(item.username)}`}
                    className="text-sm font-semibold text-white hover:text-accent hover:underline"
                  >
                    {item.username}
                  </Link>
                  <p className="mt-2 text-xs text-muted">
                    {formatMetric(item.wpm)} WPM · {item.word}
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      await account.unbanPlayer(item.username);
                      await loadPage(page);
                    }}
                    className="mt-4 h-9 w-full border border-emerald-500/50 text-xs text-emerald-300"
                  >
                    Unban player
                  </button>
                </div>
              ))}
            </div>

            {data?.items.length === 0 && !loading && (
              <p className="mt-4 text-xs text-muted">
                No banned players.
              </p>
            )}

            <div className="mt-5 flex items-center justify-between">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => void loadPage(page - 1)}
                className="text-xs text-muted disabled:opacity-40"
              >
                Previous
              </button>
              <span className="font-mono text-xs text-muted">
                Page {page} / {data?.page_count ?? 1}
              </span>
              <button
                type="button"
                disabled={data !== null && page >= data.page_count}
                onClick={() => void loadPage(page + 1)}
                className="text-xs text-muted disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

function formatMetric(value: number): string {
  return Number.isFinite(value) ? value.toFixed(1) : "0.0";
}

function AuthPanel({ account }: { account: Account }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    if (mode === "signup") {
      const usernameError = validateUsername(username);
      if (usernameError) {
        setFormError(usernameError);
        return;
      }
    }

    const passwordError = validatePassword(password);
    if (passwordError) {
      setFormError(passwordError);
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFormError("Enter a valid email address.");
      return;
    }

    setSubmitting(true);

    try {
      if (mode === "signup") {
        await account.signUp(email, password, username);
      } else {
        await account.signIn(email, password);
      }
    } catch (caughtError) {
      setFormError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to authenticate.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md border border-line bg-surface p-6 sm:p-8">
      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
        Account required
      </p>
      <h1 className="mt-3 text-2xl font-semibold text-white">
        {mode === "login" ? "Welcome back" : "Create your account"}
      </h1>
      <p className="mt-3 text-sm leading-6 text-muted">
        Sign in to save stats and use the platform.
      </p>

      <div className="mt-6 grid grid-cols-2 gap-1 bg-surface-raised p-1">
        <button
          type="button"
          aria-pressed={mode === "login"}
          onClick={() => {
            setMode("login");
            setFormError(null);
          }}
          className={`h-10 text-xs ${
            mode === "login"
              ? "bg-foreground text-background"
              : "text-muted hover:text-white"
          }`}
        >
          Log in
        </button>
        <button
          type="button"
          aria-pressed={mode === "signup"}
          onClick={() => {
            setMode("signup");
            setFormError(null);
          }}
          className={`h-10 text-xs ${
            mode === "signup"
              ? "bg-foreground text-background"
              : "text-muted hover:text-white"
          }`}
        >
          Sign up
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        {mode === "signup" && (
          <label className="block">
            <span className="text-xs text-muted-strong">Username</span>
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              maxLength={16}
              className="mt-2 h-11 w-full border border-line bg-background px-3 text-sm text-white outline-none focus:border-accent"
            />
          </label>
        )}
        <label className="block">
          <span className="text-xs text-muted-strong">Email</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            className="mt-2 h-11 w-full border border-line bg-background px-3 text-sm text-white outline-none focus:border-accent"
          />
        </label>
        <label className="block">
          <span className="text-xs text-muted-strong">Password</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={
              mode === "signup" ? "new-password" : "current-password"
            }
            maxLength={24}
            className="mt-2 h-11 w-full border border-line bg-background px-3 text-sm text-white outline-none focus:border-accent"
          />
          {mode === "signup" && (
            <span className="mt-2 block text-[10px] leading-4 text-muted">
              3–24 letters/numbers, one capital letter and one number.
            </span>
          )}
        </label>

        {formError && (
          <p role="alert" className="text-xs leading-5 text-red-400">
            {formError}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="h-11 w-full bg-foreground text-xs font-semibold text-background transition-opacity disabled:opacity-60"
        >
          {submitting
            ? "Please wait..."
            : mode === "signup"
              ? "Create account"
              : "Log in"}
        </button>
      </form>
    </div>
  );
}

export function AccountGate({ account }: { account: Account }) {
  if (account.loading) {
    return (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-background">
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">
          Loading account
        </p>
      </div>
    );
  }

  if (account.session && account.profile) {
    if (account.ban) {
      return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-background p-5">
          <div className="w-full max-w-lg border border-red-500/60 bg-red-950/40 p-6 text-center shadow-2xl sm:p-8">
            <ShieldBan
              aria-hidden="true"
              className="mx-auto size-12 text-red-400"
            />
            <p className="mt-5 font-mono text-[10px] uppercase tracking-[0.18em] text-red-400">
              403 · Access blocked
            </p>
            <h1 className="mt-4 text-3xl font-semibold text-red-300">
              Account banned
            </h1>
            <p className="mt-3 text-sm leading-6 text-red-200/80">
              Your account was blocked for exceeding the Spelling Bee WPM
              limit.
            </p>
            <div className="mt-6 border border-red-500/40 bg-red-950/50 p-4 text-left">
              <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-red-300">
                Violation
              </p>
              <p className="mt-2 text-sm text-white">
                {formatMetric(account.ban.wpm)} WPM on &quot;
                {account.ban.word}&quot;
              </p>
              <p className="mt-2 text-xs text-red-200/80">
                {account.ban.reason}
              </p>
            </div>
            <a
              href="https://discord.gg/zFkwVgCX8c"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 flex h-11 items-center justify-center bg-indigo-500 text-xs font-semibold text-white transition-colors hover:bg-indigo-400"
            >
              Join Discord to appeal
            </a>
            <button
              type="button"
              onClick={() => void account.signOut()}
              className="mt-4 text-xs text-muted hover:text-white"
            >
              Log out
            </button>
          </div>
        </div>
      );
    }

    return null;
  }

  if (account.session && !account.profile) {
    return (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-background p-5">
        <div className="w-full max-w-md border border-line bg-surface p-6 text-center">
          <p className="text-sm font-semibold text-white">
            Account setup incomplete
          </p>
          <p className="mt-3 text-xs leading-5 text-muted">
            {account.error ??
              "Run the Supabase account migration before continuing."}
          </p>
          <button
            type="button"
            onClick={() => void account.retrySetup()}
            className="mt-5 h-10 border border-line px-4 text-xs text-muted transition-colors hover:text-white"
          >
            Retry account setup
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-background p-5">
      <AuthPanel account={account} />
    </div>
  );
}

export function AccountButton({ account }: { account: Account }) {
  const [open, setOpen] = useState(false);
  const [statsMode, setStatsMode] = useState<"typing" | "spelling">(
    "typing",
  );

  if (!account.session || !account.profile) {
    return null;
  }

  const stats = account.stats;

  return (
    <>
      <div className="flex items-center gap-1">
        <Link
          href={`/profile/${encodeURIComponent(account.profile.username)}`}
          aria-label={`View ${account.profile.username}'s profile`}
          className="flex h-11 items-center gap-3 border border-line bg-surface px-4 text-xs text-white hover:border-line-strong"
        >
          <UserRound aria-hidden="true" className="size-4 text-accent" />
          <span className="hidden sm:inline">{account.profile.username}</span>
        </Link>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-label="Open account menu"
          aria-expanded={open}
          className="flex size-11 items-center justify-center border border-line bg-surface text-muted hover:text-white"
        >
          <Ellipsis aria-hidden="true" className="size-4" />
        </button>
      </div>

      {open && (
        <section
          role="dialog"
          aria-label="Account statistics"
          className="absolute right-0 top-14 z-40 w-[calc(100vw-40px)] max-w-md border border-line bg-surface p-5 shadow-2xl"
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted">
                account
              </p>
              <Link
                href={`/profile/${encodeURIComponent(account.profile.username)}`}
                className="mt-2 block text-lg font-semibold text-white hover:text-accent hover:underline"
              >
                {account.profile.username}
              </Link>
            </div>
            <button
              type="button"
              onClick={() => void account.signOut()}
              className="flex items-center gap-2 text-xs text-muted hover:text-white"
            >
              <LogOut aria-hidden="true" className="size-3.5" />
              log out
            </button>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-1 bg-surface-raised p-1">
            <button
              type="button"
              aria-pressed={statsMode === "typing"}
              onClick={() => setStatsMode("typing")}
              className={`h-9 text-xs ${
                statsMode === "typing"
                  ? "bg-foreground text-background"
                  : "text-muted hover:text-white"
              }`}
            >
              Typing Test
            </button>
            <button
              type="button"
              aria-pressed={statsMode === "spelling"}
              onClick={() => setStatsMode("spelling")}
              className={`h-9 text-xs ${
                statsMode === "spelling"
                  ? "bg-foreground text-background"
                  : "text-muted hover:text-white"
              }`}
            >
              Spelling Bee
            </button>
          </div>

          {statsMode === "typing" ? (
            <div className="mt-5 grid grid-cols-2 gap-px bg-line">
              {[
                [
                  "tests completed",
                  stats?.typing_tests_completed.toString() ?? "0",
                ],
                [
                  "words typed",
                  stats?.typing_words_typed?.toString() ?? "0",
                ],
                [
                  "max WPM",
                  formatMetric(stats?.typing_max_wpm ?? 0),
                ],
                [
                  "average WPM",
                  formatMetric(stats?.typing_average_wpm ?? 0),
                ],
                [
                  "time typing",
                  formatElapsed(stats?.typing_time_ms ?? 0),
                ],
              ].map(([label, value]) => (
                <div key={label} className="bg-surface p-4">
                  <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted">
                    {label}
                  </p>
                  <p className="mt-2 text-lg text-white">{value}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-2 gap-px bg-line">
              {[
                [
                  "max WPM",
                  formatMetric(stats?.spelling_max_wpm ?? 0),
                ],
                [
                  "words typed",
                  stats?.spelling_words_typed.toString() ?? "0",
                ],
                [
                  "time typing",
                  formatElapsed(stats?.spelling_time_ms ?? 0),
                ],
                [
                  "average WPM",
                  formatMetric(stats?.spelling_average_wpm ?? 0),
                ],
              ].map(([label, value]) => (
                <div key={label} className="bg-surface p-4">
                  <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted">
                    {label}
                  </p>
                  <p className="mt-2 text-lg text-white">{value}</p>
                </div>
              ))}
            </div>
          )}

          <Link
            href="/leaderboard"
            className="mt-5 block border-t border-line pt-4 text-xs text-accent hover:text-white"
          >
            View global leaderboard
          </Link>
          <OwnerPanel account={account} />
        </section>
      )}
    </>
  );
}
