import Link from "next/link";

export default function ProfileNotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-4xl flex-col items-center justify-center px-5 text-center sm:px-8">
      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
        404 · Player not found
      </p>
      <h1 className="mt-4 text-3xl font-semibold text-white">
        This profile doesn&apos;t exist.
      </h1>
      <p className="mt-3 max-w-md text-sm leading-6 text-muted">
        Check the username and try again, or return to the game.
      </p>
      <Link
        href="/"
        className="mt-7 border border-line px-5 py-3 text-xs text-white transition-colors hover:border-accent hover:text-accent"
      >
        Go to Home
      </Link>
    </main>
  );
}
