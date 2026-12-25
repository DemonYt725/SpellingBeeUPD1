"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { useAccount } from "@/hooks/use-account";
import {
  validatePassword,
  validateUsername,
} from "@/lib/account-validation";
import {
  useOnlinePlayers,
  type OnlinePlayers,
} from "@/hooks/use-online-players";
import type {
  AdminCoinGrantStatus,
  AdminUser,
  AutoBanThresholdOverride,
  BannedPlayersPage,
} from "@/lib/supabase/types";
import {
  Crown,
  Coins,
  Ellipsis,
  LogOut,
  ShieldBan,
  Users,
  UserRound,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";

type Account = ReturnType<typeof useAccount>;
type CoinGrantAmount = 250 | 500 | 1000 | 2500;

function parseCoinGrantAmount(value: string): CoinGrantAmount | null {
  switch (value) {
    case "250":
      return 250;
    case "500":
      return 500;
    case "1000":
      return 1000;
    case "2500":
      return 2500;
    default:
      return null;
  }
}

function formatElapsed(milliseconds: number): string {
  const seconds = Math.round(Math.max(0, milliseconds) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = Math.floor(seconds % 60);

  return `${hours}:${minutes.toString().padStart(2, "0")}:${remainingSeconds
    .toString()
    .padStart(2, "0")}`;
}

export function ShopCoinBalance({ account }: { account: Account }) {
  if (
    usePathname() !== "/shop" ||
    !account.session ||
    !account.profile
  ) {
    return null;
  }

  return (
    <div className="mx-auto flex w-full max-w-[1900px] justify-end px-5 pt-3 sm:px-8 lg:px-10">
      <div
        aria-live="polite"
        title={account.coinBalanceError ?? undefined}
        className="flex h-11 items-center gap-3 border border-line bg-surface px-4 text-xs"
      >
        <Coins
          aria-hidden="true"
          className={`size-4 ${
            account.coinBalance === null ? "text-muted" : "text-amber-300"
          }`}
        />
        <span
          className={`font-mono ${
            account.coinBalance === null ? "text-muted" : "text-amber-300"
          }`}
        >
          {account.coinBalance === null
            ? "coins unavailable"
            : `${account.coinBalance.toLocaleString()} coins`}
        </span>
      </div>
    </div>
  );
}

function OwnerPanel({
  account,
  onlinePlayers,
}: {
  account: Account;
  onlinePlayers: OnlinePlayers;
}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<BannedPlayersPage | null>(null);
  const [adminUsers, setAdminUsers] = useState<AdminUser[] | null>(null);
  const [adminListError, setAdminListError] = useState<string | null>(null);
  const [adminActionError, setAdminActionError] = useState<string | null>(null);
  const [adminUsername, setAdminUsername] = useState("");
  const [adminSubmitting, setAdminSubmitting] = useState(false);
  const [removingAdminId, setRemovingAdminId] = useState<string | null>(null);
  const [thresholdOverrides, setThresholdOverrides] = useState<
    AutoBanThresholdOverride[] | null
  >(null);
  const [coinGrantStatus, setCoinGrantStatus] =
    useState<AdminCoinGrantStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [thresholdError, setThresholdError] = useState<string | null>(null);
  const [banUsername, setBanUsername] = useState("");
  const [banSubmitting, setBanSubmitting] = useState(false);
  const [coinGrantUsername, setCoinGrantUsername] = useState("");
  const [coinGrantAmount, setCoinGrantAmount] =
    useState<CoinGrantAmount>(250);
  const [coinGrantSubmitting, setCoinGrantSubmitting] = useState(false);
  const [coinGrantError, setCoinGrantError] = useState<string | null>(null);
  const [coinGrantSuccess, setCoinGrantSuccess] = useState<string | null>(null);
  const [thresholdUsername, setThresholdUsername] = useState("");
  const [thresholdWpm, setThresholdWpm] = useState("400");
  const [thresholdSubmitting, setThresholdSubmitting] = useState(false);
  const isOwner = account.profile?.is_owner === true;
  const [unbanUsername, setUnbanUsername] = useState<string | null>(null);
  const [unbanConfirmation, setUnbanConfirmation] = useState<
    Record<string, string>
  >({});
  const getBannedPlayers = account.getBannedPlayers;
  const getAutoBanThresholdOverrides = account.getAutoBanThresholdOverrides;
  const getAdminUsers = account.getAdminUsers;
  const getAdminCoinGrantStatus = account.getAdminCoinGrantStatus;

  const loadAdminUsers = useCallback(async () => {
    setAdminListError(null);

    try {
      setAdminUsers(await getAdminUsers());
    } catch (caughtError) {
      setAdminListError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load administrators.",
      );
    }
  }, [getAdminUsers]);

  const loadCoinGrantStatus = useCallback(async () => {
    setCoinGrantError(null);

    try {
      setCoinGrantStatus(await getAdminCoinGrantStatus());
    } catch (caughtError) {
      setCoinGrantStatus(null);
      setCoinGrantError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load the daily coin grant limit.",
      );
    }
  }, [getAdminCoinGrantStatus]);

  const loadThresholdOverrides = useCallback(async () => {
    setThresholdError(null);

    try {
      setThresholdOverrides(await getAutoBanThresholdOverrides());
    } catch (caughtError) {
      setThresholdError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to load automatic-ban thresholds.",
      );
    }
  }, [getAutoBanThresholdOverrides]);

  const loadPage = useCallback(
    async (nextPage: number) => {
      setLoading(true);
      setError(null);

      try {
        let nextData = await getBannedPlayers(nextPage);
        if (nextData.items.length === 0 && nextPage > nextData.page_count) {
          nextData = await getBannedPlayers(nextData.page_count);
        }
        setData(nextData);
        setPage(nextData.page);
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
    if (!open) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  const handleBan = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setActionError(null);
    setBanSubmitting(true);

    try {
      const banned = await account.banPlayer(banUsername);
      if (!banned) {
        throw new Error("No player has that exact username.");
      }

      setBanUsername("");
      await loadPage(1);
    } catch (caughtError) {
      setActionError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to ban this player.",
      );
    } finally {
      setBanSubmitting(false);
    }
  };

  const handleCoinGrant = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCoinGrantError(null);
    setCoinGrantSuccess(null);
    setCoinGrantSubmitting(true);

    const amount = coinGrantAmount;
    try {
      const granted = await account.grantCoins(coinGrantUsername, amount);
      if (!granted) {
        throw new Error("No player has that exact username.");
      }

      setCoinGrantSuccess(
        `Granted ${amount.toLocaleString()} coins to ${coinGrantUsername}.`,
      );
      setCoinGrantUsername("");
      await loadCoinGrantStatus();
    } catch (caughtError) {
      const grantError =
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to grant coins to this player.";
      await loadCoinGrantStatus();
      setCoinGrantError(
        grantError,
      );
    } finally {
      setCoinGrantSubmitting(false);
    }
  };

  const handleAddAdmin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAdminActionError(null);
    setAdminSubmitting(true);

    try {
      const saved = await account.setUserAdmin(adminUsername, true);
      if (!saved) {
        throw new Error("No player has that exact username.");
      }

      setAdminUsername("");
      await loadAdminUsers();
    } catch (caughtError) {
      setAdminActionError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to add this administrator.",
      );
    } finally {
      setAdminSubmitting(false);
    }
  };

  const handleRemoveAdmin = async (admin: AdminUser) => {
    setAdminActionError(null);
    setRemovingAdminId(admin.user_id);

    try {
      const removed = await account.setUserAdmin(admin.username, false);
      if (!removed) {
        throw new Error("This administrator no longer exists.");
      }

      await loadAdminUsers();
    } catch (caughtError) {
      setAdminActionError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to remove this administrator.",
      );
    } finally {
      setRemovingAdminId(null);
    }
  };

  const handleSaveThreshold = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setActionError(null);
    setThresholdSubmitting(true);

    try {
      const saved = await account.setAutoBanThreshold(
        thresholdUsername,
        Number(thresholdWpm),
      );
      if (!saved) {
        throw new Error("No player has that exact username.");
      }

      setThresholdUsername("");
      await loadThresholdOverrides();
    } catch (caughtError) {
      setActionError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to update this player's automatic-ban threshold.",
      );
    } finally {
      setThresholdSubmitting(false);
    }
  };

  const handleUnban = async (username: string) => {
    setActionError(null);
    setUnbanUsername(username);

    try {
      const unbanned = await account.unbanPlayer(username);
      if (!unbanned) {
        throw new Error("That player is no longer banned.");
      }

      setUnbanConfirmation((current) => ({ ...current, [username]: "" }));
      await loadPage(page);
    } catch (caughtError) {
      setActionError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to unban this player.",
      );
    } finally {
      setUnbanUsername(null);
    }
  };

  if (!account.isAdmin) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setPage(1);
          void loadPage(1);
          void loadThresholdOverrides();
          void loadCoinGrantStatus();
          if (isOwner) {
            void loadAdminUsers();
          }
        }}
        className="mt-4 flex h-10 w-full items-center justify-center gap-2 border border-yellow-400/40 text-xs text-yellow-300"
      >
        {isOwner ? (
          <Crown aria-hidden="true" className="size-4" />
        ) : (
          <Users aria-hidden="true" className="size-4" />
        )}
        {isOwner ? "Owner panel" : "Admin panel"}
      </button>

      {open && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-5"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-label={isOwner ? "Owner panel" : "Admin panel"}
            aria-modal="true"
            className="flex max-h-[calc(100dvh-2.5rem)] w-full max-w-5xl flex-col gap-3 overflow-y-auto md:flex-row md:overflow-visible"
            onClick={(event) => event.stopPropagation()}
          >
            <aside
              aria-label="Players online"
              className="flex max-h-44 shrink-0 flex-col border border-emerald-500/40 bg-surface p-4 md:max-h-[calc(100dvh-2.5rem)] md:w-52"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users aria-hidden="true" className="size-4 text-emerald-300" />
                  <h2 className="text-xs font-semibold text-white">
                    Players online
                  </h2>
                </div>
                <span className="font-mono text-xs text-emerald-300">
                  {onlinePlayers.count ?? "…"}
                </span>
              </div>
              <div
                aria-live="polite"
                className="mt-3 min-h-0 flex-1 space-y-1 overflow-y-auto"
              >
                {onlinePlayers.error ? (
                  <p role="alert" className="text-xs leading-5 text-amber-300">
                    Presence unavailable: {onlinePlayers.error}
                  </p>
                ) : onlinePlayers.count === null ? (
                  <p className="text-xs text-muted">Connecting...</p>
                ) : onlinePlayers.players.length === 0 ? (
                  <p className="text-xs text-muted">No players online.</p>
                ) : (
                  onlinePlayers.players.map((player) => (
                    <Link
                      key={player.userId}
                      href={`/profile/${encodeURIComponent(player.username)}`}
                      className="block truncate px-2 py-1.5 text-xs text-muted hover:bg-surface-raised hover:text-white"
                    >
                      {player.username}
                    </Link>
                  ))
                )}
              </div>
            </aside>

            <section
              className="max-h-[calc(100dvh-2.5rem)] w-full min-w-0 flex-1 overflow-y-auto border border-yellow-400/50 bg-surface p-5 sm:p-7"
            >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {isOwner ? (
                  <Crown aria-hidden="true" className="size-5 text-yellow-300" />
                ) : (
                  <Users aria-hidden="true" className="size-5 text-yellow-300" />
                )}
                <h2 className="text-lg font-semibold text-white">
                  {isOwner ? "Owner panel" : "Admin panel"}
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
              Automatic-ban WPM overrides
            </p>
            <p className="mt-2 text-xs leading-5 text-muted">
              Players below use their selected WPM instead of the default 400 WPM threshold.
            </p>
            <form
              onSubmit={handleSaveThreshold}
              className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto]"
            >
              <label className="min-w-0">
                <span className="sr-only">Exact username for threshold</span>
                <input
                  type="text"
                  value={thresholdUsername}
                  onChange={(event) => setThresholdUsername(event.target.value)}
                  autoComplete="off"
                  placeholder="Type the exact username"
                  className="h-10 w-full border border-line bg-background px-3 text-xs text-white outline-none focus:border-yellow-300"
                />
              </label>
              <label>
                <span className="sr-only">Automatic-ban WPM threshold</span>
                <select
                  value={thresholdWpm}
                  onChange={(event) => setThresholdWpm(event.target.value)}
                  className="h-10 w-full border border-line bg-background px-3 text-xs text-white outline-none focus:border-yellow-300"
                >
                  {[400, 500, 550, 600, 650, 700, 750, 800].map((wpm) => (
                    <option key={wpm} value={wpm}>
                      {wpm} WPM
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                disabled={
                  thresholdSubmitting ||
                  !thresholdUsername ||
                  thresholdUsername.trim() !== thresholdUsername
                }
                className="h-10 border border-yellow-400/40 px-4 text-xs text-yellow-300 disabled:opacity-40"
              >
                {thresholdSubmitting ? "Saving..." : "Save threshold"}
              </button>
            </form>

            {thresholdError && (
              <p role="alert" className="mt-3 text-xs text-red-400">
                {thresholdError}
              </p>
            )}
            {thresholdOverrides && thresholdOverrides.length > 0 ? (
              <div className="mt-4 grid gap-px bg-line sm:grid-cols-2">
                {thresholdOverrides.map((override) => (
                  <div
                    key={override.username}
                    className="flex items-center justify-between gap-3 bg-surface p-3"
                  >
                    <Link
                      href={`/profile/${encodeURIComponent(override.username)}`}
                      className="truncate text-xs font-semibold text-white hover:text-accent hover:underline"
                    >
                      {override.username}
                    </Link>
                    <span className="shrink-0 font-mono text-xs text-yellow-300">
                      {override.threshold_wpm} WPM
                    </span>
                  </div>
                ))}
              </div>
            ) : thresholdOverrides && !thresholdError ? (
              <p className="mt-4 text-xs text-muted">
                No player-specific thresholds.
              </p>
            ) : null}

            {isOwner && (
              <>
                <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.18em] text-yellow-300">
                  Administrators
                </p>
                <p className="mt-2 text-xs leading-5 text-muted">
                  Only the owner can add or remove administrators. Admins
                  cannot ban or unban other administrators.
                </p>
                <form
                  onSubmit={handleAddAdmin}
                  className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]"
                >
                  <label className="min-w-0">
                    <span className="sr-only">
                      Exact username to make an administrator
                    </span>
                    <input
                      type="text"
                      value={adminUsername}
                      onChange={(event) => setAdminUsername(event.target.value)}
                      autoComplete="off"
                      placeholder="Type the exact username"
                      className="h-10 w-full border border-line bg-background px-3 text-xs text-white outline-none focus:border-yellow-300"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={
                      adminSubmitting ||
                      !adminUsername ||
                      adminUsername.trim() !== adminUsername
                    }
                    className="h-10 border border-yellow-400/40 px-4 text-xs text-yellow-300 disabled:opacity-40"
                  >
                    {adminSubmitting ? "Saving..." : "Make administrator"}
                  </button>
                </form>
                {adminActionError && (
                  <p role="alert" className="mt-3 text-xs text-red-400">
                    {adminActionError}
                  </p>
                )}
                {adminListError && (
                  <p role="alert" className="mt-3 text-xs text-red-400">
                    {adminListError}
                  </p>
                )}
                {adminUsers && adminUsers.length > 0 ? (
                  <div className="mt-4 grid gap-px bg-line sm:grid-cols-2">
                    {adminUsers.map((admin) => (
                      <div
                        key={admin.user_id}
                        className="flex items-center justify-between gap-3 bg-surface p-3"
                      >
                        <Link
                          href={`/profile/${encodeURIComponent(admin.username)}`}
                          className="truncate text-xs font-semibold text-white hover:text-accent hover:underline"
                        >
                          {admin.username}
                        </Link>
                        <button
                          type="button"
                          disabled={removingAdminId !== null}
                          onClick={() => void handleRemoveAdmin(admin)}
                          className="shrink-0 text-xs text-red-300 hover:text-red-200 disabled:opacity-40"
                        >
                          {removingAdminId === admin.user_id
                            ? "Removing..."
                            : "Remove"}
                        </button>
                      </div>
                    ))}
                  </div>
                ) : adminUsers && !adminListError ? (
                  <p className="mt-4 text-xs text-muted">
                    No administrators yet.
                  </p>
                ) : null}
              </>
            )}

            <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.18em] text-yellow-300">
              Grant coins
            </p>
            <div className="mt-2 flex items-center justify-between gap-3 text-xs text-muted">
              <p aria-live="polite">
                {coinGrantStatus
                  ? `${coinGrantStatus.granted_today.toLocaleString()} granted today · ${coinGrantStatus.remaining_today.toLocaleString()} of 10,000 remaining (UTC)`
                  : "Daily grant allowance unavailable"}
              </p>
              <button
                type="button"
                onClick={() => void loadCoinGrantStatus()}
                className="shrink-0 text-accent hover:text-white"
              >
                Refresh
              </button>
            </div>
            <form
              onSubmit={handleCoinGrant}
              className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto]"
            >
              <label className="min-w-0">
                <span className="sr-only">Exact username to grant coins to</span>
                <input
                  type="text"
                  value={coinGrantUsername}
                  onChange={(event) => setCoinGrantUsername(event.target.value)}
                  autoComplete="off"
                  placeholder="Type the exact username"
                  className="h-10 w-full border border-line bg-background px-3 text-xs text-white outline-none focus:border-yellow-300"
                />
              </label>
              <label>
                <span className="sr-only">Coin grant amount</span>
                <select
                  value={coinGrantAmount}
                  onChange={(event) => {
                    const amount = parseCoinGrantAmount(event.target.value);
                    if (amount !== null) {
                      setCoinGrantAmount(amount);
                    }
                  }}
                  className="h-10 w-full border border-line bg-background px-3 text-xs text-white outline-none focus:border-yellow-300"
                >
                  {[250, 500, 1000, 2500].map((amount) => (
                    <option
                      key={amount}
                      value={amount}
                      disabled={
                        coinGrantStatus === null ||
                        amount > coinGrantStatus.remaining_today
                      }
                    >
                      {amount.toLocaleString()} coins
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                disabled={
                  coinGrantSubmitting ||
                  coinGrantStatus === null ||
                  coinGrantAmount > coinGrantStatus.remaining_today ||
                  !coinGrantUsername ||
                  coinGrantUsername.trim() !== coinGrantUsername
                }
                className="h-10 border border-yellow-400/40 px-4 text-xs text-yellow-300 disabled:opacity-40"
              >
                {coinGrantSubmitting ? "Granting..." : "Grant coins"}
              </button>
            </form>

            {coinGrantError && (
              <p role="alert" className="mt-3 text-xs text-red-400">
                {coinGrantError}
              </p>
            )}
            {coinGrantSuccess && (
              <p role="status" className="mt-3 text-xs text-emerald-300">
                {coinGrantSuccess}
              </p>
            )}

            <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.18em] text-yellow-300">
              Banned players
            </p>

            <form onSubmit={handleBan} className="mt-4 flex flex-col gap-2 sm:flex-row">
              <label className="min-w-0 flex-1">
                <span className="sr-only">Exact username to ban</span>
                <input
                  type="text"
                  value={banUsername}
                  onChange={(event) => setBanUsername(event.target.value)}
                  autoComplete="off"
                  placeholder="Type the exact username"
                  className="h-10 w-full border border-line bg-background px-3 text-xs text-white outline-none focus:border-yellow-300"
                />
              </label>
              <button
                type="submit"
                disabled={
                  banSubmitting ||
                  !banUsername ||
                  banUsername.trim() !== banUsername
                }
                className="h-10 border border-red-500/50 px-4 text-xs text-red-300 disabled:opacity-40"
              >
                {banSubmitting ? "Banning..." : "Ban player"}
              </button>
            </form>

            {actionError && (
              <p role="alert" className="mt-3 text-xs text-red-400">
                {actionError}
              </p>
            )}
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
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href={`/profile/${encodeURIComponent(item.username)}`}
                      className="truncate text-sm font-semibold text-white hover:text-accent hover:underline"
                    >
                      {item.username}
                    </Link>
                    {item.is_owner ? (
                      <span className="font-mono text-[9px] uppercase text-yellow-300">
                        Owner
                      </span>
                    ) : item.is_admin ? (
                      <span className="font-mono text-[9px] uppercase text-yellow-300">
                        Admin
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-2 text-xs text-muted">
                    {formatMetric(item.wpm)} WPM · {item.word}
                  </p>
                  {!isOwner && (item.is_admin || item.is_owner) ? (
                    <p className="mt-4 text-xs text-muted">
                      Only the owner can unban administrators.
                    </p>
                  ) : (
                    <>
                      <label className="mt-4 block">
                        <span className="sr-only">
                          Type {item.username} to confirm unban
                        </span>
                        <input
                          type="text"
                          value={unbanConfirmation[item.username] ?? ""}
                          onChange={(event) =>
                            setUnbanConfirmation((current) => ({
                              ...current,
                              [item.username]: event.target.value,
                            }))
                          }
                          autoComplete="off"
                          placeholder={`Type ${item.username} to unban`}
                          className="h-9 w-full border border-line bg-background px-3 text-xs text-white outline-none focus:border-emerald-400"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={
                          unbanUsername !== null ||
                          unbanConfirmation[item.username] !== item.username
                        }
                        onClick={() => void handleUnban(item.username)}
                        className="mt-2 h-9 w-full border border-emerald-500/50 text-xs text-emerald-300 disabled:opacity-40"
                      >
                        {unbanUsername === item.username
                          ? "Unbanning..."
                          : "Unban player"}
                      </button>
                    </>
                  )}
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
                disabled={loading || page <= 1}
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
                disabled={
                  loading || (data !== null && page >= data.page_count)
                }
                onClick={() => void loadPage(page + 1)}
                className="text-xs text-muted disabled:opacity-40"
              >
                Next
              </button>
            </div>
            </section>
          </div>
        </div>,
        document.body,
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

export function BanBlocker({ account }: { account: Account }) {
  if (!account.session) {
    return null;
  }

  if (account.banCheckLoading) {
    return createPortal(
      <div className="fixed inset-0 z-[90] flex items-center justify-center bg-background p-5">
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">
          Checking account access
        </p>
      </div>,
      document.body,
    );
  }

  if (!account.ban && !account.error) {
    return null;
  }

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-background p-5">
      <div className="my-auto w-full max-w-lg border border-red-500/60 bg-red-950/40 p-6 text-center shadow-2xl sm:p-8">
        {account.ban ? (
          <>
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
              This account has been permanently blocked from the website.
            </p>
            <div className="mt-6 border border-red-500/40 bg-red-950/50 p-4 text-left">
              <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-red-300">
                Ban details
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
              href="https://discord.gg/6PxySpnXpu"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 flex h-11 items-center justify-center bg-indigo-500 text-xs font-semibold text-white transition-colors hover:bg-indigo-400"
            >
              Join Discord to appeal
            </a>
          </>
        ) : (
          <>
            <ShieldBan
              aria-hidden="true"
              className="mx-auto size-12 text-red-400"
            />
            <h1 className="mt-4 text-xl font-semibold text-red-300">
              Unable to verify account status
            </h1>
            <p role="alert" className="mt-3 text-sm leading-6 text-red-200/80">
              {account.error}
            </p>
            <button
              type="button"
              onClick={() => void account.retrySetup()}
              className="mt-6 h-11 border border-line px-5 text-xs text-white hover:border-line-strong"
            >
              Retry
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => void account.signOut()}
          className="mt-4 text-xs text-muted hover:text-white"
        >
          Log out
        </button>
      </div>
    </div>,
    document.body,
  );
}

export function AccountButton({ account }: { account: Account }) {
  const [open, setOpen] = useState(false);
  const [statsMode, setStatsMode] = useState<"typing" | "spelling">(
    "typing",
  );
  const onlineIdentity =
    account.session && account.profile && !account.ban
      ? {
          userId: account.session.user.id,
          username: account.profile.username,
        }
      : null;
  const onlinePlayers = useOnlinePlayers(
    onlineIdentity?.userId ?? null,
    onlineIdentity?.username ?? null,
  );

  if (!account.session || !account.profile) {
    return null;
  }

  const stats = account.stats;

  return (
    <>
      <div className="flex items-center gap-1">
        <a
          href="https://discord.gg/6PxySpnXpu"
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-11 items-center border border-indigo-400/40 bg-indigo-500/10 px-3 text-xs font-semibold text-indigo-200 transition-colors hover:border-indigo-300 hover:bg-indigo-500/20"
        >
          Join Discord server
        </a>
        <div className="flex flex-col items-end">
          <Link
            href={`/profile/${encodeURIComponent(account.profile.username)}`}
            aria-label={`View ${account.profile.username}'s profile`}
            className="flex h-11 items-center gap-3 border border-line bg-surface px-4 text-xs text-white hover:border-line-strong"
          >
            <UserRound aria-hidden="true" className="size-4 text-accent" />
            <span className="hidden sm:inline">{account.profile.username}</span>
          </Link>
        </div>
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
          <OwnerPanel account={account} onlinePlayers={onlinePlayers} />
        </section>
      )}
    </>
  );
}
