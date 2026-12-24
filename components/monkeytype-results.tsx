"use client";

import type {
  GameState,
  GameStats,
  SpeedSample,
} from "@/lib/monkeytype/game";
import { useFontApplications } from "@/hooks/use-font-applications";
import { useColorApplications } from "@/hooks/use-color-applications";
import { useGradientSettings } from "@/hooks/use-gradient-settings";
import { getAppliedColor } from "@/lib/color-applications";
import { getAppliedFont } from "@/lib/font-applications";
import { getFontFamilyStack } from "@/lib/typing-preferences";
import {
  getFontColor,
  getGradientCss,
  getGradientForScope,
} from "@/lib/visual-upgrades";
import { RotateCcw } from "lucide-react";
import type { CSSProperties } from "react";

interface MonkeytypeResultsProps {
  state: GameState;
  stats: GameStats;
  speedSamples: readonly SpeedSample[];
  saveError: string | null;
  onRestart: () => void;
  chatVisible: boolean;
}

function formatMetric(value: number): string {
  return Number.isFinite(value) ? value.toFixed(1) : "0.0";
}

function formatElapsed(milliseconds: number): string {
  const seconds = milliseconds / 1000;
  return seconds < 60
    ? `${seconds.toFixed(1)}s`
    : `${Math.floor(seconds / 60)}m ${(seconds % 60).toFixed(1)}s`;
}

