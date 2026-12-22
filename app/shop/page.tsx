import { Coins } from "lucide-react";

export default function ShopPage() {
  return (
    <main className="mx-auto w-full max-w-[1600px] px-5 pb-16 pt-10 sm:px-8 sm:pt-14">
      <header className="border-b border-line pb-7">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted">
          rewards
        </p>
        <h1 className="mt-3 text-4xl font-medium text-white sm:text-5xl">
          Shop
        </h1>
      </header>

      <section className="mt-8 flex min-h-56 flex-col items-center justify-center border border-line bg-surface px-6 py-10 text-center">
        <Coins aria-hidden="true" className="size-8 text-amber-300" />
        <h2 className="mt-4 text-lg font-medium text-white">
          Items are coming soon
        </h2>
        <p className="mt-2 max-w-md text-sm leading-6 text-muted">
          Earn coins by completing typing tests. Your balance appears below
          your username while you are on the shop page.
        </p>
      </section>
    </main>
  );
}
