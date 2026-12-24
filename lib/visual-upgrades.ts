import type { ColorApplications } from "@/lib/color-applications";
import {
  FONT_FAMILY_OPTIONS,
  type FontFamily,
} from "@/lib/typing-preferences";
import type { FontApplications } from "@/lib/font-applications";

export const FONT_COLORS = [
  { code: "emerald", label: "Emerald", hex: "#17e875" },
  { code: "sky", label: "Sky blue", hex: "#159beb" },
  { code: "violet", label: "Violet", hex: "#c52bee" },
  { code: "rose", label: "Rose", hex: "#e6004c" },
  { code: "red", label: "Red", hex: "#ff3b30" },
  { code: "gold", label: "Gold", hex: "#d6b21c" },
  { code: "orange", label: "Orange", hex: "#ff6b00" },
  { code: "aqua", label: "Aqua", hex: "#00d6e8" },
  { code: "blue", label: "Blue", hex: "#3664ff" },
  { code: "indigo", label: "Indigo", hex: "#6044e8" },
  { code: "fuchsia", label: "Fuchsia", hex: "#f12bd2" },
  { code: "pink", label: "Pink", hex: "#ff6fb1" },
  { code: "lime", label: "Lime", hex: "#96d80b" },
  { code: "teal", label: "Teal", hex: "#00b8a0" },
  { code: "lavender", label: "Lavender", hex: "#a78bfa" },
  { code: "white", label: "White", hex: "#f4f4f5" },
  { code: "navy", label: "Navy", hex: "#001f54" },
  { code: "coral", label: "Coral", hex: "#ff7f50" },
  { code: "mint", label: "Mint", hex: "#3eb489" },
  { code: "burgundy", label: "Burgundy", hex: "#800020" },
  { code: "turquoise", label: "Turquoise", hex: "#40e0d0" },
  { code: "silver", label: "Silver", hex: "#c0c0c0" },
  { code: "chocolate", label: "Chocolate", hex: "#7b3f00" },
  { code: "chartreuse", label: "Chartreuse", hex: "#7fff00" },
] as const;

export type FontColorCode = (typeof FONT_COLORS)[number]["code"];
export type GradientScope =
  | "typing"
  | "spelling"
  | "social"
  | "background"
  | "general";
type GradientTextScope = Exclude<GradientScope, "background" | "general">;
export type VisualUpgradeCode =
  | "font-gradients"
  | "gradient-slot-1"
  | "gradient-slot-2"
  | "loadouts";

export interface FontGradient {
  id: string;
  colors: FontColorCode[];
  scope: GradientScope;
}

export interface GradientLoadout {
  name: string;
  gradients: FontGradient[];
  colors?: ColorApplications;
  fonts?: FontApplications;
}

export interface GradientSettings {
  enabled: boolean;
  gradients: FontGradient[];
  loadouts: (GradientLoadout | null)[];
}

export const DEFAULT_GRADIENT_SETTINGS: GradientSettings = {
  enabled: false,
  gradients: [],
  loadouts: [],
};

export const GRADIENT_SETTINGS_KEY = "font-gradient-settings";

const validColorCodes = new Set<string>(FONT_COLORS.map(({ code }) => code));
const validFontFamilies = new Set<string>(
  FONT_FAMILY_OPTIONS.map(({ value }) => value),
);
const validScopes = new Set<GradientScope>([
  "typing",
  "spelling",
  "social",
  "background",
  "general",
]);

function parseGradient(value: unknown): FontGradient {
  const parsedScope =
    typeof value === "object" &&
    value !== null &&
    "scope" in value &&
    typeof value.scope === "string"
      ? value.scope
      : null;
  const scope = parsedScope === "all" ? "general" : parsedScope;
  if (
    typeof value !== "object" ||
    value === null ||
    !("id" in value) ||
    typeof value.id !== "string" ||
    scope === null ||
    !validScopes.has(scope as GradientScope) ||
    !("colors" in value) ||
    !Array.isArray(value.colors) ||
    value.colors.length > 3 ||
    !value.colors.every(
      (color) => typeof color === "string" && validColorCodes.has(color),
    )
  ) {
    throw new Error("Invalid font gradient");
  }

  return {
    id: value.id,
    colors: value.colors as FontColorCode[],
    scope: scope as GradientScope,
  };
}

