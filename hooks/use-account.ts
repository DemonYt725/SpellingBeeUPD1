"use client";

import { supabase } from "@/lib/supabase/client";
import type {
  ActiveBan,
  AutoBanThresholdOverride,
  BadgeCode,
  BannedPlayersPage,
  LeaderboardEntry,
  Profile,
  UserStats,
  WorldRecordLeaderboardEntry,
} from "@/lib/supabase/types";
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
  const [ban, setBan] = useState<ActiveBan | null>(null);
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

  const refreshBan = useCallback(async () => {
    const { data, error: banError } =
      await supabase.schema("public").rpc("get_current_ban", {});

    if (banError) {
      throw banError;
    }

    setBan(data as ActiveBan | null);
  }, []);

  const refreshAccount = useCallback(
    async (nextSession: Session | null) => {
      setSession(nextSession);
      setProfile(null);
      setStats(null);
      setBan(null);
      setError(null);
      setBanCheckLoading(Boolean(nextSession?.user.id));

      if (nextSession?.user.id) {
        try {
          await Promise.all([
            refreshProfile(nextSession.user.id),
            refreshStats(nextSession.user.id),
            refreshBan(),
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
    [refreshBan, refreshProfile, refreshStats],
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

  const saveTypingResult = useCallback(
    async (input: TypingResultInput) => {
      if (!session?.user.id) {
        return;
      }

      const { error: rpcError } = await supabase.schema("public").rpc(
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

      await refreshStats(session.user.id);
      await refreshBan();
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
    stats,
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
    saveTypingResult,
    saveSpellingWord,
    getBannedPlayers,
    banPlayer,
    unbanPlayer,
    getAutoBanThresholdOverrides,
    setAutoBanThreshold,
    getLeaderboard,
    getWorldRecordLeaderboard,
  };
}
