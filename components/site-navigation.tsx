"use client";

import {
  AccountButton,
  BanBlocker,
  ShopCoinBalance,
} from "@/components/account-ui";
import { useAccount } from "@/hooks/use-account";
import { useColorApplications } from "@/hooks/use-color-applications";
import { useFontApplications } from "@/hooks/use-font-applications";
import { useGradientSettings } from "@/hooks/use-gradient-settings";
import { FONT_FAMILY_OPTIONS } from "@/lib/typing-preferences";
import {
  darkenHexColor,
  getFontColor,
  getGradientCss,
} from "@/lib/visual-upgrades";
import { useYouTubeMusicPlayer } from "@/components/youtube-music-player";
import Link from "next/link";
import { Suspense, useEffect } from "react";

export function SiteNavigation() {
  const account = useAccount();
  const musicPlayer = useYouTubeMusicPlayer();
  const { applications: colorApplications } = useColorApplications();
  const { applications } = useFontApplications();
  const { settings: gradientSettings } = useGradientSettings();
  const retrySetup = account.retrySetup;

  useEffect(() => {
    const root = document.documentElement;
    if (!applications.all) {
      root.style.removeProperty("--font-geist-sans");
      root.style.removeProperty("--font-geist-mono");
      return;
    }

    const stack =
      FONT_FAMILY_OPTIONS.find(({ value }) => value === applications.all)
        ?.stack ?? FONT_FAMILY_OPTIONS[0].stack;
    root.style.setProperty("--font-geist-sans", stack);
    root.style.setProperty("--font-geist-mono", stack);
  }, [applications.all]);

  useEffect(() => {
    const root = document.documentElement;
    const globalColor = colorApplications.all
      ? getFontColor(colorApplications.all)
      : undefined;

    if (!globalColor) {
      root.removeAttribute("data-global-font-color");
      root.style.removeProperty("--global-font-color");
      return;
    }

    root.setAttribute("data-global-font-color", "enabled");
    root.style.setProperty("--global-font-color", globalColor.hex);
  }, [colorApplications.all]);

  useEffect(() => {
    const root = document.documentElement;
    const generalColor = colorApplications.general ?? colorApplications.all;
    const resolvedGeneralColor = generalColor
      ? getFontColor(generalColor)
      : undefined;

    if (!resolvedGeneralColor) {
      root.removeAttribute("data-general-font-color");
      root.style.removeProperty("--general-font-color");
      return;
    }

    root.setAttribute("data-general-font-color", "enabled");
    root.style.setProperty("--general-font-color", resolvedGeneralColor.hex);
  }, [colorApplications.all, colorApplications.general]);

  useEffect(() => {
    const root = document.documentElement;
    const backgroundCode = colorApplications.background ?? colorApplications.all;
    const backgroundColor = backgroundCode
      ? getFontColor(backgroundCode)
      : undefined;

    if (!backgroundColor) {
      root.removeAttribute("data-custom-background-color");
      root.style.removeProperty("--background");
      root.style.removeProperty("--surface");
      root.style.removeProperty("--surface-raised");
      return;
    }

    root.setAttribute("data-custom-background-color", "enabled");
    root.style.setProperty("--background", darkenHexColor(backgroundColor.hex, 40));
    const darkSurface = darkenHexColor(backgroundColor.hex, 70);
    root.style.setProperty("--surface", darkSurface);
    root.style.setProperty("--surface-raised", darkSurface);
  }, [colorApplications.all, colorApplications.background]);

  useEffect(() => {
    const root = document.documentElement;
    const generalGradient = gradientSettings.enabled
      ? gradientSettings.gradients.find(
          (gradient) =>
            gradient.scope === "general" && gradient.colors.length > 0,
        )
      : null;

    if (!generalGradient) {
      root.removeAttribute("data-general-font-gradient");
      root.style.removeProperty("--general-font-gradient");
      return;
    }

    root.setAttribute("data-general-font-gradient", "enabled");
    root.style.setProperty(
      "--general-font-gradient",
      getGradientCss(generalGradient.colors),
    );
  }, [gradientSettings]);

  useEffect(() => {
    const root = document.documentElement;
    const backgroundGradient = gradientSettings.enabled
      ? gradientSettings.gradients.find(
          (gradient) =>
            gradient.scope === "background" && gradient.colors.length > 0,
        )
      : null;

    if (!backgroundGradient) {
      root.removeAttribute("data-background-font-gradient");
      root.style.removeProperty("--background-font-gradient");
      root.style.removeProperty("--background-surface-gradient");
      return;
    }

    root.setAttribute("data-background-font-gradient", "enabled");
    root.style.setProperty(
      "--background-font-gradient",
      getGradientCss(backgroundGradient.colors, 40),
    );
    root.style.removeProperty("--background-surface-gradient");
  }, [gradientSettings]);

  useEffect(() => {
    const root = document.documentElement;
    const palette = gradientSettings.gradients.find(
      (gradient) =>
        gradient.scope === "general" && gradient.colors.length > 0,
    )?.colors ??
      gradientSettings.gradients.find(
        (gradient) =>
          gradient.scope !== "background" && gradient.colors.length > 0,
      )?.colors ??
      [];

    for (let index = 0; index < 3; index += 1) {
      const colorCode =
        palette[index] ?? palette[palette.length - 1] ?? undefined;
      const color = colorCode ? getFontColor(colorCode) : undefined;
      const prefix = `--gradient-ui-${index + 1}`;

      if (!color) {
        if (index === 0) {
          root.style.removeProperty("--button-background");
          root.style.removeProperty("--button-hover");
          root.style.removeProperty("--button-border");
        }
        root.style.removeProperty(`${prefix}-color`);
        root.style.removeProperty(`${prefix}-border`);
        root.style.removeProperty(`${prefix}-background`);
        root.style.removeProperty(`${prefix}-hover`);
        continue;
      }

      if (index === 0) {
        root.style.setProperty(
          "--button-background",
          darkenHexColor(color.hex, 70),
        );
        root.style.setProperty(
          "--button-hover",
          darkenHexColor(color.hex, 60),
        );
        root.style.setProperty(
          "--button-border",
          darkenHexColor(color.hex, 45),
        );
      }

      root.style.setProperty(`${prefix}-color`, color.hex);
      root.style.setProperty(
        `${prefix}-border`,
        darkenHexColor(color.hex, 45),
      );
      root.style.setProperty(
        `${prefix}-background`,
        darkenHexColor(color.hex, 86),
      );
      root.style.setProperty(
        `${prefix}-hover`,
        darkenHexColor(color.hex, 75),
      );
    }
  }, [gradientSettings.gradients]);

  useEffect(() => {
    const refreshAccount = () => {
      void retrySetup();
    };

    window.addEventListener("account-profile-updated", refreshAccount);
    window.addEventListener("account-status-updated", refreshAccount);
    return () => {
      window.removeEventListener("account-profile-updated", refreshAccount);
      window.removeEventListener("account-status-updated", refreshAccount);
    };
  }, [retrySetup]);

  return (
    <>
      <header className="relative z-40 border-b border-line bg-surface/90 backdrop-blur-md">
        <nav
          aria-label="Main navigation"
          className="mx-auto flex min-h-16 w-full max-w-[1900px] flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3 sm:gap-4 sm:px-8 sm:py-2 lg:px-10"
        >
          <div className="flex min-w-0 shrink-0 flex-col items-start gap-1">
            <Link
              href="/"
              className="text-[11px] font-semibold tracking-wide text-white transition-colors hover:text-accent sm:text-sm"
            >
              Demon&apos;s Spelling Bee
            </Link>
            <Link
              href="/log"
              className="inline-flex h-6 items-center border border-accent/40 bg-accent/10 px-2 font-mono text-[9px] uppercase tracking-[0.12em] text-accent transition-colors hover:border-accent hover:bg-accent/20"
            >
              Update log
            </Link>
          </div>
          <div className="order-3 flex w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[11px] sm:order-none sm:w-auto sm:gap-5 sm:text-xs">
            <Link
              href="/"
              className="inline-flex min-h-8 items-center px-1 text-muted transition-colors hover:text-white sm:min-h-0 sm:px-0"
            >
              Home
            </Link>
            <Link
              href="/dictionary"
              className="inline-flex min-h-8 items-center px-1 text-muted transition-colors hover:text-white sm:min-h-0 sm:px-0"
            >
              Dictionary
            </Link>
            <Link
              href="/leaderboard"
              className="inline-flex min-h-8 items-center px-1 text-muted transition-colors hover:text-white sm:min-h-0 sm:px-0"
            >
              Leaderboard
            </Link>
            <Link
              href="/inventory"
              className="inline-flex min-h-8 items-center px-1 text-muted transition-colors hover:text-white sm:min-h-0 sm:px-0"
            >
              Inventory
            </Link>
            <Link
              href="/shop"
              className="inline-flex min-h-8 items-center px-1 text-muted transition-colors hover:text-white sm:min-h-0 sm:px-0"
            >
              Shop
            </Link>
            <Link
              href="/settings"
              className="inline-flex min-h-8 items-center px-1 text-muted transition-colors hover:text-white sm:min-h-0 sm:px-0"
            >
              Settings
            </Link>
            {musicPlayer.playerHidden && (
              <button
                type="button"
                onClick={musicPlayer.showPlayer}
                className="inline-flex h-8 items-center border border-line px-2 text-[10px] text-muted sm:hidden"
              >
                Music
              </button>
            )}
          </div>
          <div className="relative order-2 ml-auto min-w-0 sm:order-none sm:ml-0">
            <AccountButton account={account} />
          </div>
        </nav>
      </header>
      <Suspense fallback={null}>
        <ShopCoinBalance account={account} />
      </Suspense>
      <BanBlocker account={account} />
    </>
  );
}
