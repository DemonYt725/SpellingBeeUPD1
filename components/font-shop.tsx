"use client";

import { useAccount } from "@/hooks/use-account";
import { useGradientSettings } from "@/hooks/use-gradient-settings";
import { supabase } from "@/lib/supabase/client";
import type { PlayerVisualUpgrades } from "@/lib/supabase/types";
import {
  FONT_FAMILY_OPTIONS,
  type FontFamily,
} from "@/lib/typing-preferences";
import {
  FONT_COLORS,
  getFontColor,
  type FontColorCode,
  type GradientLoadout,
  type GradientScope,
  type VisualUpgradeCode,
} from "@/lib/visual-upgrades";
import {
  ChevronDown,
  Coins,
  Gift,
  PackageOpen,
  Palette,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

const ROLL_SLOT_COUNT = 54;
const WINNING_SLOT_INDEX = 41;
const CHRISTMAS_BUNDLE_CODE = "christmas-2026";
const CHRISTMAS_BUNDLE_LOADOUT: Omit<GradientLoadout, "name"> = {
  gradients: [
    {
      id: "christmas-2026-background",
      colors: ["burgundy", "rose", "emerald"],
      scope: "background",
    },
    {
      id: "christmas-2026-general",
      colors: ["emerald", "rose"],
      scope: "general",
    },
    {
      id: "christmas-2026-spelling",
      colors: ["rose", "burgundy", "emerald"],
      scope: "spelling",
    },
  ],
  colors: {
    all: null,
    general: "emerald",
    typing: null,
    spelling: null,
    social: null,
    background: "burgundy",
  },
  fonts: {
    all: "consolas",
    typing: null,
    spelling: null,
    social: null,
  },
};
const CHRISTMAS_FONTS: readonly FontFamily[] = ["consolas"];
const CHRISTMAS_SOLID_COLORS: {
  scope: string;
  code: FontColorCode;
}[] = [
  { scope: "Background", code: "burgundy" },
  { scope: "General text", code: "emerald" },
];
const gradientScopeLabels: Record<GradientScope, string> = {
  typing: "Typing Tests",
  spelling: "Spelling Bee board",
  social: "Chat & WPM History",
  background: "Background",
  general: "General text",
};

type RollItem = { kind: "font" | "color"; code: string };
type CrateReward = RollItem & { duplicate: boolean; refundCoins: number };
type CrateKind = RollItem["kind"];

function randomItem(
  kind: CrateKind,
  ownedCodes: ReadonlySet<string>,
): RollItem {
  const items =
    kind === "font"
      ? FONT_FAMILY_OPTIONS.map(({ value }) => value)
      : FONT_COLORS.map(({ code }) => code);
  const weightedItems = items.flatMap((code) =>
    ownedCodes.has(code) ? [code] : [code, code],
  );
  return {
    kind,
    code: weightedItems[Math.floor(Math.random() * weightedItems.length)],
  };
}

function getItemLabel(item: RollItem): string {
  return item.kind === "font"
    ? FONT_FAMILY_OPTIONS.find(({ value }) => value === item.code)?.label ??
        "Unknown font"
    : getFontColor(item.code)?.label ?? "Unknown color";
}

export function FontShop() {
  const account = useAccount();
  const { saveLoadout } = useGradientSettings();
  const [expanded, setExpanded] = useState({
    crates: true,
    upgrades: true,
    eventItems: true,
  });
  const [purchasePending, setPurchasePending] = useState(false);
  const [upgradePending, setUpgradePending] =
    useState<VisualUpgradeCode | null>(null);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);
  const [reward, setReward] = useState<CrateReward | null>(null);
  const [rollSlots, setRollSlots] = useState<RollItem[]>([]);
  const [rollStarted, setRollStarted] = useState(false);
  const [rollFinished, setRollFinished] = useState(false);
  const [rollDistance, setRollDistance] = useState(0);
  const [upgradeState, setUpgradeState] =
    useState<PlayerVisualUpgrades | null>(null);
  const [upgradeStateUserId, setUpgradeStateUserId] = useState<string | null>(
    null,
  );
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [inventoryError, setInventoryError] = useState<string | null>(null);
  const [bundleClaimStatus, setBundleClaimStatus] = useState<{
    userId: string;
    claimed: boolean;
  } | null>(null);
  const [bundleClaimPending, setBundleClaimPending] = useState(false);
  const [bundleConfirmOpen, setBundleConfirmOpen] = useState(false);
  const [bundleError, setBundleError] = useState<string | null>(null);
  const userId = account.session?.user.id ?? null;
  const viewportRef = useRef<HTMLDivElement>(null);
  const winningSlotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    if (!userId) {
      return () => {
        active = false;
      };
    }

    const loadVisualInventory = async () => {
      setInventoryLoading(true);
      const [upgradesResult, bundleClaimResult] = await Promise.all([
        supabase
          .from("player_visual_upgrades")
          .select("*")
          .eq("user_id", userId)
          .maybeSingle(),
        supabase
          .from("player_event_bundle_claims")
          .select("bundle_code")
          .eq("user_id", userId)
          .eq("bundle_code", CHRISTMAS_BUNDLE_CODE)
          .maybeSingle(),
      ]);
      if (!active) {
        return;
      }

      setInventoryError(upgradesResult.error?.message ?? null);
      setBundleError(bundleClaimResult.error?.message ?? null);
      if (!upgradesResult.error) {
        setUpgradeState(upgradesResult.data);
        setUpgradeStateUserId(userId);
      }
      if (!bundleClaimResult.error) {
        setBundleClaimStatus({
          userId,
          claimed: bundleClaimResult.data !== null,
        });
      }
      setInventoryLoading(false);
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

  useEffect(() => {
    if (
      !reward ||
      !rollSlots.length ||
      !viewportRef.current ||
      !winningSlotRef.current
    ) {
      return;
    }

    const viewport = viewportRef.current;
    const winningSlot = winningSlotRef.current;
    const centerOffset =
      winningSlot.getBoundingClientRect().left -
      viewport.getBoundingClientRect().left +
      winningSlot.offsetWidth / 2 -
      viewport.clientWidth / 2;
    setRollDistance(Math.max(0, centerOffset));
    setRollStarted(false);
    setRollFinished(false);
    const frame = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => setRollStarted(true));
    });
    return () => window.cancelAnimationFrame(frame);
  }, [reward, rollSlots]);

  const buyCrate = async (kind: CrateKind) => {
    setPurchaseError(null);
    setPurchasePending(true);
    try {
      const currentUserId = account.session?.user.id;
      if (!currentUserId) {
        throw new Error("Authentication required");
      }

      let ownedCodes: Set<string>;
      if (kind === "font") {
        const { data, error } = await supabase
          .from("player_font_inventory")
          .select("font_code")
          .eq("user_id", currentUserId);
        if (error) {
          throw error;
        }
        ownedCodes = new Set(data.map(({ font_code }) => font_code));
      } else {
        const { data, error } = await supabase
          .from("player_color_inventory")
          .select("color_code")
          .eq("user_id", currentUserId);
        if (error) {
          throw error;
        }
        ownedCodes = new Set(data.map(({ color_code }) => color_code));
      }

      let rewardCode: string;
      let duplicate: boolean;
      let refundCoins: number;
      if (kind === "font") {
        const crateReward = await account.buyFontCrate();
        rewardCode = crateReward.font_code;
        duplicate = crateReward.duplicate;
        refundCoins = crateReward.refund_coins;
      } else {
        const crateReward = await account.buyColorCrate();
        rewardCode = crateReward.color_code;
        duplicate = crateReward.duplicate;
        refundCoins = crateReward.refund_coins;
      }
      ownedCodes.add(rewardCode);
      const slots = Array.from({ length: ROLL_SLOT_COUNT }, () =>
        randomItem(kind, ownedCodes),
      );
      slots[WINNING_SLOT_INDEX] = { kind, code: rewardCode };
      setRollFinished(false);
      setRollSlots(slots);
      setReward({
        kind,
        code: rewardCode,
        duplicate,
        refundCoins,
      });
    } catch (caughtError) {
      setPurchaseError(
        caughtError instanceof Error
          ? caughtError.message
          : `Could not purchase the ${
              kind === "font" ? "font" : "color"
            } crate.`,
      );
    } finally {
      setPurchasePending(false);
    }
  };

  const closeRoll = () => {
    setReward(null);
    setRollStarted(false);
  };

  const skipRoll = () => {
    setRollStarted(false);
    setRollFinished(true);
  };

  const canAfford =
    account.coinBalance !== null && account.coinBalance >= 1000;
  const currentUpgradeState =
    upgradeStateUserId === userId ? upgradeState : null;
  const gradientsUnlocked = currentUpgradeState?.font_gradients ?? false;
  const gradientSlotBonus = currentUpgradeState?.gradient_slot_bonus ?? 0;
  const loadoutSlots = currentUpgradeState?.loadout_slots ?? 0;
  const bundleStatusLoaded =
    Boolean(userId) && bundleClaimStatus?.userId === userId;
  const bundleClaimed =
    bundleStatusLoaded && bundleClaimStatus?.claimed === true;
  const upgradeCards: {
    code: VisualUpgradeCode;
    title: string;
    description: string;
    price: number;
    unlocked: boolean;
    available: boolean;
    buttonLabel: string;
  }[] = [
    {
      code: "font-gradients",
      title: "Font Gradients",
      description:
        "Mix up to three owned colors into animated gradients and apply them to your game areas.",
      price: 5000,
      unlocked: gradientsUnlocked,
      available: true,
      buttonLabel: "Unlock",
    },
    {
      code: gradientSlotBonus === 0 ? "gradient-slot-1" : "gradient-slot-2",
      title: "Gradient slots",
      description:
        gradientSlotBonus === 0
          ? "Equip one additional gradient at a time."
          : "Equip a third gradient at a time.",
      price: gradientSlotBonus === 0 ? 5000 : 25000,
      unlocked: gradientSlotBonus >= 2,
      available: gradientsUnlocked && gradientSlotBonus < 2,
      buttonLabel: gradientSlotBonus === 0 ? "Add one slot" : "Add final slot",
    },
    {
      code: "loadouts",
      title: "Loadouts",
      description:
        loadoutSlots === 0
          ? "Save and switch between two complete visual setups."
          : "Add one more saved visual setup.",
      price: 10000,
      unlocked: loadoutSlots >= 7,
      available: gradientsUnlocked && loadoutSlots < 7,
      buttonLabel: loadoutSlots === 0 ? "Unlock 2 loadouts" : "Add one loadout",
    },
  ];

  const buyUpgrade = async (upgradeCode: VisualUpgradeCode) => {
    setUpgradeError(null);
    setUpgradePending(upgradeCode);
    try {
      const purchased = await account.buyVisualUpgrade(upgradeCode);
      setUpgradeState(purchased);
      setUpgradeStateUserId(userId);
    } catch (caughtError) {
      setUpgradeError(
        caughtError instanceof Error
          ? caughtError.message
          : "Could not purchase the visual upgrade.",
      );
    } finally {
      setUpgradePending(null);
    }
  };

  const claimChristmasBundle = async () => {
    if (!userId || !currentUpgradeState?.font_gradients || loadoutSlots < 1) {
      setBundleError(
        "Unlock Font Gradients and at least one loadout before claiming the bundle.",
      );
      return;
    }

    setBundleClaimPending(true);
    setBundleError(null);
    try {
      await account.claimChristmasBundle();
      setBundleClaimStatus({ userId, claimed: true });

      try {
        saveLoadout(0, loadoutSlots, CHRISTMAS_BUNDLE_LOADOUT);
      } catch (caughtError) {
        setBundleError(
          caughtError instanceof Error
            ? `Bundle claimed, but Loadout 1 could not be saved: ${caughtError.message}`
            : "Bundle claimed, but Loadout 1 could not be saved.",
        );
        setBundleConfirmOpen(false);
        return;
      }

      setBundleConfirmOpen(false);
    } catch (caughtError) {
      setBundleError(
        caughtError instanceof Error
          ? caughtError.message
          : "Could not claim the Christmas bundle.",
      );
    } finally {
      setBundleClaimPending(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-[1600px] px-3 pb-8 pt-5 sm:px-8 sm:pb-16 sm:pt-10">
      <header className="border-b border-line pb-7">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted">
          rewards
        </p>
        <h1 className="mt-2 text-3xl font-medium text-white sm:mt-3 sm:text-5xl">
          Shop
        </h1>
      </header>

      <nav
        aria-label="Shop categories"
        className="sticky top-0 z-20 mt-4 flex gap-1 overflow-x-auto rounded-md border border-line bg-surface px-1.5 py-1.5 sm:mt-6 sm:px-2 sm:py-2"
      >
        <a
          href="#shop-crates"
          onClick={() => setExpanded((value) => ({ ...value, crates: true }))}
          className="flex min-h-9 shrink-0 items-center gap-2 px-3 font-mono text-[11px] lowercase text-muted transition-colors hover:bg-surface-raised hover:text-white"
        >
          <PackageOpen aria-hidden="true" className="size-3.5" />
          crates
        </a>
        <a
          href="#shop-visual-upgrades"
          onClick={() =>
            setExpanded((value) => ({ ...value, upgrades: true }))
          }
          className="flex min-h-9 shrink-0 items-center gap-2 px-3 font-mono text-[11px] lowercase text-muted transition-colors hover:bg-surface-raised hover:text-white"
        >
          <Palette aria-hidden="true" className="size-3.5" />
          visual upgrades
        </a>
        <a
          href="#shop-event-items"
          onClick={() =>
            setExpanded((value) => ({ ...value, eventItems: true }))
          }
          className="flex min-h-9 shrink-0 items-center gap-2 px-3 font-mono text-[11px] lowercase text-muted transition-colors hover:bg-surface-raised hover:text-white"
        >
          <Gift aria-hidden="true" className="size-3.5" />
          event items
        </a>
      </nav>

      <section
        id="shop-crates"
        aria-labelledby="shop-crates-title"
        className="scroll-mt-24 pt-5 sm:pt-8"
      >
        <h2 id="shop-crates-title">
          <button
            type="button"
            aria-expanded={expanded.crates}
            aria-controls="shop-crates-content"
            onClick={() =>
              setExpanded((value) => ({ ...value, crates: !value.crates }))
            }
            className="category-toggle-button flex items-center gap-2 text-left text-2xl font-medium lowercase text-white sm:gap-3 sm:text-5xl"
          >
            <ChevronDown
              aria-hidden="true"
              className={`size-5 text-muted transition-transform duration-300 sm:size-8 ${
                expanded.crates ? "" : "-rotate-90"
              }`}
            />
            crates
          </button>
        </h2>
        <div
          id="shop-crates-content"
          aria-hidden={!expanded.crates}
          inert={!expanded.crates}
          className={`settings-category-content ${
            expanded.crates ? "" : "settings-category-content-collapsed"
          }`}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="mt-4 grid gap-2 sm:mt-6 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {(
                [
                  {
                    kind: "font",
                    number: "crate 01",
                    title: "Font crate",
                    description:
                      "Unlock a random typeface for your site. Duplicate fonts refund 250 coins.",
                  },
                  {
                    kind: "color",
                    number: "crate 02",
                    title: "Color crate",
                    description:
                      "Collect one of 16 colors for text, backgrounds, or gradients. Duplicates refund 250 coins.",
                  },
                ] as const
              ).map(({ kind, number, title, description }) => {
                const ColorIcon = kind === "font" ? PackageOpen : Palette;
                const disabled =
                  purchasePending ||
                  !account.session ||
                  !canAfford;
                return (
                  <article
                    key={kind}
                    className="flex min-h-0 flex-col border border-line bg-surface p-3 sm:min-h-64 sm:p-6"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted">
                          {number}
                        </p>
                        <h3 className="mt-2 text-lg font-medium text-white sm:mt-3 sm:text-2xl">
                          {title}
                        </h3>
                      </div>
                      <ColorIcon
                        aria-hidden="true"
                        className={`size-6 ${
                          kind === "color" ? "text-fuchsia-400" : "text-accent"
                        }`}
                      />
                    </div>
                    <p className="mt-2 text-xs leading-5 text-muted sm:mt-3 sm:text-sm sm:leading-6">
                      {description}
                    </p>
                    <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4 sm:gap-4 sm:pt-7">
                      <span className="flex items-center gap-1.5 font-mono text-xs text-amber-300 sm:gap-2 sm:text-sm">
                        <Coins aria-hidden="true" className="size-3.5 sm:size-4" />
                        1,000 coins
                      </span>
                      <button
                        type="button"
                        onClick={() => void buyCrate(kind)}
                        disabled={disabled}
                        className="min-h-8 border border-line-strong bg-surface-raised px-2.5 text-[10px] text-white transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-10 sm:px-4 sm:text-xs"
                      >
                        {purchasePending
                          ? "Opening..."
                          : !account.session
                            ? "Sign in to buy"
                            : account.coinBalance === null
                              ? "Coins unavailable"
                              : canAfford
                                ? "Open crate"
                                : "Not enough coins"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section
        id="shop-visual-upgrades"
        aria-labelledby="shop-visual-upgrades-title"
        className="scroll-mt-24 pt-6 sm:pt-10"
      >
        <h2 id="shop-visual-upgrades-title">
          <button
            type="button"
            aria-expanded={expanded.upgrades}
            aria-controls="shop-visual-upgrades-content"
            onClick={() =>
              setExpanded((value) => ({ ...value, upgrades: !value.upgrades }))
            }
            className="category-toggle-button flex items-center gap-2 text-left text-2xl font-medium lowercase text-white sm:gap-3 sm:text-5xl"
          >
            <ChevronDown
              aria-hidden="true"
              className={`size-5 text-muted transition-transform duration-300 sm:size-8 ${
                expanded.upgrades ? "" : "-rotate-90"
              }`}
            />
            visual upgrades
          </button>
        </h2>
        <div
          id="shop-visual-upgrades-content"
          aria-hidden={!expanded.upgrades}
          inert={!expanded.upgrades}
          className={`settings-category-content ${
            expanded.upgrades ? "" : "settings-category-content-collapsed"
          }`}
        >
          <div className="min-h-0 overflow-hidden">
            {inventoryError && (
              <p
                role="alert"
                className="mt-5 border border-red-900 bg-red-950/30 p-4 text-sm text-red-300"
              >
                Could not load upgrade status: {inventoryError}
              </p>
            )}
            <div className="mt-4 grid gap-2 sm:mt-6 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {upgradeCards.map((upgrade) => (
                <article
                  key={upgrade.code}
                  className="flex min-h-0 flex-col border border-line bg-surface p-3 sm:min-h-64 sm:p-6"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted">
                        permanent upgrade
                      </p>
                      <h3 className="mt-2 text-base font-medium text-white sm:mt-3 sm:text-xl">
                        {upgrade.title}
                      </h3>
                    </div>
                    <Palette
                      aria-hidden="true"
                      className="size-5 text-fuchsia-400"
                    />
                  </div>
                  <p className="mt-2 text-xs leading-5 text-muted sm:mt-3 sm:text-sm sm:leading-6">
                    {upgrade.description}
                  </p>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4 sm:gap-4 sm:pt-7">
                    <span className="flex items-center gap-1.5 font-mono text-xs text-amber-300 sm:gap-2 sm:text-sm">
                      {upgrade.unlocked ? (
                        "Unlocked"
                      ) : (
                        <>
                          <Coins aria-hidden="true" className="size-3.5 sm:size-4" />
                          {upgrade.price.toLocaleString()} coins
                        </>
                      )}
                    </span>
                    {upgrade.unlocked ? (
                      <span className="min-h-10 px-4 py-3 text-xs text-emerald-300">
                        Owned
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void buyUpgrade(upgrade.code)}
                        disabled={
                          !upgrade.available ||
                          !account.session ||
                          account.coinBalance === null ||
                          account.coinBalance < upgrade.price ||
                          upgradePending !== null ||
                          inventoryLoading ||
                          upgradeStateUserId !== userId
                        }
                        className="min-h-8 border border-line-strong bg-surface-raised px-2.5 text-[10px] text-white transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-10 sm:px-4 sm:text-xs"
                      >
                        {upgradePending === upgrade.code
                          ? "Purchasing..."
                          : upgrade.available
                          ? account.coinBalance !== null &&
                            account.coinBalance < upgrade.price
                            ? "Not enough coins"
                            : upgrade.buttonLabel
                            : !gradientsUnlocked
                              ? "Unlock Font Gradients first"
                              : "Maximum reached"}
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section
        id="shop-event-items"
        aria-labelledby="shop-event-items-title"
        className="scroll-mt-24 pt-6 sm:pt-10"
      >
        <h2 id="shop-event-items-title">
          <button
            type="button"
            aria-expanded={expanded.eventItems}
            aria-controls="shop-event-items-content"
            onClick={() =>
              setExpanded((value) => ({
                ...value,
                eventItems: !value.eventItems,
              }))
            }
            className="category-toggle-button flex items-center gap-2 text-left text-2xl font-medium lowercase text-white sm:gap-3 sm:text-5xl"
          >
            <ChevronDown
              aria-hidden="true"
              className={`size-5 text-muted transition-transform duration-300 sm:size-8 ${
                expanded.eventItems ? "" : "-rotate-90"
              }`}
            />
            event items
          </button>
        </h2>
        <div
          id="shop-event-items-content"
          aria-hidden={!expanded.eventItems}
          inert={!expanded.eventItems}
          className={`settings-category-content ${
            expanded.eventItems ? "" : "settings-category-content-collapsed"
          }`}
        >
          <div className="min-h-0 overflow-hidden">
            <article className="gradient-ui-panel mt-4 w-full border border-line bg-surface p-3 sm:mt-6 sm:p-7 lg:max-w-[50%]">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-emerald-300">
                    holiday bundle · free
                  </p>
                  <h3 className="mt-2 text-lg font-medium text-white sm:text-2xl">
                    Christmas bundle
                  </h3>
                  <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
                    Includes the fonts and colors used in DemonittoXIII’s
                    Christmas loadout, plus a copy saved into your first
                    loadout slot.
                  </p>
                </div>
                <Gift aria-hidden="true" className="size-7 text-emerald-300" />
              </div>

              <div className="mt-6 grid gap-5 md:grid-cols-2">
                <section aria-label="Bundle fonts">
                  <h4 className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                    Fonts
                  </h4>
                  <div className="mt-3 space-y-2">
                    {CHRISTMAS_FONTS.map((code) => {
                      const font = FONT_FAMILY_OPTIONS.find(
                        (item) => item.value === code,
                      );
                      return font ? (
                        <p
                          key={code}
                          className="text-sm text-white"
                          style={{ fontFamily: font.stack }}
                        >
                          {font.label} · Everything
                        </p>
                      ) : null;
                    })}
                  </div>
                </section>

                <section aria-label="Bundle solid colors">
                  <h4 className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                    Solid colors
                  </h4>
                  <div className="mt-3 space-y-2">
                    {CHRISTMAS_SOLID_COLORS.map(({ scope, code }) => {
                      const color = getFontColor(code);
                      return color ? (
                        <div
                          key={scope}
                          className="flex items-center gap-2 text-sm text-white"
                        >
                          <span
                            aria-hidden="true"
                            className="size-4 rounded-sm border border-white/20"
                            style={{ backgroundColor: color.hex }}
                          />
                          {color.label} · {scope}
                        </div>
                      ) : null;
                    })}
                  </div>
                </section>

                <section
                  aria-label="Bundle gradients"
                  className="md:col-span-2"
                >
                  <h4 className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                    Gradients
                  </h4>
                  <div className="mt-3 space-y-3">
                    {CHRISTMAS_BUNDLE_LOADOUT.gradients.map((gradient) => (
                      <div key={gradient.id}>
                        <p className="text-xs text-white">
                          {gradientScopeLabels[gradient.scope]}
                        </p>
                        <div className="mt-1 flex gap-1">
                          {gradient.colors.map((code, index) => {
                            const color = getFontColor(code);
                            return color ? (
                              <span
                                key={`${gradient.id}-${index}`}
                                role="img"
                                aria-label={color.label}
                                title={`${color.label} ${color.hex}`}
                                className="size-5 rounded-sm border border-white/20"
                                style={{ backgroundColor: color.hex }}
                              />
                            ) : null;
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>

              <p
                role="note"
                className="mt-6 border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200"
              >
                Warning: claiming this bundle completely replaces your current
                Loadout 1. Your other loadout slots are unchanged.
              </p>

              {bundleError && (
                <p role="alert" className="mt-4 text-sm text-red-300">
                  {bundleError}
                </p>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={
                    !account.session ||
                    !bundleStatusLoaded ||
                    upgradeStateUserId !== userId ||
                    !gradientsUnlocked ||
                    loadoutSlots < 1 ||
                    bundleClaimed ||
                    bundleClaimPending
                  }
                  onClick={() => setBundleConfirmOpen(true)}
                  className="min-h-10 border border-emerald-400/60 bg-emerald-950/60 px-4 text-xs text-emerald-100 transition-colors hover:border-emerald-300 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {bundleClaimPending
                    ? "Claiming..."
                    : bundleClaimed
                      ? "Already claimed"
                      : !account.session
                        ? "Sign in to claim"
                        : !bundleStatusLoaded ||
                            upgradeStateUserId !== userId
                          ? "Checking eligibility..."
                          : !gradientsUnlocked
                            ? "Unlock Font Gradients first"
                            : loadoutSlots < 1
                              ? "Unlock a loadout first"
                              : "Claim free bundle"}
                </button>
                <span className="font-mono text-xs text-muted">
                  Requires Font Gradients and at least one loadout.
                </span>
              </div>
            </article>
          </div>
        </div>
      </section>

      {purchaseError && (
        <p role="alert" className="mt-5 border border-red-900 bg-red-950/30 p-4 text-sm text-red-300">
          {purchaseError}
        </p>
      )}
      {upgradeError && (
        <p
          role="alert"
          className="mt-5 border border-red-900 bg-red-950/30 p-4 text-sm text-red-300"
        >
          {upgradeError}
        </p>
      )}

      {bundleConfirmOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="christmas-bundle-confirm-title"
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 px-4"
        >
          <div className="w-full max-w-lg border border-line bg-surface p-6 shadow-2xl">
            <h2
              id="christmas-bundle-confirm-title"
              className="text-xl font-medium text-white"
            >
              Replace Loadout 1?
            </h2>
            <p className="mt-3 text-sm leading-6 text-muted">
              Claiming the Christmas bundle completely replaces your current
              first loadout with the Christmas setup. Your other loadouts will
              stay unchanged.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={bundleClaimPending}
                onClick={() => setBundleConfirmOpen(false)}
                className="min-h-10 border border-line-strong px-4 text-xs text-muted hover:text-white disabled:opacity-45"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bundleClaimPending}
                onClick={() => void claimChristmasBundle()}
                className="min-h-10 border border-emerald-400/60 bg-emerald-950/60 px-4 text-xs text-emerald-100 hover:border-emerald-300 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {bundleClaimPending ? "Claiming..." : "Confirm and replace"}
              </button>
            </div>
          </div>
        </div>
      )}

      {reward && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="crate-roll-title"
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 px-4"
        >
          <div className="w-full max-w-full text-center">
            <div className="mx-auto flex w-fit items-center gap-3">
              <div className="text-left">
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted">
                  {reward.kind === "font" ? "font crate" : "color crate"}
                </p>
                <h2
                  id="crate-roll-title"
                  className="mt-2 text-2xl font-medium text-white"
                >
                  {rollStarted || rollFinished
                    ? `Your ${reward.kind === "font" ? "font" : "color"} is...`
                    : "Rolling"}
                </h2>
              </div>
              {rollFinished && (
                <button
                  type="button"
                  onClick={closeRoll}
                  aria-label="Close crate"
                  className="grid size-10 place-items-center text-muted hover:text-white"
                >
                  <X aria-hidden="true" className="size-5" />
                </button>
              )}
            </div>

            <div className="relative mx-auto mt-10 w-[80vw] max-w-full">
              <span
                aria-hidden="true"
                className="absolute -top-5 left-1/2 z-10 -translate-x-1/2 border-x-[12px] border-t-[18px] border-x-transparent border-t-accent"
              />
              <div
                ref={viewportRef}
                className="overflow-hidden border-y-2 border-accent bg-surface-raised"
              >
                <div
                  className={`flex w-max gap-2 py-3 ${
                    rollStarted && !rollFinished ? "crate-roll-track" : ""
                  }`}
                  onAnimationEnd={() => setRollFinished(true)}
                  style={
                    {
                      "--roll-distance": `${rollDistance}px`,
                      transform: rollFinished
                        ? `translateX(-${rollDistance}px)`
                        : undefined,
                    } as React.CSSProperties
                  }
                >
                  {rollSlots.map((item, index) => {
                    const font = item.kind === "font"
                      ? FONT_FAMILY_OPTIONS.find(
                          ({ value }) => value === item.code,
                        )
                      : null;
                    const color =
                      item.kind === "color" ? getFontColor(item.code) : null;
                    return (
                      <div
                        key={`${item.kind}-${item.code}-${index}`}
                        ref={index === WINNING_SLOT_INDEX ? winningSlotRef : null}
                        className="flex h-24 w-[clamp(150px,18vw,220px)] shrink-0 items-center justify-center border border-line-strong bg-background px-3 text-lg text-white sm:h-28 sm:text-xl"
                        style={
                          font
                            ? { fontFamily: font.stack }
                            : color
                              ? { backgroundColor: color.hex }
                              : undefined
                        }
                      >
                        {item.kind === "font" ? getItemLabel(item) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
            {!rollFinished && rollStarted && (
              <button
                type="button"
                onClick={skipRoll}
                className="mt-4 min-h-10 border border-line-strong px-5 text-xs text-white transition-colors hover:border-accent hover:text-accent"
              >
                Skip animation
              </button>
            )}
            <p aria-live="polite" className="mt-8 min-h-7 text-sm text-muted">
              {rollFinished
                ? reward.duplicate
                  ? `Duplicate: ${getItemLabel(reward)} — ${reward.refundCoins} coins refunded.`
                  : `Unlocked: ${getItemLabel(reward)}`
                : rollStarted
                  ? "The slots are slowing down..."
                  : "Your reward is on the way."}
            </p>
            {rollFinished && (
              <button
                type="button"
                onClick={closeRoll}
                className="mt-3 min-h-10 border border-line-strong px-5 text-xs text-white transition-colors hover:border-accent hover:text-accent"
              >
                Continue
              </button>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