function parseLoadoutColorApplications(value: unknown): ColorApplications {
  if (typeof value !== "object" || value === null) {
    throw new Error("Invalid font gradient loadout colors");
  }

  const candidate = value as Record<string, unknown>;
  const scopes: (keyof ColorApplications)[] = [
    "all",
    "general",
    "typing",
    "spelling",
    "social",
    "background",
  ];
  const applications = {} as ColorApplications;
  for (const scope of scopes) {
    const color = candidate[scope];
    if (
      color !== null &&
      (typeof color !== "string" || !validColorCodes.has(color))
    ) {
      throw new Error("Invalid font gradient loadout colors");
    }
    applications[scope] = color as FontColorCode | null;
  }
  return applications;
}

function parseLoadoutFontApplications(value: unknown): FontApplications {
  if (typeof value !== "object" || value === null) {
    throw new Error("Invalid font gradient loadout fonts");
  }

  const candidate = value as Record<string, unknown>;
  const scopes: (keyof FontApplications)[] = [
    "all",
    "typing",
    "spelling",
    "social",
  ];
  const applications = {} as FontApplications;
  for (const scope of scopes) {
    const font = candidate[scope];
    if (
      font !== null &&
      (typeof font !== "string" || !validFontFamilies.has(font))
    ) {
      throw new Error("Invalid font gradient loadout fonts");
    }
    applications[scope] = font as FontFamily | null;
  }
  return applications;
}

export function parseGradientSettings(value: string): GradientSettings {
  const parsed: unknown = JSON.parse(value);
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("enabled" in parsed) ||
    typeof parsed.enabled !== "boolean" ||
    !("gradients" in parsed) ||
    !Array.isArray(parsed.gradients) ||
    ("loadouts" in parsed && !Array.isArray(parsed.loadouts))
  ) {
    throw new Error("Invalid font gradient settings");
  }
  const loadouts =
    "loadouts" in parsed && Array.isArray(parsed.loadouts)
      ? parsed.loadouts
      : [];

  return {
    enabled: parsed.enabled,
    gradients: parsed.gradients.map(parseGradient),
    loadouts: loadouts.map((loadout): GradientLoadout | null => {
      if (loadout === null) {
        return null;
      }
      if (
        typeof loadout !== "object" ||
        !("name" in loadout) ||
        typeof loadout.name !== "string" ||
        !("gradients" in loadout) ||
        !Array.isArray(loadout.gradients)
      ) {
        throw new Error("Invalid font gradient loadout");
      }
      return {
        name: loadout.name,
        gradients: loadout.gradients.map(parseGradient),
        ...("colors" in loadout
          ? { colors: parseLoadoutColorApplications(loadout.colors) }
          : {}),
        ...("fonts" in loadout
          ? { fonts: parseLoadoutFontApplications(loadout.fonts) }
          : {}),
      };
    }),
  };
}

export function getGradientForScope(
  settings: GradientSettings,
  scope: GradientTextScope,
): FontGradient | null {
  if (!settings.enabled) {
    return null;
  }
  return (
    settings.gradients.find(
      (gradient) => gradient.scope === scope && gradient.colors.length > 0,
    ) ??
    settings.gradients.find(
      (gradient) => gradient.scope === "general" && gradient.colors.length > 0,
    ) ??
    null
  );
}

export function getGradientCss(
  colors: readonly FontColorCode[],
  darkenPercent = 0,
): string {
  const stops = colors
    .map(
      (code) =>
        FONT_COLORS.find((color) => color.code === code)?.hex ?? "#ffffff",
    )
    .map((hex) =>
      darkenPercent === 0 ? hex : darkenHexColor(hex, darkenPercent),
    );
  if (stops.length === 0) {
    throw new Error("A font gradient needs at least one color");
  }
  const loopStops = [...stops, ...stops, stops[0]];
  return `linear-gradient(90deg, ${loopStops.join(", ")})`;
}

export function getFontColor(code: string) {
  return FONT_COLORS.find((color) => color.code === code);
}

export function darkenHexColor(hex: string, percent: number): string {
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
    throw new Error("Darkening percentage must be between 0 and 100");
  }

  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) {
    throw new Error("Expected a six-digit hex color");
  }

  const brightness = (100 - percent) / 100;
  const channels = match.slice(1).map((channel) =>
    Math.round(parseInt(channel, 16) * brightness)
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${channels.join("")}`;
}
