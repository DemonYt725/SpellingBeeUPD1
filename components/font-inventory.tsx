"use client";

import { useAccount } from "@/hooks/use-account";
import { useColorApplications } from "@/hooks/use-color-applications";
import { useFontApplications } from "@/hooks/use-font-applications";
import { useGradientSettings } from "@/hooks/use-gradient-settings";
import { supabase } from "@/lib/supabase/client";
import type { ColorApplications } from "@/lib/color-applications";
import type { FontApplications } from "@/lib/font-applications";
import type {
  PlayerColorInventoryItem,
  PlayerFontInventoryItem,
  PlayerVisualUpgrades,
} from "@/lib/supabase/types";
import {
  FONT_FAMILY_OPTIONS,
  type FontFamily,
} from "@/lib/typing-preferences";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  PackageOpen,
  Palette,
  Save,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  FONT_COLORS,
  getFontColor,
  getGradientCss,
  type FontColorCode,
  type FontGradient,
  type GradientScope,
} from "@/lib/visual-upgrades";

const fontApplyOptions: {
  scope: "typing" | "spelling" | "social" | "all";
  label: string;
}[] = [
  { scope: "typing", label: "Apply to Typing Tests" },
  { scope: "spelling", label: "Apply to Spelling Bee board" },
  { scope: "social", label: "Apply to Chat & WPM History" },
  { scope: "all", label: "Apply to everything" },
];

const colorApplyOptions = [
  { scope: "typing" as const, label: "Apply to Typing Tests" },
  { scope: "spelling" as const, label: "Apply to Spelling Bee board" },
  { scope: "social" as const, label: "Apply to Chat & WPM History" },
  { scope: "background" as const, label: "Apply to background" },
  { scope: "general" as const, label: "Apply to general text" },
  { scope: "all" as const, label: "Apply to everything" },
];

const scopeLabelsForLoadout: Record<GradientScope, string> = {
  typing: "Typing Tests",
  spelling: "Spelling Bee board",
  social: "Chat & WPM History",
  background: "Background",
  general: "General text",
};

const gradientScopes: GradientScope[] = [
  "general",
  "typing",
  "spelling",
  "social",
  "background",
];

function getFontOption(code: string) {
  return FONT_FAMILY_OPTIONS.find(({ value }) => value === code);
}

function getLoadoutColorRows(
  applications?: ColorApplications,
): { label: string; code: FontColorCode }[] {
  if (!applications) {
    return [];
  }

  const rows: { label: string; code: FontColorCode }[] = [];
  const scopes = [
    ["all", "Everything"],
    ["general", "General text"],
    ["typing", "Typing Tests"],
    ["spelling", "Spelling Bee board"],
    ["social", "Chat & WPM History"],
    ["background", "Background"],
  ] as const;
  for (const [scope, label] of scopes) {
    const code = applications[scope];
    if (code) {
      rows.push({ label, code });
    }
  }
  return rows;
}

function getLoadoutFontRows(
  applications?: FontApplications,
): { label: string; code: FontFamily }[] {
  if (!applications) {
    return [];
  }

  const rows: { label: string; code: FontFamily }[] = [];
  const scopes = [
    ["all", "Everything"],
    ["typing", "Typing Tests"],
    ["spelling", "Spelling Bee board"],
    ["social", "Chat & WPM History"],
  ] as const;
  for (const [scope, label] of scopes) {
    const code = applications[scope];
    if (code) {
      rows.push({ label, code });
    }
  }
  return rows;
}

