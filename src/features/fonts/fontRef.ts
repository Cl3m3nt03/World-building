/**
 * A font as saved where one is chosen (ADR 0020): the key of a font shipped
 * with the app (`cinzel`), a font of the world (`world:<family>`) or a font of
 * this PC (`system:<family>`). The Rust checks them (domain/fonts.rs).
 */
export type FontSource =
  | { origin: "shipped"; key: string }
  | { origin: "world"; family: string }
  | { origin: "system"; family: string };

const WORLD = "world:";
const SYSTEM = "system:";

export function parseFont(value: string): FontSource {
  if (value.startsWith(WORLD)) return { origin: "world", family: value.slice(WORLD.length) };
  if (value.startsWith(SYSTEM)) return { origin: "system", family: value.slice(SYSTEM.length) };
  return { origin: "shipped", key: value };
}

export const worldFontRef = (family: string) => `${WORLD}${family}`;

/** `text` as a CSS string: a family name comes from a font file, not from us. */
export function cssString(text: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: they would end the string
  return `"${text.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/["\\]/g, "\\$&")}"`;
}

/**
 * The name a world font is registered under in the document: its reference,
 * so that it never takes the place of a font of the app or of the PC that
 * has the same name (and the other way round, once its files are deleted).
 */
export const worldFontFamily = worldFontRef;

/**
 * The CSS `font-family` of a font of the world or of this PC, with the font
 * of the place behind it: a missing font never prevents showing the text.
 * `null` for a shipped font, which each place knows by its key.
 */
export function customFontStack(value: string, fallback: string): string | null {
  const font = parseFont(value);
  if (font.origin === "shipped") return null;
  const family = font.origin === "world" ? worldFontFamily(font.family) : font.family;
  return `${cssString(family)}, ${fallback}`;
}
