"use client";

import { supabase } from "@/lib/supabase/client";
import type {
  AdminCoinGrantStatus,
  AdminUser,
  ActiveBan,
  AutoBanThresholdOverride,
  BadgeCode,
  BannedPlayersPage,
  LeaderboardEntry,
  Profile,
  UserStats,
  WorldRecordLeaderboardEntry,
} from "@/lib/supabase/types";
import type { VisualUpgradeCode } from "@/lib/visual-upgrades";
import type { Session } from "@supabase/supabase-js";
import {
  useCallback,
  useEffect,
  useState,
} from "react";

export interface TypingResultInput {
  testMode: "time" | "words";
  amount: number;
  wordsTyped: number;
  wpm: number;
  rawWpm: number;
  accuracy: number;
  consistency: number;
  correctCharacters: number;
  incorrectCharacters: number;
  elapsedMs: number;
  coinSessionId: string | null;
  coinActivityCount: number;
}

export interface TypingResultSaveResult {
  coinsAwarded: number;
  coinError: string | null;
  coinBreakdown: {
    activeSeconds: number;
    accuracy: number;
    multiplier: number;
    baseCoins: number;
    perfectBonus: number;
    dailyBonus: number;
  } | null;
}

export interface SpellingWordInput {
  difficulty: string;
  challengeLength: number;
  word: string;
  wpm: number;
  elapsedMs: number;
}

export interface SpellingWordResult {
  banned: boolean;
  wpm: number;
  word: string;
  reason: string | null;
  world_record_claimed: boolean;
  coins_awarded: number;
  base_coins: number;
  word_length: number;
  letter_coins: number;
  speed_bonus_coins: number;
  completion_bonus: number;
  reward_limited: boolean;
  daily_bonus: number;
}

function formatSupabaseError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    const code =
      "code" in error && typeof error.code === "string"
        ? ` (${error.code})`
        : "";
    return `${error.message}${code}`;
  }

  return "Unable to load account data.";
}

