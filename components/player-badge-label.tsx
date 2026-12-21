import type { BadgeCode } from "@/lib/supabase/types";

export function PlayerBadgeLabel({
  badgeCode,
}: {
  badgeCode: BadgeCode | null | undefined;
}) {
  if (badgeCode !== "og") {
    return null;
  }

  return (
    <span
      role="img"
      aria-label="Original player badge"
      title="Original player"
      className="inline-flex items-center border border-amber-400/50 bg-amber-400/10 px-1.5 py-0.5 align-middle font-mono text-[9px] font-semibold uppercase tracking-[0.12em] text-amber-300"
    >
      OG
    </span>
  );
}
