import { useEffect, useLayoutEffect } from "react";
import { useFont } from "@/features/fonts/hooks/useWorldFonts";
import { useCurrentWorld } from "@/features/world";
import {
  customHeadingStack,
  fontQuery,
  type ShippedHeadingFont,
  themeHeadingRef,
  warmHeadingFonts,
} from "./headingFonts";

/**
 * Puts the open world's heading font on <html data-heading-font>, read by
 * src/styles/fonts.css. The attribute is set only once the font is loaded,
 * before the browser paints when it already is: the titles change font once,
 * never through a fallback (no layout shift). Alegreya, or no world, sets
 * nothing. A font of the world or of this PC (ADR 0020) has no rule there:
 * its family is set on <html>, with Alegreya behind it.
 */
export function useWorldHeadingFont(): void {
  const { data: world } = useCurrentWorld();
  const font = world ? themeHeadingRef(world.theme) : "alegreya";
  useFont(font);

  useEffect(warmHeadingFonts, []);

  useLayoutEffect(() => {
    if (font === "alegreya") return;
    const root = document.documentElement;
    const custom = customHeadingStack(font);
    if (custom !== null) {
      root.style.setProperty("--bz-font-heading", custom);
      return () => {
        root.style.removeProperty("--bz-font-heading");
      };
    }
    const shipped = font as ShippedHeadingFont;
    let active = true;
    const apply = () => {
      if (active) root.dataset.headingFont = shipped;
    };
    const fonts = document.fonts as FontFaceSet | undefined;
    if (!fonts || fonts.check(fontQuery(shipped))) apply();
    else fonts.load(fontQuery(shipped)).then(apply, apply);
    return () => {
      active = false;
      delete root.dataset.headingFont;
    };
  }, [font]);
}