export function useAccount() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [stats, setStats] = useState<UserStats | null>(null);
  const [coinBalance, setCoinBalance] = useState<number | null>(null);
  const [coinBalanceError, setCoinBalanceError] = useState<string | null>(null);
  const [ban, setBan] = useState<ActiveBan | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [banCheckLoading, setBanCheckLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshProfile = useCallback(async (userId: string) => {
    const { data, error: profileError } = await supabase
      .from("profiles")
      .select("id, username, created_at, updated_at, is_owner")
      .eq("id", userId)
      .single();

    if (profileError) {
      throw profileError;
    }

    setProfile(data);
  }, []);

  const refreshStats = useCallback(async (userId: string) => {
    const { data, error: statsError } = await supabase
      .from("user_stats")
      .select("*")
      .eq("user_id", userId)
      .single();

    if (statsError) {
      throw statsError;
    }

    setStats(data);
  }, []);

  const refreshCoinBalance = useCallback(async (userId: string) => {
    const { data, error: walletError } = await supabase
      .from("coin_wallets")
      .select("balance")
      .eq("user_id", userId)
      .maybeSingle();

    if (walletError) {
      setCoinBalance(null);
      setCoinBalanceError(formatSupabaseError(walletError));
      return;
    }

    if (!data) {
      setCoinBalance(null);
      setCoinBalanceError("Coin wallet is not available for this account.");
      return;
    }

    setCoinBalance(Number(data.balance));
    setCoinBalanceError(null);
  }, []);

  const refreshBan = useCallback(async () => {
    const { data, error: banError } =
      await supabase.schema("public").rpc("get_current_ban", {});

    if (banError) {
      throw banError;
    }

    setBan(data as ActiveBan | null);
  }, []);

  const refreshAdminStatus = useCallback(async () => {
    const { data, error: adminStatusError } =
      await supabase.schema("public").rpc("get_current_admin_status", {});

    if (adminStatusError) {
      throw adminStatusError;
    }

    setIsAdmin(data);
  }, []);

  const refreshAccount = useCallback(
    async (nextSession: Session | null) => {
      setSession(nextSession);
      setProfile(null);
      setStats(null);
      setCoinBalance(null);
      setCoinBalanceError(null);
      setBan(null);
      setIsAdmin(false);
      setError(null);
      setBanCheckLoading(Boolean(nextSession?.user.id));

      if (nextSession?.user.id) {
        void refreshCoinBalance(nextSession.user.id);
        try {
          await Promise.all([
            refreshProfile(nextSession.user.id),
            refreshStats(nextSession.user.id),
            refreshBan(),
            refreshAdminStatus(),
          ]);
        } catch {
          try {
            const { error: repairError } =
              await supabase.schema("public").rpc(
                "ensure_current_account",
              );

            if (repairError) {
              throw repairError;
            }

            await Promise.all([
              refreshProfile(nextSession.user.id),
              refreshStats(nextSession.user.id),
              refreshBan(),
              refreshAdminStatus(),
            ]);
          } catch (repairCaughtError) {
            setError(formatSupabaseError(repairCaughtError));
          }
        } finally {
          setBanCheckLoading(false);
        }
      } else {
        setBanCheckLoading(false);
      }
    },
    [
      refreshAdminStatus,
      refreshBan,
      refreshCoinBalance,
      refreshProfile,
      refreshStats,
    ],
  );

  useEffect(() => {
    let active = true;

    void supabase.auth.getSession().then(({ data }) => {
      if (!active) {
        return;
      }

      void refreshAccount(data.session).finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    }).catch(() => {
      if (active) {
        setError("Unable to load the account session.");
        setLoading(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) {
        return;
      }

      void refreshAccount(nextSession);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [refreshAccount]);

  useEffect(() => {
    const userId = session?.user.id;
    if (!userId) {
      return;
    }

    const handleCoinBalanceUpdate = () => {
      void refreshCoinBalance(userId);
    };

    window.addEventListener("coin-balance-updated", handleCoinBalanceUpdate);
    return () =>
      window.removeEventListener(
        "coin-balance-updated",
        handleCoinBalanceUpdate,
      );
  }, [refreshCoinBalance, session?.user.id]);

  const signUp = useCallback(
    async (email: string, password: string, username: string) => {
      setError(null);

      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { username },
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        throw signUpError;
      }

      if (!data.session) {
        const confirmationError = new Error(
          "Email confirmation is enabled in Supabase. Disable it to allow immediate account access.",
        );
        setError(confirmationError.message);
        throw confirmationError;
      }

      await refreshAccount(data.session);
    },
    [refreshAccount],
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      setError(null);

      const { data, error: signInError } =
        await supabase.auth.signInWithPassword({
          email,
          password,
        });

      if (signInError) {
        setError(signInError.message);
        throw signInError;
      }

      await refreshAccount(data.session);
    },
    [refreshAccount],
  );

  const signOut = useCallback(async () => {
    setError(null);
    const { error: signOutError } = await supabase.auth.signOut();

    if (signOutError) {
      setError(signOutError.message);
      throw signOutError;
    }

    await refreshAccount(null);
  }, [refreshAccount]);

  const retrySetup = useCallback(async () => {
    setError(null);
    await refreshAccount(session);
  }, [refreshAccount, session]);

  const updateUsername = useCallback(
    async (username: string) => {
      if (!session?.user.id) {
        throw new Error("Authentication required");
      }

      const { data, error: updateError } =
        await supabase.schema("public").rpc(
          "update_own_username",
          { p_username: username },
        );

      if (updateError) {
        throw updateError;
      }

      await refreshProfile(session.user.id);
      return data;
    },
    [refreshProfile, session],
  );

  const requestPasswordReset = useCallback(async () => {
    const email = session?.user.email;
    if (!email) {
      throw new Error("Your account does not have a verified email address.");
    }

    const { error: resetError } =
      await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/reset-password`,
      });

    if (resetError) {
      throw resetError;
    }
  }, [session]);

  const equipBadge = useCallback(async (badgeCode: BadgeCode | null) => {
    const { data, error: equipError } =
      await supabase.schema("public").rpc(
        "equip_player_badge",
        { p_badge_code: badgeCode },
      );

    if (equipError) {
      throw equipError;
    }
    if (!data) {
      throw new Error("Could not equip this badge.");
    }
  }, []);

  const buyFontCrate = useCallback(async () => {
    if (!session?.user.id) {
      throw new Error("Authentication required");
    }

    const { data, error: purchaseError } = await supabase
      .schema("public")
      .rpc("buy_font_crate");

    if (purchaseError) {
      throw purchaseError;
    }
    if (!data) {
      throw new Error("The font crate purchase returned no reward.");
    }

    window.dispatchEvent(new Event("coin-balance-updated"));
    window.dispatchEvent(new Event("font-inventory-updated"));
    return data;
  }, [session]);

  const buyColorCrate = useCallback(async () => {
    if (!session?.user.id) {
      throw new Error("Authentication required");
    }

    const { data, error: purchaseError } = await supabase
      .schema("public")
      .rpc("buy_color_crate");

    if (purchaseError) {
      throw purchaseError;
    }
    if (!data) {
      throw new Error("The color crate purchase returned no reward.");
    }

    window.dispatchEvent(new Event("coin-balance-updated"));
    window.dispatchEvent(new Event("visual-inventory-updated"));
    return data;
  }, [session]);

  const claimChristmasBundle = useCallback(async () => {
    if (!session?.user.id) {
      throw new Error("Authentication required");
    }

    const { data, error: claimError } = await supabase
      .schema("public")
      .rpc("claim_christmas_bundle");

    if (claimError) {
      throw claimError;
    }
    if (!data) {
      throw new Error("The Christmas bundle claim returned no result.");
    }

    window.dispatchEvent(new Event("font-inventory-updated"));
    window.dispatchEvent(new Event("visual-inventory-updated"));
    return data;
  }, [session]);

  const buyVisualUpgrade = useCallback(
    async (upgradeCode: VisualUpgradeCode) => {
      if (!session?.user.id) {
        throw new Error("Authentication required");
      }

      const { data, error: purchaseError } = await supabase
        .schema("public")
        .rpc("buy_visual_upgrade", { p_upgrade_code: upgradeCode });

      if (purchaseError) {
        throw purchaseError;
      }
      if (!data) {
        throw new Error("The visual upgrade purchase returned no upgrade.");
      }

      window.dispatchEvent(new Event("coin-balance-updated"));
      window.dispatchEvent(new Event("visual-inventory-updated"));
      return data;
    },
    [session],
  );

  const startCoinTypingSession = useCallback(
    async (testMode: TypingResultInput["testMode"], amount: number) => {
      if (!session?.user.id) {
        return null;
      }

      const { data, error: rpcError } = await supabase.schema("public").rpc(
        "start_coin_typing_test",
        {
          p_test_mode: testMode,
          p_amount: amount,
        },
      );

      if (rpcError) {
        throw rpcError;
      }

      return data;
    },
    [session],
  );

  const recordCoinTypingActivity = useCallback(
    async (sessionId: string, activityCount: number) => {
      if (!session?.user.id) {
        return;
      }

      const { error: rpcError } = await supabase.schema("public").rpc(
        "record_coin_typing_activity",
        {
          p_session_id: sessionId,
          p_activity_count: activityCount,
        },
      );

      if (rpcError) {
        throw rpcError;
      }
    },
    [session],
  );

  const saveTypingResult = useCallback(
    async (input: TypingResultInput): Promise<TypingResultSaveResult> => {
      if (!session?.user.id) {
        return { coinsAwarded: 0, coinError: null, coinBreakdown: null };
      }

      const { data: typingResultId, error: rpcError } =
        await supabase.schema("public").rpc(
        "record_typing_result",
        {
          p_test_mode: input.testMode,
          p_amount: input.amount,
          p_words_typed: input.wordsTyped,
          p_wpm: input.wpm,
          p_raw_wpm: input.rawWpm,
          p_accuracy: input.accuracy,
          p_consistency: input.consistency,
          p_correct_characters: input.correctCharacters,
          p_incorrect_characters: input.incorrectCharacters,
          p_elapsed_ms: input.elapsedMs,
        },
      );

      if (rpcError) {
        throw rpcError;
      }

      let coinsAwarded = 0;
      let coinError: string | null = null;
      let coinBreakdown: TypingResultSaveResult["coinBreakdown"] = null;
      if (input.coinSessionId) {
        try {
          const { data: awarded, error: coinRpcError } =
            await supabase.schema("public").rpc("award_typing_coins", {
              p_session_id: input.coinSessionId,
              p_typing_result_id: typingResultId,
              p_activity_count: input.coinActivityCount,
            });

          if (coinRpcError) {
            throw coinRpcError;
          }

          if (!awarded) {
            throw new Error("Coin reward response was empty.");
          }

          const awardResult = awarded;
          coinsAwarded = awardResult.coins_awarded;
          coinBreakdown = {
            activeSeconds: awardResult.active_seconds,
            accuracy: awardResult.accuracy,
            multiplier: awardResult.multiplier,
            baseCoins: awardResult.base_coins,
            perfectBonus: awardResult.perfect_bonus,
            dailyBonus: awardResult.daily_bonus,
          };
          window.dispatchEvent(new Event("coin-balance-updated"));
        } catch (caughtError) {
          coinError = formatSupabaseError(caughtError);
        }
      }

      await Promise.all([
        refreshStats(session.user.id),
        refreshBan(),
      ]);
      return { coinsAwarded, coinError, coinBreakdown };
    },
    [refreshBan, refreshStats, session],
  );

  const getBannedPlayers = useCallback(
    async (page: number): Promise<BannedPlayersPage> => {
      const { data, error: rpcError } =
        await supabase.schema("public").rpc(
          "get_banned_players",
          { p_page: page },
        );

      if (rpcError) {
        throw rpcError;
      }

      return data as BannedPlayersPage;
    },
    [],
  );

  const getAdminUsers = useCallback(async (): Promise<AdminUser[]> => {
    const { data, error: rpcError } =
      await supabase.schema("public").rpc("get_admin_users", {});

    if (rpcError) {
      throw rpcError;
    }

    return data;
  }, []);

  const setUserAdmin = useCallback(
    async (username: string, isAdminValue: boolean) => {
      const { data, error: rpcError } =
        await supabase.schema("public").rpc("admin_set_user_admin", {
          p_username: username,
          p_is_admin: isAdminValue,
        });

      if (rpcError) {
        throw rpcError;
      }

      return data;
    },
    [],
  );

  const getAdminCoinGrantStatus = useCallback(
    async (): Promise<AdminCoinGrantStatus> => {
      const { data, error: rpcError } =
        await supabase.schema("public").rpc(
          "get_admin_coin_grant_status",
          {},
        );

      if (rpcError) {
        throw rpcError;
      }

      return data;
    },
    [],
  );

  const unbanPlayer = useCallback(async (username: string) => {
    const { data, error: rpcError } =
      await supabase.schema("public").rpc(
        "admin_unban_player",
        { p_username: username },
      );

    if (rpcError) {
      throw rpcError;
    }

    return data as boolean;
  }, []);

  const banPlayer = useCallback(async (username: string) => {
    const { data, error: rpcError } =
      await supabase.schema("public").rpc(
        "admin_ban_player",
        { p_username: username },
      );

    if (rpcError) {
      throw rpcError;
    }

    return data as boolean;
  }, []);

  const grantCoins = useCallback(
    async (username: string, amount: 250 | 500 | 1000 | 2500) => {
      const { data, error: rpcError } = await supabase
        .schema("public")
        .rpc("admin_grant_coins", {
          p_username: username,
          p_amount: amount,
        });

      if (rpcError) {
        throw rpcError;
      }

      if (data) {
        window.dispatchEvent(new Event("coin-balance-updated"));
      }

      return data;
    },
    [],
  );

  const getAutoBanThresholdOverrides = useCallback(
    async (): Promise<AutoBanThresholdOverride[]> => {
      const { data, error: rpcError } =
        await supabase.schema("public").rpc(
          "get_auto_ban_threshold_overrides",
          {},
        );

      if (rpcError) {
        throw rpcError;
      }

      return data as AutoBanThresholdOverride[];
    },
    [],
  );

  const setAutoBanThreshold = useCallback(
    async (username: string, thresholdWpm: number) => {
      const { data, error: rpcError } =
        await supabase.schema("public").rpc(
          "admin_set_auto_ban_threshold",
          {
            p_username: username,
            p_threshold_wpm: thresholdWpm,
          },
        );

      if (rpcError) {
        throw rpcError;
      }

      return data as boolean;
    },
    [],
  );

  const getLeaderboard = useCallback(
    async (
      limit: number,
      options: {
        mode: "typing" | "spelling";
        period: "weekly" | "all_time";
      },
    ): Promise<LeaderboardEntry[]> => {
      const { data, error: rpcError } =
        await supabase.schema("public").rpc(
          "get_leaderboard",
          {
            p_limit: limit,
            p_metric: "overall",
            p_mode: options.mode,
            p_period: options.period,
          },
        );

      if (rpcError) {
        throw rpcError;
      }

      return data as LeaderboardEntry[];
    },
    [],
  );

  const getWorldRecordLeaderboard = useCallback(
    async (limit: number): Promise<WorldRecordLeaderboardEntry[]> => {
      const { data, error: rpcError } =
        await supabase.schema("public").rpc(
          "get_world_record_leaderboard",
          { p_limit: limit },
        );

      if (rpcError) {
        throw rpcError;
      }

      return data as WorldRecordLeaderboardEntry[];
    },
    [],
  );

  const saveSpellingWord = useCallback(
    async (input: SpellingWordInput) => {
      if (!session?.user.id) {
        throw new Error("Authentication required");
      }

      const { data, error: rpcError } =
        await supabase.schema("public").rpc(
        "record_spelling_word",
        {
          p_difficulty: input.difficulty,
          p_challenge_length: input.challengeLength,
          p_word: input.word,
          p_wpm: input.wpm,
          p_elapsed_ms: input.elapsedMs,
        },
      );

      if (rpcError) {
        throw rpcError;
      }

      window.dispatchEvent(new Event("coin-balance-updated"));
      await refreshStats(session.user.id);
      await refreshBan();
      if (data.banned) {
        window.dispatchEvent(new Event("account-status-updated"));
      }
      return data as SpellingWordResult;
    },
    [refreshBan, refreshStats, session],
  );

  return {
    session,
    profile,
    isAdmin,
    stats,
    coinBalance,
    coinBalanceError,
    ban,
    banCheckLoading,
    loading,
    error,
    signUp,
    signIn,
    signOut,
    retrySetup,
    updateUsername,
    requestPasswordReset,
    equipBadge,
    buyFontCrate,
    buyColorCrate,
    claimChristmasBundle,
    buyVisualUpgrade,
    startCoinTypingSession,
    recordCoinTypingActivity,
    saveTypingResult,
    saveSpellingWord,
    getBannedPlayers,
    getAdminUsers,
    setUserAdmin,
    getAdminCoinGrantStatus,
    banPlayer,
    grantCoins,
    unbanPlayer,
    getAutoBanThresholdOverrides,
    setAutoBanThreshold,
    getLeaderboard,
    getWorldRecordLeaderboard,
  };
}
