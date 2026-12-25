"use client";

import {
  ChevronDown,
  ChevronUp,
  Music2,
  Pause,
  Play,
  Repeat1,
  RotateCcw,
  RotateCw,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useIsMobile } from "@/hooks/use-is-mobile";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTypingPreferences } from "@/hooks/use-typing-preferences";

const YOUTUBE_TRACKS = [
  { id: "CRHumZwq7cQ", title: "Elevator Bob" },
  { id: "kMGDREVy0Q0", title: "Boss Nova Party" },
  { id: "i0t86Pge6e8", title: "Watzing Flutes" },
  { id: "Hib63agzhW4", title: "Happy Snappy" },
  { id: "Ghprum2BSts", title: "Bored to Bits" },
] as const;

const PLAYBACK_STORAGE_KEY = "youtube-music-playback";

interface YouTubePlayer {
  cueVideoById(options: { videoId: string; startSeconds?: number }): void;
  destroy(): void;
  getCurrentTime(): number;
  getDuration(): number;
  getIframe(): HTMLIFrameElement;
  loadVideoById(options: { videoId: string; startSeconds?: number }): void;
  pauseVideo(): void;
  playVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  setVolume(volume: number): void;
}

interface YouTubeApi {
  Player: new (
    element: HTMLDivElement,
    options: {
      width: number;
      height: number;
      videoId: string;
      playerVars: Record<string, number | string>;
      events: {
        onReady: (event: { target: YouTubePlayer }) => void;
        onStateChange: (event: { data: number }) => void;
        onError: (event: { data: number }) => void;
      };
    },
  ) => YouTubePlayer;
}

interface StoredPlayback {
  currentIndex: number;
  currentTime: number;
  wasPlaying: boolean;
  shuffle: boolean;
  repeat: boolean;
}

interface MusicPlayerContextValue {
  volume: number;
  setVolume: (volume: number) => void;
  playerHidden: boolean;
  showPlayer: () => void;
}

declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let youtubeApiPromise: Promise<YouTubeApi> | null = null;

const MusicPlayerContext = createContext<MusicPlayerContextValue | null>(null);

function loadYouTubeApi(): Promise<YouTubeApi> {
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (youtubeApiPromise) {
    return youtubeApiPromise;
  }

  youtubeApiPromise = new Promise((resolve, reject) => {
    const previousCallback = window.onYouTubeIframeAPIReady;
    let readyCallback: (() => void) | null = null;
    const restoreCallback = () => {
      if (window.onYouTubeIframeAPIReady === readyCallback) {
        window.onYouTubeIframeAPIReady = previousCallback;
      }
    };
    const fail = () => {
      restoreCallback();
      youtubeApiPromise = null;
      reject(new Error("Could not load the YouTube player."));
    };
    readyCallback = () => {
      const api = window.YT;
      restoreCallback();
      if (!api?.Player) {
        fail();
        return;
      }
      resolve(api);
    };
    window.onYouTubeIframeAPIReady = readyCallback;

    let script = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    if (!script) {
      script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = fail;
      document.head.appendChild(script);
    } else {
      script.addEventListener("error", fail, { once: true });
    }
  });

  return youtubeApiPromise;
}

function readStoredPlayback(): StoredPlayback | null {
  const stored = window.localStorage.getItem(PLAYBACK_STORAGE_KEY);
  if (stored === null) {
    return null;
  }

  const parsed: unknown = JSON.parse(stored);
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("Saved music playback state is invalid.");
  }

  const candidate = parsed as Record<string, unknown>;
  if (
    typeof candidate.currentIndex !== "number" ||
    !Number.isInteger(candidate.currentIndex) ||
    candidate.currentIndex < 0 ||
    candidate.currentIndex >= YOUTUBE_TRACKS.length ||
    typeof candidate.currentTime !== "number" ||
    !Number.isFinite(candidate.currentTime) ||
    candidate.currentTime < 0 ||
    typeof candidate.wasPlaying !== "boolean" ||
    typeof candidate.shuffle !== "boolean" ||
    typeof candidate.repeat !== "boolean"
  ) {
    throw new Error("Saved music playback state is invalid.");
  }

  return {
    currentIndex: candidate.currentIndex,
    currentTime: candidate.currentTime,
    wasPlaying: candidate.wasPlaying,
    shuffle: candidate.shuffle,
    repeat: candidate.repeat,
  };
}