export function FontInventory() {
  const account = useAccount();
  const {
    applications: colorApplications,
    setApplications: setColorApplications,
    setColorApplication,
  } = useColorApplications();
  const {
    applications,
    setApplications: setFontApplications,
    setFontApplication,
  } = useFontApplications();
  const {
    settings: gradientSettings,
    setEnabled: setGradientsEnabled,
    setGradients,
    saveLoadout,
    equipLoadout,
  } = useGradientSettings();
  const [inventory, setInventory] = useState<PlayerFontInventoryItem[]>([]);
  const [colors, setColors] = useState<PlayerColorInventoryItem[]>([]);
  const [visualUpgrades, setVisualUpgrades] =
    useState<PlayerVisualUpgrades | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [visualLoading, setVisualLoading] = useState(false);
  const [visualError, setVisualError] = useState<string | null>(null);
  const [loadedVisualUserId, setLoadedVisualUserId] = useState<string | null>(
    null,
  );
  const [expanded, setExpanded] = useState(true);
  const [colorsExpanded, setColorsExpanded] = useState(true);
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [gradientError, setGradientError] = useState<string | null>(null);
  const [loadoutNotice, setLoadoutNotice] = useState<string | null>(null);
  const [selectedGradientSlot, setSelectedGradientSlot] = useState(1);
  const [saveLoadoutConfirmation, setSaveLoadoutConfirmation] = useState<{
    index: number;
    step: 1 | 2;
  } | null>(null);
  const userId = account.session?.user.id ?? null;

  useEffect(() => {
    let active = true;
    if (!userId) {
      return () => {
        active = false;
      };
    }

    const loadInventory = async () => {
      setLoading(true);
      setError(null);
      const { data, error: inventoryError } = await supabase
        .from("player_font_inventory")
        .select("*")
        .eq("user_id", userId)
        .order("acquired_at", { ascending: false });

      if (!active) {
        return;
      }
      if (inventoryError) {
        setError(inventoryError.message);
        setInventory([]);
      } else {
        setInventory(data);
      }
      setLoading(false);
    };

    void loadInventory();
    const refresh = () => void loadInventory();
    window.addEventListener("font-inventory-updated", refresh);
    return () => {
      active = false;
      window.removeEventListener("font-inventory-updated", refresh);
    };
  }, [userId]);

  useEffect(() => {
    let active = true;
    if (!userId) {
      return () => {
        active = false;
      };
    }

    const loadVisualInventory = async () => {
      setVisualLoading(true);
      const [colorResult, upgradesResult] = await Promise.all([
        supabase
          .from("player_color_inventory")
          .select("*")
          .eq("user_id", userId)
          .order("acquired_at", { ascending: false }),
        supabase
          .from("player_visual_upgrades")
          .select("*")
          .eq("user_id", userId)
          .maybeSingle(),
      ]);
      if (!active) {
        return;
      }

      const errors = [
        colorResult.error?.message,
        upgradesResult.error?.message,
      ].filter((message): message is string => Boolean(message));
      setVisualError(errors.length ? errors.join(" ") : null);
      if (!colorResult.error) {
        setColors(colorResult.data);
      }
      if (!upgradesResult.error) {
        setVisualUpgrades(upgradesResult.data);
        setLoadedVisualUserId(userId);
      }
      setVisualLoading(false);
    };

    void loadVisualInventory();
    window.addEventListener("visual-inventory-updated", loadVisualInventory);
    return () => {
      active = false;
      window.removeEventListener(
        "visual-inventory-updated",
        loadVisualInventory,
      );
    };
  }, [userId]);

  const appliedScope = (fontCode: FontFamily): string | null => {
    if (applications.all === fontCode) {
      return "everything";
    }
    const scopes = [
      ["typing", "Typing Tests"],
      ["spelling", "Spelling Bee board"],
      ["social", "Chat & WPM History"],
    ] as const;
    const active = scopes
      .filter(([scope]) => applications[scope] === fontCode)
      .map(([, label]) => label);
    return active.length ? active.join(", ") : null;
  };

  const appliedColorScope = (colorCode: FontColorCode): string | null => {
    const active: string[] = [];
    if (colorApplications.all === colorCode) {
      active.push("everything");
    }
    if (colorApplications.general === colorCode) {
      active.push("general text");
    }
    const scopes = [
      ["typing", "Typing Tests"],
      ["spelling", "Spelling Bee board"],
      ["social", "Chat & WPM History"],
    ] as const;
    active.push(
      ...scopes
        .filter(([scope]) => colorApplications[scope] === colorCode)
        .map(([, label]) => label),
    );
    if (colorApplications.background === colorCode) {
      active.push("background");
    }
    return active.length ? active.join(", ") : null;
  };

  const currentUpgrades =
    loadedVisualUserId === userId ? visualUpgrades : null;
  const gradientsUnlocked = currentUpgrades?.font_gradients ?? false;
  const gradientCapacity = gradientsUnlocked
    ? Math.max(
        1,
        Math.min(3, 1 + (currentUpgrades?.gradient_slot_bonus ?? 0)),
      )
    : 0;
  const loadoutCapacity = currentUpgrades?.loadout_slots ?? 0;
  const ownedColorCodes = colors.map((color) => color.color_code);
  const availableGradients = gradientSettings.gradients.slice(
    0,
    gradientCapacity,
  );
  const selectedSlotIndex = Math.min(
    Math.max(1, selectedGradientSlot),
    Math.max(1, gradientCapacity),
  ) - 1;
  const selectedGradient = availableGradients[selectedSlotIndex] ?? null;

  useEffect(() => {
    if (
      !gradientsUnlocked ||
      gradientSettings.gradients.length >= gradientCapacity
    ) {
      return;
    }

    const nextGradients = [...gradientSettings.gradients];
    const usedScopes = new Set(nextGradients.map((gradient) => gradient.scope));
    while (nextGradients.length < gradientCapacity) {
      const scope = gradientScopes.find(
        (candidate) => !usedScopes.has(candidate),
      );
      if (!scope) {
        break;
      }
      nextGradients.push({
        id: crypto.randomUUID(),
        colors: [],
        scope,
      });
      usedScopes.add(scope);
    }
    if (nextGradients.length > gradientSettings.gradients.length) {
      setGradients(nextGradients);
    }
  }, [
    gradientCapacity,
    gradientSettings.gradients,
    gradientsUnlocked,
    setGradients,
  ]);

  const updateGradient = (
    gradientId: string,
    update: (gradient: FontGradient) => FontGradient,
  ) => {
    setGradients(
      gradientSettings.gradients.map((gradient) =>
        gradient.id === gradientId ? update(gradient) : gradient,
      ),
    );
    setGradientError(null);
  };

  const toggleGradientColor = (
    gradient: FontGradient,
    colorCode: FontColorCode,
  ) => {
    const selected = gradient.colors.includes(colorCode);
    if (!selected && gradient.colors.length >= 3) {
      return;
    }
    updateGradient(gradient.id, (current) => ({
      ...current,
      colors: selected
        ? current.colors.filter((color) => color !== colorCode)
        : [...current.colors, colorCode],
    }));
  };

  const moveGradientColor = (
    gradient: FontGradient,
    colorIndex: number,
    shift: -1 | 1,
  ) => {
    const destination = colorIndex + shift;
    if (destination < 0 || destination >= gradient.colors.length) {
      return;
    }
    updateGradient(gradient.id, (current) => {
      const colors = [...current.colors];
      [colors[colorIndex], colors[destination]] = [
        colors[destination],
        colors[colorIndex],
      ];
      return { ...current, colors };
    });
  };

  const runGradientAction = (action: () => void) => {
    setGradientError(null);
    setLoadoutNotice(null);
    try {
      action();
    } catch (caughtError) {
      setGradientError(
        caughtError instanceof Error
          ? caughtError.message
          : "Could not update gradient settings.",
      );
    }
  };

  return (
    <main className="mx-auto w-full max-w-[1600px] px-3 pb-8 pt-5 sm:px-8 sm:pb-16 sm:pt-10">
      <header className="border-b border-line pb-7">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted">
          your items
        </p>
        <h1 className="mt-2 text-3xl font-medium text-white sm:mt-3 sm:text-5xl">
          Inventory
        </h1>
      </header>

      <nav
        aria-label="Inventory categories"
        className="sticky top-0 z-20 mt-4 flex gap-1 overflow-x-auto rounded-md border border-line bg-surface px-1.5 py-1.5 sm:mt-6 sm:px-2 sm:py-2"
      >
        <a
          href="#inventory-fonts"
          onClick={() => setExpanded(true)}
          className="flex min-h-9 shrink-0 items-center gap-2 px-3 font-mono text-[11px] lowercase text-muted transition-colors hover:bg-surface-raised hover:text-white"
        >
          <PackageOpen aria-hidden="true" className="size-3.5" />
          <span>fonts</span>
        </a>
        <a
          href="#inventory-font-colors"
          onClick={() => setColorsExpanded(true)}
          className="flex min-h-9 shrink-0 items-center gap-2 px-3 font-mono text-[11px] lowercase text-muted transition-colors hover:bg-surface-raised hover:text-white"
        >
          <Palette
            aria-hidden="true"
            className="size-3.5 text-fuchsia-400"
          />
          <span>font color</span>
        </a>
      </nav>

      <section
        id="inventory-fonts"
        aria-labelledby="inventory-fonts-title"
        className="scroll-mt-24 pt-5 sm:pt-8"
      >
        <h2 id="inventory-fonts-title">
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls="inventory-fonts-content"
            onClick={() => setExpanded((value) => !value)}
            className="category-toggle-button flex items-center gap-2 text-left text-2xl font-medium lowercase text-white sm:gap-3 sm:text-5xl"
          >
            <ChevronDown
              aria-hidden="true"
              className={`size-5 text-muted transition-transform duration-300 sm:size-8 ${
                expanded ? "" : "-rotate-90"
              }`}
            />
            fonts
          </button>
        </h2>
        <div
          id="inventory-fonts-content"
          aria-hidden={!expanded}
          inert={!expanded}
          className={`settings-category-content ${
            expanded ? "" : "settings-category-content-collapsed"
          }`}
        >
          <div className="min-h-0 overflow-hidden">
            {!userId ? (
              <p className="mt-6 border border-line bg-surface p-5 text-sm text-muted">
                Sign in to view and use your font collection.
              </p>
            ) : loading ? (
              <p role="status" className="mt-6 text-sm text-muted">
                Loading your fonts...
              </p>
            ) : error ? (
              <p role="alert" className="mt-6 border border-red-900 bg-red-950/30 p-4 text-sm text-red-300">
                Could not load your fonts: {error}
              </p>
            ) : inventory.length === 0 ? (
              <div className="mt-6 border border-line bg-surface p-7 text-center">
                <p className="text-sm text-muted">
                  Your font collection is empty.
                </p>
                <Link
                  href="/shop"
                  className="mt-4 inline-flex min-h-10 items-center border border-line-strong px-4 text-xs text-white transition-colors hover:border-accent hover:text-accent"
                >
                  Browse the shop
                </Link>
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {inventory.map((item) => {
                  const font = getFontOption(item.font_code);
                  if (!font) {
                    return (
                      <p
                        key={item.id}
                        role="alert"
                        className="border border-red-900 p-4 text-sm text-red-300"
                      >
                        This item contains an unknown font ({item.font_code}).
                      </p>
                    );
                  }
                  const applied = appliedScope(font.value);
                  return (
                    <article
                      key={item.id}
                      className="flex min-w-0 flex-col gap-2 border border-line bg-surface p-3 sm:gap-3 sm:p-4 xl:flex-row xl:items-center xl:justify-between"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          aria-hidden="true"
                          className="grid size-9 shrink-0 place-items-center border border-line-strong bg-surface-raised text-sm text-accent sm:size-11 sm:text-base"
                          style={{ fontFamily: font.stack }}
                        >
                          Aa
                        </span>
                        <div className="min-w-0">
                          <p
                            className="truncate text-sm font-medium text-white"
                            style={{ fontFamily: font.stack }}
                          >
                            {font.label}
                          </p>
                          <p className="mt-1 min-h-7 font-mono text-[9px] uppercase leading-3 tracking-[0.1em] text-muted">
                            {applied
                              ? `Applied to ${applied}`
                              : "Not currently applied"}
                          </p>
                        </div>
                      </div>
                      <div className="relative xl:shrink-0">
                        <button
                          type="button"
                          aria-expanded={openItem === item.id}
                          aria-controls={`font-apply-${item.id}`}
                          onClick={() =>
                            setOpenItem((current) =>
                              current === item.id ? null : item.id,
                            )
                          }
                          className="min-h-9 w-full border border-line-strong px-3 text-[11px] text-white transition-colors hover:border-accent hover:text-accent xl:w-auto"
                        >
                          Apply to...
                        </button>
                        {openItem === item.id && (
                          <div
                            id={`font-apply-${item.id}`}
                            className="absolute right-0 top-full z-20 mt-2 grid min-w-64 border border-line bg-surface-raised p-1 shadow-xl"
                          >
                            {fontApplyOptions.map(({ scope, label }) => (
                              <button
                                key={scope}
                                type="button"
                                onClick={() => {
                                  setFontApplication(scope, font.value);
                                  setOpenItem(null);
                                }}
                                className="min-h-10 px-3 text-left text-xs text-muted transition-colors hover:bg-surface hover:text-white"
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      <section
        id="inventory-font-colors"
        aria-labelledby="inventory-font-colors-title"
        className="scroll-mt-24 pt-6 sm:pt-10"
      >
        <h2 id="inventory-font-colors-title">
          <button
            type="button"
            aria-expanded={colorsExpanded}
            aria-controls="inventory-font-colors-content"
            onClick={() => setColorsExpanded((value) => !value)}
            className="category-toggle-button flex items-center gap-2 text-left text-2xl font-medium lowercase text-white sm:gap-3 sm:text-5xl"
          >
            <ChevronDown
              aria-hidden="true"
              className={`size-5 text-muted transition-transform duration-300 sm:size-8 ${
                colorsExpanded ? "" : "-rotate-90"
              }`}
            />
            font color
          </button>
        </h2>
        <div
          id="inventory-font-colors-content"
          aria-hidden={!colorsExpanded}
          inert={!colorsExpanded}
          className={`settings-category-content ${
            colorsExpanded ? "" : "settings-category-content-collapsed"
          }`}
        >
          <div className="min-h-0 overflow-hidden">
            {!userId ? (
              <p className="mt-6 border border-line bg-surface p-5 text-sm text-muted">
                Sign in to view your font colors.
              </p>
            ) : visualLoading ? (
              <p role="status" className="mt-6 text-sm text-muted">
                Loading your visual inventory...
              </p>
            ) : visualError ? (
              <p
                role="alert"
                className="mt-6 border border-red-900 bg-red-950/30 p-4 text-sm text-red-300"
              >
                Could not load visual inventory: {visualError}
              </p>
            ) : (
              <>
                <p className="mt-5 text-sm text-muted">
                  {colors.length} of {FONT_COLORS.length} colors collected
                </p>
                {colors.length === 0 ? (
                  <div className="mt-4 border border-line bg-surface p-6 text-center">
                    <p className="text-sm text-muted">
                      Open Font Color crates to start collecting colors.
                    </p>
                    <Link
                      href="/shop#shop-crates"
                      className="mt-4 inline-flex min-h-10 items-center border border-line-strong px-4 text-xs text-white transition-colors hover:border-accent hover:text-accent"
                    >
                      Browse color crates
                    </Link>
                  </div>
                ) : (
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {colors.map((item) => {
                      const color = getFontColor(item.color_code);
                      const applied = color
                        ? appliedColorScope(color.code)
                        : null;
                      return color ? (
                        <article
                          key={item.id}
                          className="flex flex-col gap-2 border border-line bg-surface p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:p-4"
                        >
                          <div className="flex items-center gap-4">
                            <span
                              role="img"
                              aria-label={`${color.label} color`}
                              className="size-9 shrink-0 rounded-md border border-white/20 shadow-inner sm:size-11"
                              style={{ backgroundColor: color.hex }}
                            />
                            <div>
                              <h3 className="text-sm font-medium text-white">
                                {color.label}
                              </h3>
                              <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
                                {color.hex}
                              </p>
                              <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
                                {applied
                                  ? `Applied to ${applied}`
                                  : "Not currently applied"}
                              </p>
                            </div>
                          </div>
                          <div className="relative">
                            <button
                              type="button"
                              aria-expanded={
                                openItem === `color-${item.id}`
                              }
                              aria-controls={`color-apply-${item.id}`}
                              onClick={() =>
                                setOpenItem((current) =>
                                  current === `color-${item.id}`
                                    ? null
                                    : `color-${item.id}`,
                                )
                              }
                              className="min-h-10 border border-line-strong px-4 text-xs text-white transition-colors hover:border-accent hover:text-accent"
                            >
                              Apply to...
                            </button>
                            {openItem === `color-${item.id}` && (
                              <div
                                id={`color-apply-${item.id}`}
                                className="absolute right-0 top-full z-20 mt-2 grid min-w-64 border border-line bg-surface-raised p-1 shadow-xl"
                              >
                                {colorApplyOptions.map(({ scope, label }) => (
                                  <button
                                    key={scope}
                                    type="button"
                                    onClick={() => {
                                      setColorApplication(scope, color.code);
                                      setOpenItem(null);
                                    }}
                                    className="min-h-10 px-3 text-left text-xs text-muted transition-colors hover:bg-surface hover:text-white"
                                  >
                                    {label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </article>
                      ) : (
                        <p
                          key={item.id}
                          role="alert"
                          className="border border-red-900 p-4 text-sm text-red-300"
                        >
                          Unknown color ({item.color_code})
                        </p>
                      );
                    })}
                  </div>
                )}

                <section className="gradient-ui-panel mt-6 border border-line bg-surface p-3 sm:mt-8 sm:p-7">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="text-lg font-medium text-white">
                        Animated font gradients
                      </h3>
                      <p className="mt-1 text-sm text-muted">
                        Build ordered gradients from colors you own.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!gradientsUnlocked}
                      aria-pressed={
                        gradientsUnlocked && gradientSettings.enabled
                      }
                      onClick={() =>
                        runGradientAction(() =>
                          setGradientsEnabled(!gradientSettings.enabled),
                        )
                      }
                      className={`gradient-control-button gradient-control-button--primary min-h-10 border px-4 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                        gradientSettings.enabled && gradientsUnlocked
                          ? "border-accent bg-accent-soft text-accent"
                          : "border-line-strong text-muted hover:text-white"
                      }`}
                    >
                      Gradients -{" "}
                      {!gradientsUnlocked
                        ? "LOCKED"
                        : gradientSettings.enabled
                          ? "ON"
                          : "OFF"}
                    </button>
                  </div>

                  {!gradientsUnlocked && (
                    <p className="mt-4 text-sm text-muted">
                      Unlock Font Gradients in{" "}
                      <Link
                        href="/shop#shop-visual-upgrades"
                        className="text-accent hover:underline"
                      >
                        Visual Upgrades
                      </Link>{" "}
                      for 5,000 coins.
                    </p>
                  )}

                  {gradientsUnlocked && (
                    <div className="mt-6">
                      <div
                        aria-label="Gradient slot controls"
                        className="flex flex-wrap items-center gap-2"
                      >
                        <button
                          type="button"
                          aria-label="Previous gradient slot"
                          disabled={selectedSlotIndex === 0}
                          onClick={() =>
                            setSelectedGradientSlot(
                              Math.max(1, selectedSlotIndex),
                            )
                          }
                          className="gradient-control-button gradient-control-button--primary grid size-9 place-items-center border border-line-strong text-muted hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <ChevronLeft aria-hidden="true" className="size-4" />
                        </button>
                        <p
                          aria-live="polite"
                          className="min-w-36 text-center font-mono text-xs uppercase tracking-[0.14em] text-muted"
                        >
                          Gradient slots ·{" "}
                          {selectedSlotIndex + 1}/{gradientCapacity}
                        </p>
                        <button
                          type="button"
                          aria-label="Next gradient slot"
                          disabled={selectedSlotIndex >= gradientCapacity - 1}
                          onClick={() =>
                            setSelectedGradientSlot(
                              Math.min(
                                gradientCapacity,
                                selectedSlotIndex + 2,
                              ),
                            )
                          }
                          className="gradient-control-button gradient-control-button--secondary grid size-9 place-items-center border border-line-strong text-muted hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <ChevronRight aria-hidden="true" className="size-4" />
                        </button>
                      </div>

                      {gradientSettings.gradients.length === 0 && (
                        <p className="mt-4 text-sm text-muted">
                          Preparing your saved gradient slots...
                        </p>
                      )}

                      <div className="mt-4 grid gap-4">
                        {selectedGradient &&
                          [selectedGradient].map((gradient) => {
                            const gradientIndex = selectedSlotIndex;
                            const orderedColors = gradient.colors
                              .map((code) => getFontColor(code))
                              .filter((color) => color !== undefined);
                            const usedScopes = new Set(
                              availableGradients
                                .filter((other) => other.id !== gradient.id)
                                .map((other) => other.scope),
                            );
                            return (
                              <article
                                key={gradient.id}
                                className="gradient-ui-slot border border-line bg-background p-4 sm:p-5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                  <div>
                                    <h4 className="font-mono text-xs uppercase tracking-[0.14em] text-white">
                                      Gradient slot {gradientIndex + 1}
                                    </h4>
                                    <p className="mt-1 text-xs text-muted">
                                      Applied to{" "}
                                      {scopeLabelsForLoadout[gradient.scope]}
                                    </p>
                                  </div>
                                </div>

                                <label className="mt-4 block text-xs text-muted">
                                  Apply to
                                  <select
                                    value={gradient.scope}
                                    onChange={(event) =>
                                      runGradientAction(() =>
                                        updateGradient(
                                          gradient.id,
                                          (current) => ({
                                            ...current,
                                            scope: event.target
                                              .value as GradientScope,
                                          }),
                                        ),
                                      )
                                    }
                                    className="gradient-control-select mt-2 min-h-10 w-full border border-line bg-surface px-3 text-xs text-white sm:max-w-xs"
                                  >
                                    {(
                                      [
                                        ["typing", "Typing Tests"],
                                        ["spelling", "Spelling Bee board"],
                                        ["social", "Chat & WPM History"],
                                        ["background", "Background"],
                                        ["general", "General text"],
                                      ] as const
                                    ).map(([scope, label]) => (
                                      <option
                                        key={scope}
                                        value={scope}
                                        disabled={
                                          scope !== gradient.scope &&
                                          usedScopes.has(scope)
                                        }
                                      >
                                        {label}
                                      </option>
                                    ))}
                                  </select>
                                </label>

                                <div className="mt-4">
                                  <p className="text-xs text-muted">
                                    Color order · {gradient.colors.length}/3
                                  </p>
                                  <div className="mt-2 flex flex-wrap gap-2">
                                    {gradient.colors.map((code, colorIndex) => {
                                      const color = getFontColor(code);
                                      if (!color) {
                                        return null;
                                      }
                                      return (
                                        <div
                                          key={`${gradient.id}-${code}`}
                                          className="flex items-center gap-1 border border-line bg-surface p-1"
                                        >
                                          <span
                                            className="size-7 rounded-sm"
                                            style={{
                                              backgroundColor: color.hex,
                                            }}
                                          />
                                          <span className="px-1 text-[10px] text-muted">
                                            {colorIndex + 1}
                                          </span>
                                          <button
                                            type="button"
                                            aria-label={`Move ${color.label} earlier`}
                                            disabled={colorIndex === 0}
                                            onClick={() =>
                                              runGradientAction(() =>
                                                moveGradientColor(
                                                  gradient,
                                                  colorIndex,
                                                  -1,
                                                ),
                                              )
                                            }
                                            className="gradient-control-button gradient-control-button--primary grid size-7 place-items-center text-muted hover:text-white disabled:opacity-30"
                                          >
                                            <ChevronLeft
                                              aria-hidden="true"
                                              className="size-3.5"
                                            />
                                          </button>
                                          <button
                                            type="button"
                                            aria-label={`Move ${color.label} later`}
                                            disabled={
                                              colorIndex ===
                                              gradient.colors.length - 1
                                            }
                                            onClick={() =>
                                              runGradientAction(() =>
                                                moveGradientColor(
                                                  gradient,
                                                  colorIndex,
                                                  1,
                                                ),
                                              )
                                            }
                                            className="gradient-control-button gradient-control-button--secondary grid size-7 place-items-center text-muted hover:text-white disabled:opacity-30"
                                          >
                                            <ChevronRight
                                              aria-hidden="true"
                                              className="size-3.5"
                                            />
                                          </button>
                                          <button
                                            type="button"
                                            aria-label={`Remove ${color.label}`}
                                            onClick={() =>
                                              runGradientAction(() =>
                                                toggleGradientColor(
                                                  gradient,
                                                  code,
                                                ),
                                              )
                                            }
                                            className="gradient-control-button gradient-control-button--tertiary grid size-7 place-items-center text-muted hover:text-red-300"
                                          >
                                            <X
                                              aria-hidden="true"
                                              className="size-3.5"
                                            />
                                          </button>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>

                                <div className="mt-4">
                                  <p className="text-xs text-muted">
                                    Choose colors you own. Click a selected color
                                    to remove it.
                                  </p>
                                  {ownedColorCodes.length === 0 ? (
                                    <p className="mt-3 text-xs text-muted">
                                      No colors yet. Open a Font Color crate to
                                      collect some.
                                    </p>
                                  ) : (
                                    <div className="mt-3 grid w-fit grid-cols-6 gap-2 sm:grid-cols-8">
                                      {ownedColorCodes.map((code) => {
                                        const color = getFontColor(code);
                                        if (!color) {
                                          return null;
                                        }
                                        const colorCode = color.code;
                                        const selected =
                                          gradient.colors.includes(colorCode);
                                        return (
                                          <button
                                            key={code}
                                            type="button"
                                            aria-label={`${selected ? "Remove" : "Add"} ${color.label} ${
                                              selected ? "from" : "to"
                                            } gradient`}
                                            aria-pressed={selected}
                                            disabled={
                                              !selected &&
                                              gradient.colors.length >= 3
                                            }
                                            onClick={() =>
                                              runGradientAction(() =>
                                                toggleGradientColor(
                                                  gradient,
                                                  colorCode,
                                                ),
                                              )
                                            }
                                            className={`grid size-10 place-items-center rounded-md border-2 transition-transform hover:scale-105 disabled:cursor-not-allowed disabled:opacity-35 ${
                                              selected
                                                ? "border-white ring-2 ring-accent"
                                                : "border-transparent"
                                            }`}
                                            style={{
                                              backgroundColor: color.hex,
                                            }}
                                            title={color.label}
                                          >
                                            {selected && (
                                              <span className="text-xs font-bold text-black">
                                                {gradient.colors.indexOf(
                                                  colorCode,
                                                ) + 1}
                                              </span>
                                            )}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>

                                {orderedColors.length > 0 ? (
                                  <div className="mt-5 flex min-h-14 items-center justify-center border border-line bg-surface">
                                    <span
                                      className="animated-font-gradient text-2xl font-bold tracking-wide"
                                      style={{
                                        backgroundImage: getGradientCss(
                                          gradient.colors,
                                        ),
                                      }}
                                    >
                                      Demon XIV
                                    </span>
                                  </div>
                                ) : (
                                  <div className="mt-5 flex min-h-14 items-center justify-center border border-dashed border-line text-sm text-muted">
                                    Select at least one color to preview
                                  </div>
                                )}
                              </article>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {gradientError && (
                    <p
                      role="alert"
                      className="mt-4 text-sm text-red-300"
                    >
                      {gradientError}
                    </p>
                  )}
                  {loadoutNotice && (
                    <p role="status" className="mt-4 text-sm text-emerald-300">
                      {loadoutNotice}
                    </p>
                  )}

                  {gradientsUnlocked && loadoutCapacity > 0 && (
                    <section className="mt-8 border-t border-line pt-6">
                      <div>
                        <h4 className="font-mono text-xs uppercase tracking-[0.14em] text-white">
                          Loadouts
                        </h4>
                        <p className="mt-1 text-xs text-muted">
                          Save gradients, solid colors, fonts, and their
                          application areas to restore them together.
                        </p>
                      </div>
                      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {Array.from(
                          { length: loadoutCapacity },
                          (_, index) => {
                            const loadout =
                              gradientSettings.loadouts[index] ?? null;
                            const gradientRows =
                              loadout?.gradients.filter(
                                (gradient) => gradient.colors.length > 0,
                              ) ?? [];
                            const colorRows = getLoadoutColorRows(
                              loadout?.colors,
                            );
                            const fontRows = getLoadoutFontRows(
                              loadout?.fonts,
                            );
                            return (
                              <article
                                key={index}
                                className="gradient-ui-slot border border-line bg-background p-4"
                              >
                                <div className="flex items-center justify-between gap-3">
                                  <h5 className="text-sm font-medium text-white">
                                    Loadout {index + 1}
                                  </h5>
                                  {loadout && (
                                    <span className="text-[10px] text-emerald-300">
                                      Saved
                                    </span>
                                  )}
                                </div>
                                {loadout ? (
                                  <div className="mt-3 space-y-3">
                                    {gradientRows.map((gradient) => (
                                      <div key={gradient.id}>
                                        <p className="text-[10px] text-muted">
                                          {scopeLabelsForLoadout[gradient.scope]}{" "}
                                          gradient
                                        </p>
                                        <div className="mt-1 flex flex-wrap gap-1">
                                          {gradient.colors.map((code) => {
                                            const color = getFontColor(code);
                                            return color ? (
                                              <span
                                                key={`${gradient.id}-${code}`}
                                                role="img"
                                                aria-label={color.label}
                                                title={`${color.label} ${color.hex}`}
                                                className="size-4 rounded-sm border border-white/20"
                                                style={{
                                                  backgroundColor: color.hex,
                                                }}
                                              />
                                            ) : null;
                                          })}
                                        </div>
                                      </div>
                                    ))}
                                    {colorRows.map(({ label, code }) => {
                                      const color = getFontColor(code);
                                      return color ? (
                                        <div
                                          key={`color-${label}`}
                                          className="flex items-center gap-2"
                                        >
                                          <span
                                            role="img"
                                            aria-label={color.label}
                                            title={`${color.label} ${color.hex}`}
                                            className="size-4 shrink-0 rounded-sm border border-white/20"
                                            style={{
                                              backgroundColor: color.hex,
                                            }}
                                          />
                                          <span className="text-[10px] text-muted">
                                            Color · {color.label} · {label}
                                          </span>
                                        </div>
                                      ) : null;
                                    })}
                                    {fontRows.map(({ label, code }) => {
                                      const font = getFontOption(code);
                                      return font ? (
                                        <p
                                          key={`font-${label}`}
                                          className="text-[10px] text-muted"
                                          style={{ fontFamily: font.stack }}
                                        >
                                          Font · {label} · {font.label}
                                        </p>
                                      ) : null;
                                    })}
                                    {gradientRows.length === 0 &&
                                      colorRows.length === 0 &&
                                      fontRows.length === 0 && (
                                        <p className="text-xs text-muted">
                                          Empty loadout
                                        </p>
                                      )}
                                  </div>
                                ) : (
                                  <p className="mt-2 text-xs text-muted">
                                    Empty loadout
                                  </p>
                                )}
                                <div className="mt-4 flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    disabled={
                                      gradientSettings.gradients.length === 0
                                    }
                                    onClick={() =>
                                      setSaveLoadoutConfirmation({
                                        index,
                                        step: 1,
                                      })
                                    }
                                    className="gradient-control-button gradient-control-button--primary inline-flex min-h-9 items-center gap-2 border border-line-strong px-3 text-[11px] text-white hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    <Save
                                      aria-hidden="true"
                                      className="size-3.5"
                                    />
                                    Save current
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!loadout}
                                    onClick={() =>
                                      runGradientAction(() => {
                                        const equipped =
                                          equipLoadout(index);
                                        if (equipped.colors) {
                                          setColorApplications(
                                            equipped.colors,
                                          );
                                        }
                                        if (equipped.fonts) {
                                          setFontApplications(
                                            equipped.fonts,
                                          );
                                        }
                                        setLoadoutNotice(
                                          `Equipped Loadout ${index + 1}.`,
                                        );
                                      })
                                    }
                                    className="gradient-control-button gradient-control-button--secondary min-h-9 border border-line px-3 text-[11px] text-muted hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    Equip
                                  </button>
                                </div>
                              </article>
                            );
                          },
                        )}
                      </div>
                    </section>
                  )}
                </section>
              </>
            )}
          </div>
        </div>
      </section>
      {saveLoadoutConfirmation && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 px-4">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="save-loadout-confirm-title"
            aria-describedby="save-loadout-confirm-description"
            className="w-full max-w-lg border border-line bg-surface p-6 shadow-2xl"
          >
            <h2
              id="save-loadout-confirm-title"
              className="text-xl font-medium text-white"
            >
              {saveLoadoutConfirmation.step === 1
                ? `Confirm save to Loadout ${saveLoadoutConfirmation.index + 1}`
                : "Final confirmation"}
            </h2>
            <p
              id="save-loadout-confirm-description"
              className="mt-3 text-sm leading-6 text-muted"
            >
              {saveLoadoutConfirmation.step === 1
                ? `Your current gradients, colors, and fonts will be saved to Loadout ${saveLoadoutConfirmation.index + 1}. Continue to the final confirmation?`
                : `Saving will replace the contents of Loadout ${saveLoadoutConfirmation.index + 1} with your current gradients, colors, and fonts. This cannot be undone.`}
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setSaveLoadoutConfirmation(null)}
                className="min-h-10 border border-line-strong px-4 text-xs text-muted hover:text-white"
              >
                Cancel
              </button>
              {saveLoadoutConfirmation.step === 2 && (
                <button
                  type="button"
                  onClick={() =>
                    setSaveLoadoutConfirmation((current) =>
                      current ? { ...current, step: 1 } : current,
                    )
                  }
                  className="min-h-10 border border-line-strong px-4 text-xs text-muted hover:text-white"
                >
                  Back
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (saveLoadoutConfirmation.step === 1) {
                    setSaveLoadoutConfirmation({
                      ...saveLoadoutConfirmation,
                      step: 2,
                    });
                    return;
                  }

                  const { index } = saveLoadoutConfirmation;
                  runGradientAction(() => {
                    saveLoadout(index, loadoutCapacity, {
                      gradients: gradientSettings.gradients,
                      colors: colorApplications,
                      fonts: applications,
                    });
                    setLoadoutNotice(
                      `Saved gradients, colors, and fonts to Loadout ${index + 1}.`,
                    );
                  });
                  setSaveLoadoutConfirmation(null);
                }}
                className="min-h-10 border border-accent bg-accent/20 px-4 text-xs text-white hover:bg-accent/30"
              >
                {saveLoadoutConfirmation.step === 1
                  ? "Continue"
                  : "Confirm save"}
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
