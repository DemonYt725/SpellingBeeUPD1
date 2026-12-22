"use client";

import {
  AccountButton,
  BanBlocker,
  ShopCoinBalance,
} from "@/components/account-ui";
import { useAccount } from "@/hooks/use-account";
import Link from "next/link";
import { Suspense, useEffect } from "react";

export function SiteNavigation() {
  const account = useAccount();
  const retrySetup = account.retrySetup;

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
      <header className="relative z-40 border-b border-line bg-background/90 backdrop-blur-md">
        <nav
          aria-label="Main navigation"
          className="mx-auto flex min-h-16 w-full max-w-[1900px] flex-wrap items-center justify-between gap-4 px-5 py-2 sm:px-8 lg:px-10"
        >
          <Link
            href="/"
            className="shrink-0 text-xs font-semibold tracking-wide text-white transition-colors hover:text-accent sm:text-sm"
          >
            Demon&apos;s Spelling Bee
          </Link>
          <div className="flex items-center gap-2 text-xs sm:gap-5">
            <Link
              href="/"
              className="hidden text-muted transition-colors hover:text-white sm:inline"
            >
              Home
            </Link>
            <Link
              href="/dictionary"
              className="hidden text-muted transition-colors hover:text-white sm:inline"
            >
              Dictionary
            </Link>
            <Link
              href="/leaderboard"
              className="text-muted transition-colors hover:text-white"
            >
              Leaderboard
            </Link>
            <Link
              href="/shop"
              className="text-muted transition-colors hover:text-white"
            >
              Shop
            </Link>
            <Link
              href="/settings"
              className="text-muted transition-colors hover:text-white"
            >
              Settings
            </Link>
          </div>
          <div className="relative min-w-0">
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
