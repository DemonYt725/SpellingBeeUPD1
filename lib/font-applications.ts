import {
  DEFAULT_TYPING_PREFERENCES,
  FONT_FAMILY_OPTIONS,
  type FontFamily,
} from "@/lib/typing-preferences";

export type FontApplicationScope = "typing" | "spelling" | "social";

export interface FontApplications {
  all: FontFamily | null;
  typing: FontFamily | null;
  spelling: FontFamily | null;
  social: FontFamily | null;
}

export const DEFAULT_FONT_APPLICATIONS: FontApplications = {
  all: null,
  typing: null,
  spelling: null,
  social: null,
};

export const FONT_APPLICATIONS_KEY = "font-applications";

const validFamilies = new Set<string>(
  FONT_FAMILY_OPTIONS.map(({ value }) => value),
);

export function parseFontApplications(value: string): FontApplications {
  const parsed: unknown = JSON.parse(value);
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("Invalid font applications");
  }

  const candidate = parsed as Record<string, unknown>;
  const readFamily = (key: keyof FontApplications): FontFamily | null => {
    const family = candidate[key];
    if (family === null || family === undefined) {
      return null;
    }
    if (typeof family !== "string" || !validFamilies.has(family)) {
      throw new Error("Invalid font applications");
    }
    return family as FontFamily;
  };

  return {
    all: readFamily("all"),
    typing: readFamily("typing"),
    spelling: readFamily("spelling"),
    social: readFamily("social"),
  };
}

export function getAppliedFont(
  applications: FontApplications,
  scope: FontApplicationScope,
  fallback: FontFamily = DEFAULT_TYPING_PREFERENCES.fontFamily,
): FontFamily {
  return applications.all ?? applications[scope] ?? fallback;
}
