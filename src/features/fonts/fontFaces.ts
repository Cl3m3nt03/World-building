import { create } from "zustand";
import { assetUrl } from "@/lib/assets";
import type { WorldFont, WorldFontFile } from "@/lib/bindings";
import { worldFontFamily } from "./fontRef";

/**
 * The world's fonts in the document (ADR 0020). Their bytes are fetched from
 * `bzasset://` and given to `FontFace`, so the CSP keeps `font-src 'self'`.
 * A file is loaded once, the first time a place needs its family.
 */

/** The files the browser refused, by asset id: their font shows as the place's default. */
type FontFaceState = { failed: ReadonlySet<string> };
export const useFontFaceStore = create<FontFaceState>(() => ({ failed: new Set<string>() }));

type Entry = { face: FontFace | null; loading: Promise<void> };
const entries = new Map<string, Entry>();

async function load(font: WorldFont, file: WorldFontFile, entry: Entry): Promise<void> {
  try {
    const response = await fetch(assetUrl(file.assetId));
    if (!response.ok) throw new Error(`font file: ${response.status}`);
    const face = new FontFace(worldFontFamily(font.family), await response.arrayBuffer(), {
      style: file.style,
      weight:
        file.weightMin === file.weightMax
          ? String(file.weightMin)
          : `${file.weightMin} ${file.weightMax}`,
    });
    await face.load();
    // Deleted, or the world closed, while it was loading.
    if (entries.get(file.assetId) !== entry) return;
    document.fonts.add(face);
    entry.face = face;
  } catch (error) {
    if (entries.get(file.assetId) !== entry) return;
    console.warn(`font "${font.family}" cannot be shown`, error);
    useFontFaceStore.setState(({ failed }) => ({ failed: new Set([...failed, file.assetId]) }));
  }
}

/** Loads the files of `font` that are not yet. Never rejects. */
export async function loadWorldFont(font: WorldFont): Promise<void> {
  // No font API outside a browser (the unit tests).
  if (typeof FontFace === "undefined" || !document.fonts) return;
  await Promise.all(
    font.files
      .filter((file) => !file.replaced)
      .map((file) => {
        const known = entries.get(file.assetId);
        if (known) return known.loading;
        const entry: Entry = { face: null, loading: Promise.resolve() };
        entries.set(file.assetId, entry);
        entry.loading = load(font, file, entry);
        return entry.loading;
      }),
  );
}

/** Takes out of the document every file that `fonts` no longer uses. */
export function keepWorldFonts(fonts: readonly WorldFont[]): void {
  const used = new Set(
    fonts.flatMap((font) =>
      font.files.filter((file) => !file.replaced).map((file) => file.assetId),
    ),
  );
  for (const [assetId, entry] of entries) {
    if (used.has(assetId)) continue;
    entries.delete(assetId);
    if (entry.face) document.fonts.delete(entry.face);
  }
  const { failed } = useFontFaceStore.getState();
  const still = [...failed].filter((assetId) => used.has(assetId));
  if (still.length < failed.size) useFontFaceStore.setState({ failed: new Set(still) });
}
