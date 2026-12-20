"use client";

import { MonkeytypeGame } from "@/components/monkeytype-game";
import { SpellingBeeGame } from "@/components/spelling-bee-game";
import { TypingSettings } from "@/components/typing-settings";
import { AccountButton, AccountGate } from "@/components/account-ui";
import { PlayerChat } from "@/components/player-chat";
import { useAccount } from "@/hooks/use-account";
import { useOnlinePlayers } from "@/hooks/use-online-players";
import { useTypingPreferences } from "@/hooks/use-typing-preferences";
import type { GameConfig, TestMode } from "@/lib/monkeytype/game";
import {
  playButtonSound,
  unlockSoundEffects,
} from "@/lib/sound-effects";
import type { SpellingDifficulty } from "@/lib/spelling-bee/words";
import { BookOpen, Clock3, Hash, Settings, Type } from "lucide-react";
import { useEffect, useState } from "react";

const amounts: Record<TestMode, readonly number[]> = {
  time: [15, 30, 60],
  words: [10, 25, 50, 100],
};

const spellingDifficulties: readonly SpellingDifficulty[] = [
  "beginner",
  "novice",
  "moderate",
  "advanced",
  "expert",
  "genius",
  "master",
];

type AppMode = "typing" | "spelling";

export function MonkeytypeApp() {
  const [testMode, setTestMode] = useState<TestMode>("time");
  const [amount, setAmount] = useState(30);
  const [appMode, setAppMode] = useState<AppMode>("typing");
  const [typingResultsVisible, setTypingResultsVisible] =
    useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { preferences, updatePreference } = useTypingPreferences();
  const account = useAccount();
  const chatVisible = Boolean(account.session && account.profile);
  const onlineUserId =
    account.session && account.profile && !account.ban
      ? account.session.user.id
      : null;
  const { count: onlineCount, error: onlineError } =
    useOnlinePlayers(onlineUserId);

  useEffect(() => {
    if (
      !preferences.soundEffectsEnabled ||
      preferences.soundVolume === 0
    ) {
      return;
    }

    const unlock = () => unlockSoundEffects();
    const handleClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) {
        return;
      }

      const button = event.target.closest("button");
      if (!button || button.disabled) {
        return;
      }

      playButtonSound(preferences.soundVolume / 100);
    };

    document.addEventListener("pointerdown", unlock);
    document.addEventListener("keydown", unlock);
    document.addEventListener("click", handleClick);

    return () => {
      document.removeEventListener("pointerdown", unlock);
      document.removeEventListener("keydown", unlock);
      document.removeEventListener("click", handleClick);
    };
  }, [
    preferences.soundEffectsEnabled,
    preferences.soundVolume,
  ]);

  const selectMode = (nextMode: TestMode) => {
    setTypingResultsVisible(false);
    setTestMode(nextMode);
    setAmount(nextMode === "time" ? 30 : 25);
  };

  const config: GameConfig =
    testMode === "time"
      ? {
          testMode,
          durationSeconds: amount,
          stopOnError: preferences.stopOnError,
          deleteOnError: preferences.deleteOnError,
        }
      : {
          testMode,
          wordCount: amount,
          stopOnError: preferences.stopOnError,
          deleteOnError: preferences.deleteOnError,
        };

  return (
    <>
      <AccountGate account={account} />
      <AccountButton account={account} />
      <PlayerChat
        isAuthenticated={chatVisible}
        currentUserId={account.session?.user.id ?? null}
        soundEnabled={preferences.soundEffectsEnabled}
        soundVolume={preferences.soundVolume / 100}
      />
      <main className="flex-1">
      <div className="mx-auto w-full max-w-[1900px] px-5 pb-16 pt-10 sm:px-8 sm:pt-16 lg:px-10">
        <div className="mb-8 flex flex-col items-center gap-2">
          <div
            role="status"
            aria-live="polite"
            aria-label={
              onlineError
                ? "Online player count unavailable"
                : `${onlineCount ?? "Loading"} players online`
            }
            title={onlineError ?? undefined}
            className={`flex h-7 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[10px] ${
              onlineError
                ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
            }`}
          >
            <span
              aria-hidden="true"
              className={`size-1.5 rounded-full ${
                onlineError ? "bg-amber-400" : "bg-emerald-400"
              }`}
            />
            {onlineError ? (
              <span>unavailable</span>
            ) : onlineCount === null ? (
              <span>connecting</span>
            ) : (
              <>
                <span className="font-semibold">{onlineCount}</span>
                <span>online</span>
              </>
            )}
          </div>
          <div className="flex gap-1 rounded-sm border border-line bg-surface p-1 font-mono text-xs">
            <button
              type="button"
              aria-pressed={appMode === "typing"}
              onClick={() => {
                if (appMode !== "typing") {
                  setTypingResultsVisible(false);
                }
                setAppMode("typing");
              }}
              className={`flex h-9 items-center gap-2 px-4 transition-colors ${
                appMode === "typing"
                  ? "bg-surface-raised text-white"
                  : "text-muted hover:text-white"
              }`}
            >
              <Type aria-hidden="true" className="size-3.5" />
              Typing Test
            </button>
            <button
              type="button"
              aria-pressed={appMode === "spelling"}
              onClick={() => {
                setTypingResultsVisible(false);
                setAppMode("spelling");
              }}
              className={`flex h-9 items-center gap-2 px-4 transition-colors ${
                appMode === "spelling"
                  ? "bg-surface-raised text-white"
                  : "text-muted hover:text-white"
              }`}
            >
              <BookOpen aria-hidden="true" className="size-3.5" />
              Spelling Bee
            </button>
          </div>
        </div>

        {!typingResultsVisible && (
        <div className="mb-10 flex items-center justify-center">
          <div className="flex flex-wrap items-center justify-center gap-1 rounded-sm border border-line bg-surface p-1 font-mono text-xs">
            {appMode === "typing" ? (
              <>
            <button
              type="button"
              aria-pressed={testMode === "time"}
              onClick={() => selectMode("time")}
              className={`flex h-9 items-center gap-2 px-4 transition-colors ${
                testMode === "time"
                  ? "bg-surface-raised text-white"
                  : "text-muted hover:text-white"
              }`}
            >
              <Clock3 aria-hidden="true" className="size-3.5" />
              time
            </button>
            <button
              type="button"
              aria-pressed={testMode === "words"}
              onClick={() => selectMode("words")}
              className={`flex h-9 items-center gap-2 px-4 transition-colors ${
                testMode === "words"
                  ? "bg-surface-raised text-white"
                  : "text-muted hover:text-white"
              }`}
            >
              <Hash aria-hidden="true" className="size-3.5" />
              words
            </button>
            <span aria-hidden="true" className="mx-2 h-5 w-px bg-line" />
            {amounts[testMode].map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={amount === value}
                onClick={() => setAmount(value)}
                className={`h-9 min-w-10 px-3 transition-colors ${
                  amount === value
                    ? "text-accent"
                    : "text-muted hover:text-white"
                }`}
              >
                {value}
              </button>
            ))}
              </>
            ) : (
              <>
                {spellingDifficulties.map((difficulty) => (
                  <button
                    key={difficulty}
                    type="button"
                    aria-pressed={
                      preferences.spellingDifficulty === difficulty
                    }
                    onClick={() => {
                      setTypingResultsVisible(false);
                      updatePreference(
                        "spellingDifficulty",
                        difficulty,
                      );
                    }}
                    className={`h-9 px-3 capitalize transition-colors ${
                      preferences.spellingDifficulty === difficulty
                        ? "text-accent"
                        : "text-muted hover:text-white"
                    }`}
                  >
                    {difficulty}
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
        )}

        {appMode === "typing" ? (
          <MonkeytypeGame
            key={`${testMode}:${amount}:${preferences.stopOnError}:${preferences.deleteOnError}`}
            config={config}
            preferences={preferences}
            settingsOpen={settingsOpen}
            chatVisible={chatVisible}
            onCompletionChange={setTypingResultsVisible}
            onTypingComplete={account.saveTypingResult}
          />
        ) : (
          <SpellingBeeGame
            key={preferences.spellingDifficulty}
            difficulty={preferences.spellingDifficulty}
            preferences={preferences}
            settingsOpen={settingsOpen}
            onSpellingWordComplete={account.saveSpellingWord}
          />
        )}
      </div>

      <button
        type="button"
        onClick={() => setSettingsOpen(true)}
        aria-label="Open typing settings"
        className="fixed left-5 top-5 z-40 flex size-11 items-center justify-center border border-line bg-surface text-muted transition-colors hover:border-line-strong hover:text-white"
      >
        <Settings aria-hidden="true" className="size-4" />
      </button>

      <TypingSettings
        isOpen={settingsOpen}
        preferences={preferences}
        onPreferenceChange={updatePreference}
        onClose={() => setSettingsOpen(false)}
      />
      </main>
    </>
  );
}
