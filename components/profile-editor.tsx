"use client";

import { PlayerBadgeLabel } from "@/components/player-badge-label";
import { useAccount } from "@/hooks/use-account";
import { validateUsername } from "@/lib/account-validation";
import type { BadgeCode, PlayerBadge } from "@/lib/supabase/types";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

const USERNAME_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000;

interface ProfileEditorProps {
  profileId: string;
  username: string;
  usernameChangedAt: string | null;
  badges: PlayerBadge[];
  featuresAvailable: boolean;
}

export function ProfileEditor({
  profileId,
  username,
  usernameChangedAt,
  badges,
  featuresAvailable,
}: ProfileEditorProps) {
  const account = useAccount();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [usernameDraft, setUsernameDraft] = useState(username);
  const [currentTime, setCurrentTime] = useState<number | null>(null);
  const [equippedBadge, setEquippedBadge] = useState<BadgeCode | null>(
    badges.find((badge) => badge.is_equipped)?.badge_code ?? null,
  );
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isOwnProfile = account.session?.user.id === profileId;
  const nextUsernameChange = usernameChangedAt
    ? new Date(Date.parse(usernameChangedAt) + USERNAME_COOLDOWN_MS)
    : null;
  const cooldownActive =
    nextUsernameChange !== null &&
    (currentTime === null ||
      nextUsernameChange.getTime() > currentTime);

  useEffect(() => {
    const updateTime = () => setCurrentTime(Date.now());
    const initialTimer = window.setTimeout(updateTime, 0);
    const interval = window.setInterval(updateTime, 60_000);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, []);

  if (!isOwnProfile) {
    return (
      <h1 className="mt-3 flex flex-wrap items-center gap-2 break-words text-3xl font-semibold text-white">
        <Link
          href={`/profile/${encodeURIComponent(username)}`}
          className="hover:text-accent"
        >
          {username}
        </Link>
        <PlayerBadgeLabel badgeCode={equippedBadge} />
      </h1>
    );
  }

  if (!featuresAvailable) {
    return (
      <>
        <h1 className="mt-3 flex flex-wrap items-center gap-2 break-words text-3xl font-semibold text-white">
          <Link
            href={`/profile/${encodeURIComponent(username)}`}
            className="hover:text-accent"
          >
            {username}
          </Link>
        </h1>
        <p role="status" className="mt-4 text-xs leading-5 text-amber-300">
          Profile editing and badges will be available after the Supabase
          profile migration is applied.
        </p>
      </>
    );
  }

  const handleUsernameSubmit = async (
    event: FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setError(null);
    setStatus(null);

    const nextUsername = usernameDraft.trim();
    const usernameError = validateUsername(nextUsername);
    if (usernameError) {
      setError(usernameError);
      return;
    }
    if (nextUsername === username) {
      setError("Choose a different username.");
      return;
    }
    if (cooldownActive && nextUsernameChange) {
      setError(
        `You can change your username again on ${nextUsernameChange.toLocaleDateString()}.`,
      );
      return;
    }

    setBusy(true);
    try {
      await account.updateUsername(nextUsername);
      setUsernameDraft(nextUsername);
      window.dispatchEvent(new Event("account-profile-updated"));
      router.replace(`/profile/${encodeURIComponent(nextUsername)}`);
    } catch (caughtError: unknown) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to update your username.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordReset = async () => {
    setError(null);
    setStatus(null);
    setBusy(true);

    try {
      await account.requestPasswordReset();
      setStatus(
        "Password reset email sent. Follow its verification link to choose a new password.",
      );
    } catch (caughtError: unknown) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to send a password reset email.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleEquipBadge = async (badgeCode: BadgeCode | null) => {
    setError(null);
    setStatus(null);
    setBusy(true);

    try {
      await account.equipBadge(badgeCode);
      setEquippedBadge(badgeCode);
      setStatus(
        badgeCode
          ? "Badge equipped."
          : "Badge unequipped.",
      );
    } catch (caughtError: unknown) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to update your badge.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="flex flex-wrap items-center gap-2 break-words text-3xl font-semibold text-white">
          <Link
            href={`/profile/${encodeURIComponent(username)}`}
            className="hover:text-accent"
          >
            {username}
          </Link>
          <PlayerBadgeLabel badgeCode={equippedBadge} />
        </h1>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            setOpen((value) => !value);
            setError(null);
            setStatus(null);
          }}
          className="border border-line px-3 py-2 text-xs text-muted transition-colors hover:border-line-strong hover:text-white"
        >
          {open ? "Close editor" : "Edit"}
        </button>
      </div>

      {open && (
        <section
          aria-label="Edit profile"
          className="mt-6 grid gap-6 border border-line bg-surface p-5 sm:p-6"
        >
          <form onSubmit={handleUsernameSubmit}>
            <label
              htmlFor="profile-username"
              className="block text-sm font-medium text-white"
            >
              Username
            </label>
            <p className="mt-1 text-xs text-muted">
              Usernames can be changed once every 14 days.
              {cooldownActive &&
                nextUsernameChange &&
                ` Available ${nextUsernameChange.toLocaleDateString()}.`}
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                id="profile-username"
                value={usernameDraft}
                onChange={(event) => setUsernameDraft(event.target.value)}
                maxLength={16}
                autoComplete="username"
                className="h-10 min-w-0 flex-1 border border-line bg-background px-3 text-sm text-white outline-none focus:border-accent"
              />
              <button
                type="submit"
                disabled={busy || cooldownActive}
                className="h-10 border border-line px-4 text-xs text-white transition-colors hover:border-accent disabled:cursor-not-allowed disabled:opacity-50"
              >
                Save username
              </button>
            </div>
          </form>

          <section className="border-t border-line pt-5">
            <h2 className="text-sm font-medium text-white">Password</h2>
            <p className="mt-1 text-xs leading-5 text-muted">
              We&apos;ll email a verification link before you can set a new
              password.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePasswordReset()}
              className="mt-3 h-10 border border-line px-4 text-xs text-white transition-colors hover:border-accent disabled:opacity-50"
            >
              Send password reset email
            </button>
          </section>

          <section className="border-t border-line pt-5">
            <h2 className="text-sm font-medium text-white">Badges</h2>
            <p className="mt-1 text-xs leading-5 text-muted">
              Equip a badge to show it beside your name on your profile and
              in global chat.
            </p>
            {badges.length === 0 ? (
              <p className="mt-3 text-xs text-muted">
                You haven&apos;t earned any badges yet.
              </p>
            ) : (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {badges.map((badge) => (
                  <div
                    key={badge.badge_code}
                    className="flex items-center gap-2 border border-line px-3 py-2"
                  >
                    <PlayerBadgeLabel badgeCode={badge.badge_code} />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void handleEquipBadge(
                          equippedBadge === badge.badge_code
                            ? null
                            : badge.badge_code,
                        )
                      }
                      className="text-xs text-white hover:text-accent disabled:opacity-50"
                    >
                      {equippedBadge === badge.badge_code
                        ? "Unequip"
                        : "Equip"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {(error || status) && (
            <p
              role={error ? "alert" : "status"}
              className={`border-t border-line pt-4 text-xs leading-5 ${
                error ? "text-red-400" : "text-emerald-300"
              }`}
            >
              {error ?? status}
            </p>
          )}
        </section>
      )}
    </>
  );
}
