export type Profile = {
  id: string;
  username: string;
  created_at: string;
  updated_at: string;
  is_owner: boolean;
  username_changed_at?: string | null;
};

export type UserStats = {
  user_id: string;
  typing_tests_completed: number;
  typing_words_typed: number | null;
  typing_time_ms: number;
  typing_max_wpm: number;
  typing_average_wpm: number;
  typing_total_wpm: number;
  spelling_words_typed: number;
  spelling_time_ms: number;
  spelling_max_wpm: number;
  spelling_average_wpm: number;
  spelling_total_wpm: number;
  updated_at: string;
};

export type BadgeCode = "og";

export type CoinRewardRpcResult = {
  coins_awarded: number;
  active_seconds: number;
  accuracy: number;
  multiplier: number;
  base_coins: number;
  perfect_bonus: number;
  daily_bonus: number;
};

export type PlayerBadge = {
  user_id: string;
  badge_code: BadgeCode;
  awarded_at: string;
  is_equipped: boolean;
};

export type ChatMessage = {
  id: string;
  user_id: string | null;
  username: string;
  kind: "global" | "wpm";
  body: string;
  created_at: string;
  equipped_badge?: BadgeCode | null;
};

export interface ActiveBan {
  username: string;
  wpm: number;
  word: string;
  reason: string;
  banned_at: string;
}

export interface BannedPlayer {
  username: string;
  wpm: number;
  word: string;
  banned_at: string;
  is_admin: boolean;
  is_owner: boolean;
}

export interface BannedPlayersPage {
  items: BannedPlayer[];
  page: number;
  page_count: number;
}

export interface AutoBanThresholdOverride {
  username: string;
  threshold_wpm: number;
  updated_at: string;
}

export interface AdminUser {
  user_id: string;
  username: string;
  created_at: string;
}

export interface AdminCoinGrantStatus {
  granted_today: number;
  remaining_today: number;
}

export interface LeaderboardEntry {
  username: string;
  total_words: number;
  time_ms: number;
  average_wpm: number;
  max_wpm: number;
  overall_score: number;
}

export interface SpellingDictionaryEntry {
  word: string;
  world_record_wpm: number;
  world_record_username: string;
  personal_best_wpm: number;
}

export interface WorldRecordLeaderboardEntry {
  username: string;
  wrs_claimed: number;
}

export type CoinWallet = {
  user_id: string;
  balance: number;
  updated_at: string;
};

export type CoinTransaction = {
  id: string;
  user_id: string;
  direction: "earned" | "spent";
  amount: number;
  source: string;
  typing_session_id: string | null;
  created_at: string;
};

export type PlayerFontInventoryItem = {
  id: string;
  user_id: string;
  font_code: string;
  acquired_at: string;
};

export type PlayerColorInventoryItem = {
  id: string;
  user_id: string;
  color_code: string;
  acquired_at: string;
};

export type PlayerVisualUpgrades = {
  user_id: string;
  font_gradients: boolean;
  gradient_slot_bonus: number;
  loadout_slots: number;
  updated_at: string;
};

export type PlayerEventBundleClaim = {
  user_id: string;
  bundle_code: string;
  claimed_at: string;
};

