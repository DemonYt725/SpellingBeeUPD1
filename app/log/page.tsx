import { UpdateLog } from "@/components/update-log";

export default function UpdateLogPage() {
  return (
    <main className="mx-auto w-full max-w-4xl px-5 py-12 sm:px-8 sm:py-16">
      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
        What&apos;s new
      </p>
      <h1 className="mt-3 text-4xl font-semibold text-white">Update log</h1>
      <UpdateLog />
    </main>
  );
}
