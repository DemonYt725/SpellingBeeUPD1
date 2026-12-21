import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { Suspense } from "react";
import { ProfileEditor } from "@/components/profile-editor";
import type {
  Database,
  PlayerBadge,
  Profile,
  UserStats,
} from "@/lib/supabase/types";

function createPublicClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!supabaseUrl || !publishableKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    );
  }

  return createClient<Database, "public">(supabaseUrl, publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

function formatElapsed(milliseconds: number): string {
  const seconds = Math.round(Math.max(0, milliseconds) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;

  return `${hours}:${minutes.toString().padStart(2, "0")}:${remainingSeconds
    .toString()
    .padStart(2, "0")}`;
}

function formatMetric(value: number): string {
  return Number.isFinite(value) ? value.toFixed(1) : "0.0";
}

function isMissingProfileFeatureSchema(error: { code: string }): boolean {
  return ["42703", "42P01", "PGRST204"].includes(error.code);
}

function StatGroup({
  title,
  items,
}: {
  title: string;
  items: Array<[string, string]>;
}) {
  return (
    <section>
      <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
        {title}
      </h2>
      <div className="mt-3 grid grid-cols-2 gap-px bg-line">
        {items.map(([label, value]) => (
          <div key={label} className="bg-surface p-4">
            <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted">
              {label}
            </p>
            <p className="mt-2 text-lg text-white">{value}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

async function ProfileContent({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const supabase = createPublicClient();
  const { data: profileData, error: profileError } = await supabase
    .from("profiles")
    .select("id, username, created_at, updated_at, is_owner")
    .eq("username", username)
    .maybeSingle();

  if (profileError) {
    throw profileError;
  }

  if (!profileData) {
    notFound();
  }

  const profile: Profile = profileData;
  const [statsResult, worldRecordsResult] = await Promise.all([
    supabase
      .from("user_stats")
      .select("*")
      .eq("user_id", profile.id)
      .maybeSingle(),
    supabase.schema("public").rpc("get_spelling_wr_count", {
      p_user_id: profile.id,
    }),
  ]);

  if (statsResult.error) {
    throw statsResult.error;
  }
  if (worldRecordsResult.error) {
    throw worldRecordsResult.error;
  }

  const { data: usernameChangeData, error: usernameChangeError } =
    await supabase
      .from("profiles")
      .select("username_changed_at")
      .eq("id", profile.id)
      .maybeSingle();

  let featuresAvailable = true;
  let usernameChangedAt: string | null = null;
  let badges: PlayerBadge[] = [];

  if (usernameChangeError) {
    if (isMissingProfileFeatureSchema(usernameChangeError)) {
      featuresAvailable = false;
    } else {
      throw usernameChangeError;
    }
  } else {
    usernameChangedAt = usernameChangeData?.username_changed_at ?? null;
  }

  if (featuresAvailable) {
    const { data: badgeData, error: badgeError } = await supabase
      .from("player_badges")
      .select("user_id, badge_code, awarded_at, is_equipped")
      .eq("user_id", profile.id)
      .order("awarded_at", { ascending: true });

    if (badgeError) {
      if (isMissingProfileFeatureSchema(badgeError)) {
        featuresAvailable = false;
      } else {
        throw badgeError;
      }
    } else {
      badges = badgeData;
    }
  }

  const stats: UserStats | null = statsResult.data;

  return (
    <main className="mx-auto w-full max-w-4xl px-5 py-12 sm:px-8 sm:py-16">
      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
        Player profile
      </p>
      <ProfileEditor
        profileId={profile.id}
        username={profile.username}
        usernameChangedAt={usernameChangedAt}
        badges={badges}
        featuresAvailable={featuresAvailable}
      />
      <p className="mt-3 text-sm text-muted">
        Player since{" "}
        {new Date(profile.created_at).toLocaleDateString(undefined, {
          year: "numeric",
          month: "long",
          day: "numeric",
        })}
      </p>

      {stats ? (
        <div className="mt-10 grid gap-8 md:grid-cols-2">
          <StatGroup
            title="Typing Test"
            items={[
              ["tests completed", stats.typing_tests_completed.toLocaleString()],
              [
                "words typed",
                stats.typing_words_typed?.toLocaleString() ?? "0",
              ],
              ["personal best", `${formatMetric(stats.typing_max_wpm)} WPM`],
              ["average speed", `${formatMetric(stats.typing_average_wpm)} WPM`],
              ["time typing", formatElapsed(stats.typing_time_ms)],
            ]}
          />
          <StatGroup
            title="Spelling Bee"
            items={[
              ["words spelled", stats.spelling_words_typed.toLocaleString()],
              ["personal best", `${formatMetric(stats.spelling_max_wpm)} WPM`],
              ["average speed", `${formatMetric(stats.spelling_average_wpm)} WPM`],
              ["time typing", formatElapsed(stats.spelling_time_ms)],
              [
                "WRs claimed",
                (worldRecordsResult.data ?? 0).toLocaleString(),
              ],
            ]}
          />
        </div>
      ) : (
        <p className="mt-8 border border-line bg-surface p-5 text-sm text-muted">
          This player has no recorded statistics yet.
        </p>
      )}
    </main>
  );
}

export default function ProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-4xl px-5 py-12 sm:px-8 sm:py-16">
          <p role="status" className="text-sm text-muted">
            Loading profile...
          </p>
        </main>
      }
    >
      <ProfileContent params={params} />
    </Suspense>
  );
}