export interface Database {
  public: {
    Tables: {
      player_color_inventory: {
        Row: PlayerColorInventoryItem;
        Insert: {
          id?: string;
          user_id: string;
          color_code: string;
          acquired_at?: string;
        };
        Update: Partial<PlayerColorInventoryItem>;
        Relationships: [];
      };
      player_visual_upgrades: {
        Row: PlayerVisualUpgrades;
        Insert: {
          user_id: string;
          font_gradients?: boolean;
          gradient_slot_bonus?: number;
          loadout_slots?: number;
          updated_at?: string;
        };
        Update: Partial<PlayerVisualUpgrades>;
        Relationships: [];
      };
      player_font_inventory: {
        Row: PlayerFontInventoryItem;
        Insert: {
          id?: string;
          user_id: string;
          font_code: string;
          acquired_at?: string;
        };
        Update: Partial<PlayerFontInventoryItem>;
        Relationships: [];
      };
      player_event_bundle_claims: {
        Row: PlayerEventBundleClaim;
        Insert: {
          user_id: string;
          bundle_code: string;
          claimed_at?: string;
        };
        Update: Partial<PlayerEventBundleClaim>;
        Relationships: [];
      };
      coin_wallets: {
        Row: CoinWallet;
        Insert: {
          user_id: string;
          balance?: number;
          updated_at?: string;
        };
        Update: {
          balance?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      coin_transactions: {
        Row: CoinTransaction;
        Insert: {
          id?: string;
          user_id: string;
          direction: "earned" | "spent";
          amount: number;
          source: string;
          typing_session_id?: string | null;
          created_at?: string;
        };
        Update: Partial<CoinTransaction>;
        Relationships: [];
      };
      profiles: {
        Row: Profile;
        Insert: {
          id: string;
          username: string;
          created_at?: string;
          updated_at?: string;
          is_owner?: boolean;
          username_changed_at?: string | null;
        };
        Update: {
          username?: string;
          updated_at?: string;
          is_owner?: boolean;
        };
        Relationships: [];
      };
      user_stats: {
        Row: UserStats;
        Insert: {
          user_id: string;
          typing_tests_completed?: number;
          typing_words_typed?: number | null;
          typing_time_ms?: number;
          typing_max_wpm?: number;
          typing_average_wpm?: number;
          typing_total_wpm?: number;
          spelling_words_typed?: number;
          spelling_time_ms?: number;
          spelling_max_wpm?: number;
          spelling_average_wpm?: number;
          spelling_total_wpm?: number;
          updated_at?: string;
        };
        Update: Partial<UserStats>;
        Relationships: [];
      };
      player_badges: {
        Row: PlayerBadge;
        Insert: {
          user_id: string;
          badge_code: BadgeCode;
          awarded_at?: string;
          is_equipped?: boolean;
        };
        Update: {
          is_equipped?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "player_badges_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      chat_messages: {
        Row: ChatMessage;
        Insert: {
          id?: string;
          user_id?: string | null;
          username: string;
          kind: "global" | "wpm";
          body: string;
          created_at?: string;
        };
        Update: Partial<ChatMessage>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      buy_color_crate: {
        Args: Record<string, never>;
        Returns: {
          id: string | null;
          color_code: string;
          duplicate: boolean;
          refund_coins: number;
        };
      };
      buy_visual_upgrade: {
        Args: {
          p_upgrade_code: string;
        };
        Returns: PlayerVisualUpgrades;
      };
      buy_font_crate: {
        Args: Record<string, never>;
        Returns: {
          id: string | null;
          font_code: string;
          duplicate: boolean;
          refund_coins: number;
        };
      };
      claim_christmas_bundle: {
        Args: Record<string, never>;
        Returns: {
          bundle_code: string;
          color_codes: string[];
          font_codes: string[];
        };
      };
      ensure_current_account: {
        Args: Record<string, never>;
        Returns: string;
      };
      record_typing_result: {
        Args: {
          p_test_mode: "time" | "words";
          p_amount: number;
          p_words_typed: number;
          p_wpm: number;
          p_raw_wpm: number;
          p_accuracy: number;
          p_consistency: number;
          p_correct_characters: number;
          p_incorrect_characters: number;
          p_elapsed_ms: number;
        };
        Returns: string;
      };
      start_coin_typing_test: {
        Args: {
          p_test_mode: "time" | "words";
          p_amount: number;
        };
        Returns: string;
      };
      record_coin_typing_activity: {
        Args: {
          p_session_id: string;
          p_activity_count: number;
        };
        Returns: undefined;
      };
      award_typing_coins: {
        Args: {
          p_session_id: string;
          p_typing_result_id: string;
          p_activity_count: number;
        };
        Returns: CoinRewardRpcResult;
      };
      spend_coins: {
        Args: {
          p_amount: number;
          p_source: string;
        };
        Returns: number;
      };
      set_coin_reward_multiplier: {
        Args: {
          p_multiplier: number;
        };
        Returns: undefined;
      };
      record_spelling_word: {
        Args: {
          p_difficulty: string;
          p_challenge_length: number;
          p_word: string;
          p_wpm: number;
          p_elapsed_ms: number;
        };
        Returns: {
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
        };
      };
      send_global_chat_message: {
        Args: {
          p_body: string;
        };
        Returns: {
          sent: boolean;
          warning: boolean;
          warning_message: string | null;
          muted_until: string | null;
        };
      };
      get_current_ban: {
        Args: Record<string, never>;
        Returns: ActiveBan | null;
      };
      get_banned_players: {
        Args: {
          p_page: number;
        };
        Returns: BannedPlayersPage;
      };
      get_current_admin_status: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      get_admin_users: {
        Args: Record<string, never>;
        Returns: AdminUser[];
      };
      admin_set_user_admin: {
        Args: {
          p_username: string;
          p_is_admin: boolean;
        };
        Returns: boolean;
      };
      get_admin_coin_grant_status: {
        Args: Record<string, never>;
        Returns: AdminCoinGrantStatus;
      };
      admin_unban_player: {
        Args: {
          p_username: string;
        };
        Returns: boolean;
      };
      admin_ban_player: {
        Args: {
          p_username: string;
        };
        Returns: boolean;
      };
      admin_grant_coins: {
        Args: {
          p_username: string;
          p_amount: number;
        };
        Returns: boolean;
      };
      get_auto_ban_threshold_overrides: {
        Args: Record<string, never>;
        Returns: AutoBanThresholdOverride[];
      };
      admin_set_auto_ban_threshold: {
        Args: {
          p_username: string;
          p_threshold_wpm: number;
        };
        Returns: boolean;
      };
      get_leaderboard: {
        Args: {
          p_metric: "overall";
          p_mode: "typing" | "spelling";
          p_period: "weekly" | "all_time";
          p_limit: number;
        };
        Returns: LeaderboardEntry[];
      };
      get_spelling_dictionary: {
        Args: {
          p_difficulty:
            | "beginner"
            | "novice"
            | "moderate"
            | "advanced"
            | "expert"
            | "genius"
            | "master";
        };
        Returns: SpellingDictionaryEntry[];
      };
      get_spelling_wr_count: {
        Args: {
          p_user_id: string;
        };
        Returns: number;
      };
      get_world_record_leaderboard: {
        Args: {
          p_limit: number;
        };
        Returns: WorldRecordLeaderboardEntry[];
      };
      update_own_username: {
        Args: {
          p_username: string;
        };
        Returns: string | null;
      };
      equip_player_badge: {
        Args: {
          p_badge_code: BadgeCode | null;
        };
        Returns: boolean;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
