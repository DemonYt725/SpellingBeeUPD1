import type { FontApplicationScope } from "@/lib/font-applications";
import { getFontColor, type FontColorCode } from "@/lib/visual-upgrades";

export interface ColorApplications {
  all: FontColorCode | null;
  general: FontColorCode | null;
  typing: FontColorCode | null;
  spelling: FontColorCode | null;
  social: FontColorCode | null;
  background: FontColorCode | null;
}

export const DEFAULT_COLOR_APPLICATIONS: ColorApplications = {
  all: null,
  general: null,
  typing: null,
  spelling: null,
  social: null,
  background: null,
};

export const COLOR_APPLICATIONS_KEY = "font-color-applications";

export function parseColorApplications(value: string): ColorApplications {
  const parsed: unknown = JSON.parse(value);
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("Invalid font color applications");
  }

  const candidate = parsed as Record<string, unknown>;
  const readColor = (
    key: keyof ColorApplications,
  ): FontColorCode | null => {
    const code = candidate[key];
    if (code === null || code === undefined) {
      return null;
    }
    if (typeof code !== "string" || !getFontColor(code)) {
      throw new Error("Invalid font color applications");
    }
    return code as FontColorCode;
  };

  return {
    all: readColor("all"),
    general: readColor("general"),
    typing: readColor("typing"),
    spelling: readColor("spelling"),
    social: readColor("social"),
    background: readColor("background"),
  };
}

export function getAppliedColor(
  applications: ColorApplications,
  scope: FontApplicationScope,
): FontColorCode | null {
  return applications[scope] ?? applications.all;
}
