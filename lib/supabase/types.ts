export interface Profile {
  id: string;
  username: string;
  created_at: string;
  updated_at: string;
  is_owner: boolean;
}

export interface UserStats {
  user_id: string;
  typing_tests_completed: number;
  typing_words_typed: number;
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
}

export interface ChatMessage {
  id: string;
  user_id: string | null;
  username: string;
  kind: "global" | "wpm";
  body: string;
  created_at: string;
}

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
}

export interface BannedPlayersPage {
  items: BannedPlayer[];
  page: number;
  page_count: number;
}

export interface LeaderboardEntry {
  username: string;
  words_typed: number;
  max_wpm: number;
}

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: Profile;
        Insert: {
          id: string;
          username: string;
          created_at?: string;
          updated_at?: string;
          is_owner?: boolean;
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
          typing_words_typed?: number;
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
      admin_unban_player: {
        Args: {
          p_username: string;
        };
        Returns: boolean;
      };
      get_spelling_leaderboard: {
        Args: {
          p_limit: number;
        };
        Returns: LeaderboardEntry[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