function formatAxisTime(milliseconds: number): string {
  const seconds = milliseconds / 1000;
  return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)}s`;
}

export function MonkeytypeResults({
  state,
  stats,
  speedSamples,
  saveError,
  onRestart,
  chatVisible,
}: MonkeytypeResultsProps) {
  const { applications: colorApplications } = useColorApplications();
  const { applications } = useFontApplications();
  const { settings: gradientSettings } = useGradientSettings();
  const socialFont = applications.all ?? applications.social;
  const historyFontStack = socialFont
    ? getFontFamilyStack(getAppliedFont(applications, "social"))
    : undefined;
  const socialGradient = getGradientForScope(gradientSettings, "social");
  const socialColorCode = socialGradient
    ? null
    : getAppliedColor(colorApplications, "social");
  const socialColor = socialColorCode
    ? getFontColor(socialColorCode)?.hex
    : undefined;
  const historyLength =
    state.testMode === "words"
      ? state.amount
      : Math.max(state.completedWords, state.wordIndex + 1);
  const historyWords = state.targetWords.slice(0, historyLength);

  const width = 1000;
  const height = 280;
  const plotLeft = 54;
  const plotRight = 20;
  const plotTop = 18;
  const plotBottom = height - 32;
  const plotWidth = width - plotLeft - plotRight;
  const plotHeight = plotBottom - plotTop;
  const graphDurationMs = Math.max(stats.elapsedMs, 1);
  const chartSamples = speedSamples
    .filter(
      (sample) =>
        Number.isFinite(sample.wpm) &&
        Number.isFinite(sample.elapsedMs) &&
        sample.elapsedMs >= 0 &&
        sample.elapsedMs <= stats.elapsedMs,
    )
    .map((sample) => ({ ...sample }));

  if (
    chartSamples.length === 0 ||
    chartSamples[0].elapsedMs > 0
  ) {
    chartSamples.unshift({ elapsedMs: 0, wpm: 0 });
  }

  const lastSample = chartSamples[chartSamples.length - 1];
  const finalSample = {
    elapsedMs: stats.elapsedMs,
    wpm: lastSample?.wpm ?? 0,
  };
  if (lastSample && lastSample.elapsedMs >= stats.elapsedMs) {
    chartSamples[chartSamples.length - 1] = finalSample;
  } else {
    chartSamples.push(finalSample);
  }

  const maxSampledWpm = Math.max(
    0,
    ...chartSamples.map((sample) => sample.wpm),
  );
  const graphMaxWpm = Math.max(20, Math.ceil(maxSampledWpm / 20) * 20);
  const chartPoints = chartSamples.map((sample) => {
    const progress = Math.max(
      0,
      Math.min(1, sample.elapsedMs / graphDurationMs),
    );

    return {
      x: plotLeft + progress * plotWidth,
      y:
        plotBottom -
        (Math.max(0, sample.wpm) / graphMaxWpm) * plotHeight,
      ...sample,
    };
  });
  const speedLine = chartPoints
    .map((point) => `${point.x},${point.y}`)
    .join(" ");
  const areaPoints = [
    `${plotLeft},${plotBottom}`,
    speedLine,
    `${plotLeft + plotWidth},${plotBottom}`,
  ].join(" ");
  const axisTimes = [
    0,
    stats.elapsedMs / 2,
    stats.elapsedMs,
  ];
  const summaryMetrics = [
    ["raw", formatMetric(stats.rawWpm)],
    ["consistency", `${formatMetric(stats.consistency)}%`],
    ["time typing", formatElapsed(stats.elapsedMs)],
  ];

  return (
    <div
      className={`social-font-scope mx-auto flex min-h-[calc(100svh-18rem)] w-full max-w-[1900px] flex-col justify-center ${
        socialGradient
          ? "gradient-text-scope"
          : socialColor
            ? "color-text-scope"
            : ""
      } ${
        chatVisible ? "max-lg:pt-[360px] lg:pl-[360px]" : ""
      }`}
      style={
        historyFontStack || socialGradient || socialColor
          ? ({
              ...(historyFontStack
                ? {
                    fontFamily: historyFontStack,
                    "--font-mono": historyFontStack,
                  }
                : {}),
              ...(socialGradient
                ? {
                    "--scope-font-gradient": getGradientCss(
                      socialGradient.colors,
                    ),
                  }
                : {}),
              ...(socialColor
                ? {
                    "--scope-font-color": socialColor,
                  }
                : {}),
            } as CSSProperties & { "--font-mono": string })
          : undefined
      }
    >
      {saveError && (
        <p role="alert" className="mb-4 text-sm text-red-400">
          {saveError}
        </p>
      )}
      <div className="border-b border-line pb-5">
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-accent">
          test complete
        </p>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside
          aria-label="Test results"
          className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-1"
        >
          <div className="border border-line bg-surface p-4 sm:p-5">
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-muted">
              wpm
            </p>
            <p className="mt-3 text-5xl font-semibold leading-none tracking-tight text-white">
              {formatMetric(stats.wpm)}
            </p>
          </div>
          <div className="border border-line bg-surface p-4 sm:p-5">
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-muted">
              accuracy
            </p>
            <p className="mt-3 text-[clamp(2rem,4vw,3rem)] font-semibold leading-none tracking-tight text-white">
              {formatMetric(stats.accuracy)}%
            </p>
          </div>
          <div className="border border-line bg-surface p-4 sm:p-5">
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-muted">
              test type
            </p>
            <p className="mt-3 text-lg font-medium text-white">
              {state.testMode === "time"
                ? `time ${state.amount}`
                : `words ${state.amount}`}
            </p>
          </div>
        </aside>

        <div className="min-w-0">
          <section
            aria-label="Typing speed and typos"
            className="border border-line bg-surface p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-mono text-xs uppercase tracking-[0.16em] text-white">
                  typing speed
                </h2>
                <p className="mt-1 text-xs text-muted">
                  Rolling WPM in 2-second windows
                </p>
              </div>
              <div className="flex items-center gap-4 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
                <span className="flex items-center gap-2">
                  <span className="h-0.5 w-4 bg-accent" />
                  speed
                </span>
                <span className="flex items-center gap-2">
                  <span className="size-2 rounded-full bg-red-400" />
                  typos {state.typoTimesMs.length}
                </span>
              </div>
            </div>

            <svg
              role="img"
              aria-label={`Typing speed graph with ${state.typoTimesMs.length} typos`}
              viewBox={`0 0 ${width} ${height}`}
              preserveAspectRatio="none"
              className="mt-4 h-56 w-full sm:h-64"
            >
              <title>Typing speed and typos throughout the test</title>
              {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
                const y = plotTop + fraction * plotHeight;
                const label = Math.round(graphMaxWpm * (1 - fraction));

                return (
                  <g key={fraction}>
                    <line
                      x1={plotLeft}
                      x2={plotLeft + plotWidth}
                      y1={y}
                      y2={y}
                      stroke="var(--line)"
                      strokeWidth="1"
                    />
                    <text
                      x={plotLeft - 10}
                      y={y + 4}
                      fill="var(--muted)"
                      fontFamily="monospace"
                      fontSize="12"
                      textAnchor="end"
                    >
                      {label}
                    </text>
                  </g>
                );
              })}

              <polygon
                points={areaPoints}
                fill="var(--accent-soft)"
                opacity="0.35"
              />
              <polyline
                points={speedLine}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />

              {state.typoTimesMs.map((elapsedMs, index) => {
                const progress = Math.max(
                  0,
                  Math.min(1, elapsedMs / graphDurationMs),
                );
                const x = plotLeft + progress * plotWidth;

                return (
                  <g key={`${elapsedMs}-${index}`}>
                    <line
                      x1={x}
                      x2={x}
                      y1={plotBottom - 16}
                      y2={plotBottom}
                      stroke="#f87171"
                      strokeWidth="2"
                    />
                    <circle
                      cx={x}
                      cy={plotBottom - 16}
                      r="4"
                      fill="#f87171"
                    >
                      <title>{`Typo at ${formatAxisTime(elapsedMs)}`}</title>
                    </circle>
                  </g>
                );
              })}

              {axisTimes.map((elapsedMs, index) => {
                const x = plotLeft + (index / 2) * plotWidth;
                const textAnchor =
                  index === 0 ? "start" : index === 2 ? "end" : "middle";

                return (
                  <text
                    key={`${elapsedMs}-${index}`}
                    x={x}
                    y={height - 6}
                    fill="var(--muted)"
                    fontFamily="monospace"
                    fontSize="12"
                    textAnchor={textAnchor}
                  >
                    {formatAxisTime(elapsedMs)}
                  </text>
                );
              })}
            </svg>
          </section>

          <div className="mt-4 grid grid-cols-3 border border-line bg-surface">
            {summaryMetrics.map(([label, value]) => (
              <div key={label} className="min-w-0 border-r border-line p-3 last:border-r-0 sm:p-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                  {label}
                </p>
                <p className="mt-2 break-words text-sm font-medium text-white sm:text-base">
                  {value}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-8 flex justify-center">
        <button
          type="button"
          onClick={onRestart}
          className="flex h-11 items-center gap-2 border border-line px-5 text-sm text-muted transition-colors hover:border-line-strong hover:text-white"
        >
          <RotateCcw aria-hidden="true" className="size-4" />
          restart
        </button>
      </div>
      <p className="mt-2 text-center font-mono text-[10px] text-muted">
        press Enter to restart
      </p>

      <div className="mt-8">
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">
          input history
        </p>
        <div className="mt-5 flex flex-wrap gap-x-3 gap-y-2 font-mono text-xl leading-8 sm:text-2xl">
          {historyWords.map((targetWord, wordIndex) => {
            const input = state.typedWords[wordIndex] ?? "";

            return (
              <span key={`${wordIndex}-${targetWord}`}>
                <span className="inline-block whitespace-nowrap">
                  {targetWord.split("").map((targetCharacter, index) => {
                    const typedCharacter = input[index];
                    const isTyped = index < input.length;
                    const isCorrect = typedCharacter === targetCharacter;

                    return (
                      <span
                        key={`${wordIndex}-${index}`}
                        className={
                          isTyped
                            ? isCorrect
                              ? "text-white"
                              : "text-red-400"
                            : "text-muted"
                        }
                      >
                        {isTyped ? typedCharacter : targetCharacter}
                      </span>
                    );
                  })}
                  {input.length > targetWord.length && (
                    <span className="text-red-400">
                      {input.slice(targetWord.length)}
                    </span>
                  )}
                </span>{" "}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
