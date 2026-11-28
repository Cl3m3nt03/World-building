import type { MapZone, ZonePattern } from "@/lib/bindings";

/**
 * The fill patterns of the zones (M4 4.6) and their scale (#625), shared
 * by the map (Leaflet, zoneLayers.ts) and the exported wiki (site.tsx).
 * Pure functions, tested in patterns.test.ts.
 */

/** Side of a pattern's tile at scale 1, in screen pixels on the map. */
export const PATTERN_TILE = 10;

/** The scale of a pattern: 1 is the tile drawn before it could change (Rust bounds: maps.rs). */
export const PATTERN_SCALE = { min: 0.5, max: 4, step: 0.1, default: 1 } as const;

/** A zone's pattern scale, kept within the bounds (1 when it is missing or broken). */
export function patternScaleOf(zone: Pick<MapZone, "patternScale">): number {
  const scale = zone.patternScale;
  if (typeof scale !== "number" || !Number.isFinite(scale)) return PATTERN_SCALE.default;
  return Math.min(PATTERN_SCALE.max, Math.max(PATTERN_SCALE.min, scale));
}

/** A shape of a pattern's tile, in a tile of {@link PATTERN_TILE} at scale 1. */
export type PatternShape =
  | { tag: "path"; d: string; strokeWidth: number }
  | { tag: "circle"; cx: number; cy: number; r: number };

/** The shapes of the tile of `pattern`; their stroke and fill are the zone's colour. */
export function patternShapes(pattern: Exclude<ZonePattern, "solid">): PatternShape[] {
  const rising: PatternShape = {
    tag: "path",
    d: "M-1,1 l2,-2 M0,10 l10,-10 M9,11 l2,-2",
    strokeWidth: 1.5,
  };
  const falling: PatternShape = {
    tag: "path",
    d: "M-1,9 l2,2 M0,0 l10,10 M9,-1 l2,2",
    strokeWidth: 1.5,
  };
  if (pattern === "hatch") return [rising];
  if (pattern === "cross") return [rising, falling];
  return [{ tag: "circle", cx: 5, cy: 5, r: 1.6 }];
}

/**
 * Id of the pattern `pattern` in `color` at `scale`, safe in `url(#…)`: a
 * free colour (`#rrggbb`) loses its `#`, the scale is in hundredths.
 */
export function patternKey(
  pattern: Exclude<ZonePattern, "solid">,
  color: string,
  scale: number,
): string {
  return `bz-pattern-${pattern}-${color.replace(/[^a-z0-9-]/gi, "")}-${Math.round(scale * 100)}`;
}