function formatTime(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safeSeconds / 60)}:${String(safeSeconds % 60).padStart(2, "0")}`;
}

export function YouTubeMusicPlayerProvider({
  children,
}: {
  children: ReactNode;
}) {
  const { preferences, updatePreference } = useTypingPreferences();
  const volume = preferences.backgroundMusicVolume;
  const playerHostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const volumeRef = useRef(volume);
  const restoredPlaybackRef = useRef<StoredPlayback | null>(null);
  const currentIndexRef = useRef(0);
  const currentTimeRef = useRef(0);
  const isPlayingRef = useRef(false);
  const shuffleRef = useRef(false);
  const repeatRef = useRef(false);
  const historyRef = useRef<number[]>([]);
  const nextTrackRef = useRef<(forcePlay?: boolean) => void>(() => {});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [playerHiddenOverride, setPlayerHiddenOverride] =
    useState<boolean | null>(null);
  const isMobile = useIsMobile();
  const playerHidden = playerHiddenOverride ?? isMobile;

  const savePlayback = useCallback((readPlayerTime = true) => {
    const playerTime = readPlayerTime
      ? playerRef.current?.getCurrentTime()
      : undefined;
    const position =
      typeof playerTime === "number" && Number.isFinite(playerTime)
        ? playerTime
        : currentTimeRef.current;
    currentTimeRef.current = position;
    try {
      window.localStorage.setItem(
        PLAYBACK_STORAGE_KEY,
        JSON.stringify({
          currentIndex: currentIndexRef.current,
          currentTime: position,
          wasPlaying: isPlayingRef.current,
          shuffle: shuffleRef.current,
          repeat: repeatRef.current,
        } satisfies StoredPlayback),
      );
    } catch (error: unknown) {
      setPlayerError(
        error instanceof Error
          ? `Could not save music playback: ${error.message}`
          : "Could not save music playback.",
      );
    }
  }, []);

  const setMusicVolume = useCallback(
    (nextVolume: number) => {
      const safeVolume = Math.max(0, Math.min(100, nextVolume));
      updatePreference("backgroundMusicVolume", safeVolume);
      playerRef.current?.setVolume(Math.round(safeVolume));
    },
    [updatePreference],
  );

  const changeTrack = useCallback(
    (nextIndex: number, shouldPlay: boolean) => {
      const player = playerRef.current;
      if (!player || nextIndex === currentIndexRef.current) {
        return;
      }

      historyRef.current.push(currentIndexRef.current);
      currentIndexRef.current = nextIndex;
      currentTimeRef.current = 0;
      isPlayingRef.current = shouldPlay;
      setCurrentIndex(nextIndex);
      setCurrentTime(0);
      setDuration(0);
      setIsPlaying(shouldPlay);
      const options = { videoId: YOUTUBE_TRACKS[nextIndex].id };
      if (shouldPlay) {
        player.loadVideoById(options);
      } else {
        player.cueVideoById(options);
      }
      savePlayback(false);
    },
    [savePlayback],
  );

  const nextTrack = useCallback(
    (forcePlay = false) => {
      const activeIndex = currentIndexRef.current;
      let nextIndex = (activeIndex + 1) % YOUTUBE_TRACKS.length;
      if (shuffleRef.current && YOUTUBE_TRACKS.length > 1) {
        const choices = YOUTUBE_TRACKS.map((_, index) => index).filter(
          (index) => index !== activeIndex,
        );
        nextIndex = choices[Math.floor(Math.random() * choices.length)];
      }
      changeTrack(nextIndex, forcePlay || isPlayingRef.current);
    },
    [changeTrack],
  );

  const previousTrack = useCallback(() => {
    const player = playerRef.current;
    if (!player) {
      return;
    }

    if (currentTimeRef.current > 3) {
      player.seekTo(0, true);
      currentTimeRef.current = 0;
      setCurrentTime(0);
      savePlayback(false);
      return;
    }

    const previousIndex =
      historyRef.current.pop() ??
      (currentIndexRef.current - 1 + YOUTUBE_TRACKS.length) %
        YOUTUBE_TRACKS.length;
    changeTrack(previousIndex, isPlayingRef.current);
  }, [changeTrack, savePlayback]);

  const seekBy = useCallback(
    (seconds: number) => {
      const player = playerRef.current;
      if (!player) {
        return;
      }

      const playerTime = player.getCurrentTime();
      const currentPosition = Number.isFinite(playerTime)
        ? playerTime
        : currentTimeRef.current;
      const playerDuration = player.getDuration();
      const nextPosition = Math.max(0, currentPosition + seconds);
      const boundedPosition =
        Number.isFinite(playerDuration) && playerDuration > 0
          ? Math.min(nextPosition, Math.max(0, playerDuration - 0.5))
          : nextPosition;
      player.seekTo(boundedPosition, true);
      currentTimeRef.current = boundedPosition;
      setCurrentTime(boundedPosition);
      savePlayback(false);
    },
    [savePlayback],
  );

  const togglePlay = useCallback(() => {
    const player = playerRef.current;
    if (!player) {
      return;
    }

    if (isPlayingRef.current) {
      player.pauseVideo();
      isPlayingRef.current = false;
      setIsPlaying(false);
    } else {
      player.playVideo();
      isPlayingRef.current = true;
      setIsPlaying(true);
    }
    savePlayback();
  }, [savePlayback]);

  const toggleShuffle = useCallback(() => {
    const nextShuffle = !shuffleRef.current;
    shuffleRef.current = nextShuffle;
    setShuffle(nextShuffle);
    savePlayback();
  }, [savePlayback]);

  const toggleRepeat = useCallback(() => {
    const nextRepeat = !repeatRef.current;
    repeatRef.current = nextRepeat;
    setRepeat(nextRepeat);
    savePlayback();
  }, [savePlayback]);

  useEffect(() => {
    let active = true;
    let pollTimer: number | undefined;
    const host = playerHostRef.current;
    nextTrackRef.current = nextTrack;

    try {
      restoredPlaybackRef.current = readStoredPlayback();
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? `Could not restore saved music playback: ${error.message}`
          : "Could not restore saved music playback.";
      void Promise.resolve().then(() => {
        if (active) {
          setPlayerError(message);
        }
      });
    }
    const restored = restoredPlaybackRef.current;
    if (restored) {
      currentIndexRef.current = restored.currentIndex;
      currentTimeRef.current = restored.currentTime;
      isPlayingRef.current = restored.wasPlaying;
      shuffleRef.current = restored.shuffle;
      repeatRef.current = restored.repeat;
      void Promise.resolve().then(() => {
        if (active) {
          setCurrentIndex(restored.currentIndex);
          setCurrentTime(restored.currentTime);
          setIsPlaying(restored.wasPlaying);
          setShuffle(restored.shuffle);
          setRepeat(restored.repeat);
        }
      });
    }

    void loadYouTubeApi()
      .then((api) => {
        if (!active || !host) {
          return;
        }

        const target = document.createElement("div");
        host.replaceChildren(target);
        const initialIndex = restored?.currentIndex ?? 0;
        const player = new api.Player(target, {
          width: 200,
          height: 200,
          videoId: YOUTUBE_TRACKS[initialIndex].id,
          playerVars: {
            autoplay: 0,
            controls: 0,
            disablekb: 1,
            enablejsapi: 1,
            modestbranding: 1,
            origin: window.location.origin,
            playsinline: 1,
            rel: 0,
          },
          events: {
            onReady: (event) => {
              if (!active) {
                event.target.destroy();
                return;
              }
              playerRef.current = event.target;
              const iframe = event.target.getIframe();
              iframe.title = "YouTube music playback";
              iframe.tabIndex = -1;
              iframe.style.width = "200px";
              iframe.style.height = "200px";
              event.target.setVolume(Math.round(volumeRef.current));
              if (restored?.wasPlaying) {
                event.target.loadVideoById({
                  videoId: YOUTUBE_TRACKS[initialIndex].id,
                  startSeconds: restored.currentTime,
                });
              } else {
                event.target.cueVideoById({
                  videoId: YOUTUBE_TRACKS[initialIndex].id,
                  startSeconds: restored?.currentTime ?? 0,
                });
              }
              setPlayerReady(true);
              pollTimer = window.setInterval(() => {
                const currentPlayer = playerRef.current;
                if (!active || !currentPlayer) {
                  return;
                }
                const nextTime = currentPlayer.getCurrentTime();
                const nextDuration = currentPlayer.getDuration();
                if (Number.isFinite(nextTime)) {
                  currentTimeRef.current = nextTime;
                  setCurrentTime(nextTime);
                }
                if (Number.isFinite(nextDuration)) {
                  setDuration(nextDuration);
                }
                savePlayback();
              }, 1000);
            },
            onStateChange: ({ data }) => {
              if (!active) {
                return;
              }
              if (data === 1) {
                isPlayingRef.current = true;
                setIsPlaying(true);
              } else if (data === 0 || data === 2 || data === 5) {
                isPlayingRef.current = false;
                setIsPlaying(false);
              }
              if (data === 0) {
                if (repeatRef.current) {
                  eventTargetSeekAndPlay();
                } else {
                  nextTrackRef.current(true);
                }
              } else {
                savePlayback();
              }
            },
            onError: ({ data }) => {
              if (active) {
                setPlayerError(
                  `YouTube could not play a playlist video (error ${data}).`,
                );
              }
            },
          },
        });
        playerRef.current = player;
      })
      .catch((error: unknown) => {
        if (active) {
          setPlayerError(
            error instanceof Error
              ? error.message
              : "Could not load the YouTube player.",
          );
        }
      });

    function eventTargetSeekAndPlay() {
      const player = playerRef.current;
      if (!player) {
        return;
      }
      player.seekTo(0, true);
      player.playVideo();
      isPlayingRef.current = true;
      setIsPlaying(true);
      currentTimeRef.current = 0;
      setCurrentTime(0);
      savePlayback(false);
    }

    return () => {
      active = false;
      if (pollTimer !== undefined) {
        window.clearInterval(pollTimer);
      }
      savePlayback();
      playerRef.current?.destroy();
      playerRef.current = null;
      host?.replaceChildren();
    };
  }, [nextTrack, savePlayback]);

  useEffect(() => {
    volumeRef.current = volume;
    playerRef.current?.setVolume(Math.round(volume));
  }, [volume]);

  const track = YOUTUBE_TRACKS[currentIndex];
  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <MusicPlayerContext.Provider
      value={{
        volume,
        setVolume: setMusicVolume,
        playerHidden,
        showPlayer: () => setPlayerHiddenOverride(false),
      }}
    >
      <div
        ref={playerHostRef}
        className="youtube-player-viewport"
        aria-hidden="true"
      />
      <div className="min-h-screen bg-page-background text-foreground">
        {children}
      </div>
      <button
        type="button"
        aria-label="Show music player"
        aria-hidden={!playerHidden}
        title="Show music player"
        onClick={() => setPlayerHiddenOverride(false)}
        className={`gradient-control-button fixed bottom-4 right-4 z-50 flex origin-bottom-right items-center gap-2 rounded-full border border-line px-3 py-2 text-xs shadow-xl transition-[opacity,transform,visibility] duration-200 ease-out max-sm:hidden ${
          playerHidden
            ? "visible translate-y-0 scale-100 opacity-100"
            : "pointer-events-none invisible translate-y-2 scale-95 opacity-0"
        }`}
      >
        <Music2 aria-hidden="true" className="size-4 text-accent" />
        <span>Music</span>
        <ChevronUp aria-hidden="true" className="size-3.5" />
      </button>
      <aside
        aria-label="Music player"
        aria-hidden={playerHidden}
        className={`fixed bottom-4 right-4 z-50 w-[360px] max-w-[calc(100vw-2rem)] origin-bottom-right rounded-xl border border-line bg-surface/95 p-3 shadow-2xl backdrop-blur-md transition-[opacity,transform,visibility] duration-200 ease-out ${
          playerHidden
            ? "pointer-events-none invisible translate-y-2 scale-95 opacity-0"
            : "visible translate-y-0 scale-100 opacity-100"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Music2
            aria-hidden="true"
            className="size-4 shrink-0 text-accent"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium">{track.title}</p>
            <p className="text-[10px] text-muted">
              {playerReady ? "YouTube music" : "Connecting to YouTube…"}
            </p>
          </div>
          <span className="shrink-0 font-mono text-[10px] text-muted">
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>
          <button
            type="button"
            aria-label="Hide music player"
            title="Hide music player"
            onClick={() => setPlayerHiddenOverride(true)}
            className="gradient-control-button grid size-7 shrink-0 place-items-center rounded-full"
          >
            <ChevronDown aria-hidden="true" className="size-3.5" />
          </button>
        </div>
        <div className="my-2 h-1 overflow-hidden rounded-full bg-line">
          <div
            role="progressbar"
            aria-label="Track progress"
            aria-valuemin={0}
            aria-valuemax={duration || 0}
            aria-valuenow={Math.min(currentTime, duration || currentTime)}
            className="h-full bg-accent transition-[width] duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="flex items-center justify-center gap-1">
          <button
            type="button"
            aria-label="Go back 5 seconds"
            title="Go back 5 seconds"
            onClick={() => seekBy(-5)}
            disabled={!playerReady}
            className="gradient-control-button flex h-8 items-center justify-center gap-0.5 rounded-full px-2 disabled:opacity-50"
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            <span className="font-mono text-[10px]">5</span>
          </button>
          <button
            type="button"
            aria-label="Previous track"
            title="Previous track"
            onClick={previousTrack}
            disabled={!playerReady}
            className="gradient-control-button grid size-8 place-items-center rounded-full disabled:opacity-50"
          >
            <SkipBack aria-hidden="true" className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label={isPlaying ? "Pause music" : "Play music"}
            title={isPlaying ? "Pause music" : "Play music"}
            onClick={togglePlay}
            disabled={!playerReady}
            className="gradient-control-button grid size-9 place-items-center rounded-full disabled:opacity-50"
          >
            {isPlaying ? (
              <Pause aria-hidden="true" className="size-4" />
            ) : (
              <Play aria-hidden="true" className="size-4" />
            )}
          </button>
          <button
            type="button"
            aria-label="Next track"
            title="Next track"
            onClick={() => nextTrack()}
            disabled={!playerReady}
            className="gradient-control-button grid size-8 place-items-center rounded-full disabled:opacity-50"
          >
            <SkipForward aria-hidden="true" className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label="Skip forward 5 seconds"
            title="Skip forward 5 seconds"
            onClick={() => seekBy(5)}
            disabled={!playerReady}
            className="gradient-control-button flex h-8 items-center justify-center gap-0.5 rounded-full px-2 disabled:opacity-50"
          >
            <RotateCw aria-hidden="true" className="size-3.5" />
            <span className="font-mono text-[10px]">5</span>
          </button>
          <div className="ml-1 flex items-center gap-1">
            <button
              type="button"
              aria-label={shuffle ? "Disable shuffle" : "Enable shuffle"}
              title={shuffle ? "Shuffle on" : "Shuffle off"}
              aria-pressed={shuffle}
              onClick={toggleShuffle}
              className={`gradient-control-button grid size-8 place-items-center rounded-full ${
                shuffle ? "text-accent" : "text-muted"
              }`}
            >
              <Shuffle aria-hidden="true" className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={repeat ? "Disable repeat track" : "Repeat current track"}
              title={repeat ? "Repeat current track on" : "Repeat current track off"}
              aria-pressed={repeat}
              onClick={toggleRepeat}
              className={`gradient-control-button grid size-8 place-items-center rounded-full ${
                repeat ? "text-accent" : "text-muted"
              }`}
            >
              <Repeat1 aria-hidden="true" className="size-3.5" />
            </button>
          </div>
        </div>
        <div className="mt-2 flex items-center gap-2 border-t border-line pt-2">
          {volume === 0 ? (
            <VolumeX aria-hidden="true" className="size-3.5 shrink-0 text-muted" />
          ) : (
            <Volume2 aria-hidden="true" className="size-3.5 shrink-0 text-muted" />
          )}
          <label className="min-w-0 flex-1">
            <span className="sr-only">Music volume</span>
            <input
              aria-label="Music volume"
              type="range"
              min="0"
              max="100"
              step="1"
              value={volume}
              onChange={(event) => setMusicVolume(Number(event.target.value))}
              className="w-full accent-accent"
            />
          </label>
          <span className="w-8 text-right font-mono text-[10px] text-muted">
            {Math.round(volume)}%
          </span>
        </div>
        {playerError && (
          <p role="alert" className="mt-2 text-xs text-red-300">
            {playerError}
          </p>
        )}
      </aside>
    </MusicPlayerContext.Provider>
  );
}

export function useYouTubeMusicPlayer(): MusicPlayerContextValue {
  const context = useContext(MusicPlayerContext);
  if (!context) {
    throw new Error(
      "useYouTubeMusicPlayer must be used inside YouTubeMusicPlayerProvider.",
    );
  }
  return context;
}
