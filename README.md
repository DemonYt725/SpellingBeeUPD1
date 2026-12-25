This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Supabase setup

Apply the pending SQL files in `supabase/migrations` before deploying profile edits, badge equipment, verified typing-word counts, owner-managed administrator roles and per-player automatic-ban WPM thresholds, daily admin coin grant limits, and ban-time spelling world-record restoration. Only owners can add or remove administrators; administrators cannot ban or unban other administrators. Coin grants are limited to 10,000 per administrator per UTC day, including owners. Banned players are excluded from leaderboards and spelling world records; the best remaining unbanned result becomes the holder. On unban, historical results are reconsidered and a player regains a record only if their result is still the best. Setting a player's automatic-ban threshold to the default 400 WPM removes their override. Owner accounts are exempt from automatic bans. Add your site’s `/auth/reset-password` URL to the Supabase Auth redirect allowlist so password reset emails can return to the app.

The profile migration orders existing Supabase Auth accounts by `auth.users.created_at`, using UUID as a deterministic tie-breaker; equal historical timestamps cannot reveal their true signup order. New Auth registrations are serialized and assigned a persistent registration ordinal without changing Auth or profile timestamps. The registration-order ledger keeps an anonymized ordinal tombstone after account deletion, so later accounts cannot move into an earlier OG slot. A separate lifetime counter is initialized after existing badges are reconciled and is never reduced. Reruns preserve the order and quota; they can reconcile or restore only recorded first-100 recipients and cannot award outside those slots. The migration also enforces case-insensitive username uniqueness after checking for existing conflicts.

Historical typing results are retained and are not assigned invented word counts. Their `correct_words_typed` value remains null; new results record the number of words whose final input exactly matches the target. The aggregate stat is not reset by this migration. If the earlier word-count migration was already applied with its former `words_typed = amount` historical backfill, the existing aggregate may include guesses that cannot be distinguished from real counts; this migration preserves it rather than silently rewriting the statistic.

The reserved `Owner` username is case-insensitive. If an existing profile uses a case variant such as `owner` or `OWNER`, rename it before applying the profile migration; the migration aborts rather than silently changing that account.

Dictionary entries that contain slash-separated spellings are shown as one entry, while practice accepts each spelling variant. Players can start practice from one word or select a list of words; practice selections stay in the current browser tab and cycle until the player switches back to the typing test.

The YouTube music player is mounted globally and stays active during in-app navigation. Use its bottom-right controls to play, skip, seek, shuffle, repeat the current track, and adjust volume. Hide the panel with its down-arrow button and bring it back with the compact Music button; playback continues while hidden. The current track and playback position are saved locally and restored after refresh; automatic playback may require a click if the browser blocks autoplay.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
