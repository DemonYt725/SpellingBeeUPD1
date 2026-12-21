"use client";

import { supabase } from "@/lib/supabase/client";
import { validatePassword } from "@/lib/account-validation";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [hasRecoverySession, setHasRecoverySession] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) {
        return;
      }

      setReady(true);
      setHasRecoverySession(Boolean(data.session));
      if (sessionError) {
        setError(sessionError.message);
      }
    }).catch((caughtError: unknown) => {
      if (active) {
        setReady(true);
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to verify this password reset link.",
        );
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (active && event === "PASSWORD_RECOVERY" && session) {
        setHasRecoverySession(true);
        setReady(true);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const passwordError = validatePassword(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!hasRecoverySession) {
      setError("This verification link is invalid or has expired.");
      return;
    }

    setBusy(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        throw updateError;
      }

      router.push("/");
    } catch (caughtError: unknown) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to update your password.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-[70vh] w-full max-w-xl items-center px-5 py-12 sm:px-8">
      <section className="w-full border border-line bg-surface p-6 sm:p-8">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
          Account security
        </p>
        <h1 className="mt-3 text-2xl font-semibold text-white">
          Set a new password
        </h1>
        {!ready ? (
          <p role="status" className="mt-4 text-sm text-muted">
            Verifying your email link...
          </p>
        ) : !hasRecoverySession ? (
          <>
            <p className="mt-4 text-sm leading-6 text-muted">
              This password reset link is invalid or has expired. Request a
              new one from your profile settings.
            </p>
            {error && (
              <p role="alert" className="mt-3 text-xs leading-5 text-red-400">
                {error}
              </p>
            )}
            <Link
              href="/"
              className="mt-6 inline-flex border border-line px-4 py-3 text-xs text-white hover:border-accent"
            >
              Return home
            </Link>
          </>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <label className="block">
              <span className="text-xs text-muted-strong">New password</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                maxLength={24}
                className="mt-2 h-11 w-full border border-line bg-background px-3 text-sm text-white outline-none focus:border-accent"
              />
            </label>
            <label className="block">
              <span className="text-xs text-muted-strong">
                Confirm new password
              </span>
              <input
                type="password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
                maxLength={24}
                className="mt-2 h-11 w-full border border-line bg-background px-3 text-sm text-white outline-none focus:border-accent"
              />
            </label>
            {error && (
              <p role="alert" className="text-xs leading-5 text-red-400">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="h-11 w-full bg-foreground text-xs font-semibold text-background disabled:opacity-60"
            >
              {busy ? "Updating..." : "Update password"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
