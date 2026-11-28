import {
  contrast,
  foregroundOn,
  isHexColor,
  MIN_TEXT_CONTRAST,
  type Mode,
  mix,
  type Rgb,
  VELLUM_GROUNDS,
} from "@/features/world-theme/accent";
import type { TranslationKey } from "@/i18n";

/**
 * Type colors, stored by name in the world (see `COLORS` in card_types.rs).
 * A type, a map pin or a map zone can also hold a free colour, `#rrggbb`
 * (#587, ADR 0018), shown in a variant readable in each mode.
 */
export const TYPE_COLORS = [
  "red",
  "orange",
  "amber",
  "green",
  "teal",
  "blue",
  "violet",
  "pink",
  "slate",
] as const;

export type TypeColor = (typeof TYPE_COLORS)[number];

function isPaletteColor(color: string): color is TypeColor {
  return (TYPE_COLORS as readonly string[]).includes(color);
}

/** A free colour (`#rrggbb`) rather than a color of the palette. */
export function isCustomColor(color: string): boolean {
  return isHexColor(color);
}

export function colorLabel(color: string): TranslationKey {
  return isPaletteColor(color)
    ? (`cardTypes.color.${color}` as TranslationKey)
    : "cardTypes.color.slate";
}

/**
 * `hex` as drawn in `mode`: unchanged if it reads on every ground of that
 * mode at 4.5:1 (a type colour also tints text: mentions, the type of a
 * card), with text on it at 4.5:1 too; else darkened (light mode) or
 * lightened (dark mode) just enough, the way the palette's tokens are tuned
 * for each mode (≥ 5:1, tokens.css).
 */
export function customVariant(hex: string, mode: Mode): string {
  const color = hex.toLowerCase();
  const target: Rgb = mode === "light" ? [0, 0, 0] : [255, 255, 255];
  for (let step = 0; step <= 40; step++) {
    const candidate = mix(color, target, step / 40);
    const reads = VELLUM_GROUNDS[mode].every(
      (ground) => contrast(candidate, ground) >= MIN_TEXT_CONTRAST,
    );
    if (reads && contrast(foregroundOn(candidate), candidate) >= MIN_TEXT_CONTRAST) {
      return candidate;
    }
  }
  return mode === "light" ? "#000000" : "#ffffff";
}

/** Both variants of a free colour, computed once per colour. */
const variants = new Map<string, Record<Mode, string>>();
export function customVariants(hex: string): Record<Mode, string> {
  const key = hex.toLowerCase();
  let found = variants.get(key);
  if (!found) {
    found = { light: customVariant(key, "light"), dark: customVariant(key, "dark") };
    variants.set(key, found);
  }
  return found;
}

/**
 * One value per mode, picked by the scheme in force where it is used:
 * `--bz-scheme-dark` is 0 in the light token sets and 1 in the dark ones
 * (tokens.css), the wiki's, Quill's and the theme preview's included.
 */
function perMode(light: string, dark: string): string {
  return light === dark
    ? light
    : `color-mix(in srgb, ${dark} calc(var(--bz-scheme-dark, 0) * 100%), ${light})`;
}

/** CSS color of a type (theme-aware token, or a free colour's variants). */
export function typeColor(color: string): string {
  if (isPaletteColor(color)) return `var(--bz-type-${color})`;
  if (isHexColor(color)) {
    const { light, dark } = customVariants(color);
    return perMode(light, dark);
  }
  return "var(--bz-type-slate)";
}

/**
 * Text or an icon drawn on a free colour: near-black or near-white, the
 * more readable on each mode's variant. `undefined` for a palette color,
 * whose surroundings choose (white on map pins).
 */
export function typeColorForeground(color: string): string | undefined {
  if (!isHexColor(color)) return undefined;
  const { light, dark } = customVariants(color);
  return perMode(foregroundOn(light), foregroundOn(dark));
}

/**
 * The color as drawn in `mode`, for a canvas (the graph) that cannot read
 * CSS: a free colour's variant, or `null` for a palette color (read its
 * token).
 */
export function customColorIn(color: string, mode: Mode): string | null {
  return isHexColor(color) ? customVariants(color)[mode] : null;
}
