import type { MapContent, MapZone, ZonePattern } from "@/lib/bindings";
import { PATTERN_SCALE } from "./patterns";
import { clamp01 } from "./pins";

/**
 * Zones of a map (M4 step 4.6, docs/features/03-map.md): polygons of 3
 * vertices at least, positions relative to the image. Pure functions,
 * tested in zones.test.ts.
 */

export type Point = [number, number];

export const ZONE_PATTERNS: ZonePattern[] = ["solid", "hatch", "dots", "cross"];
export const ZONE_FONTS = ["serif", "sans-serif", "monospace", "cursive"] as const;
export const MIN_VERTICES = 3;

export function newZone(layerId: string, points: Point[], label = ""): MapZone {
  return {
    id: crypto.randomUUID(),
    layerId,
    points: points.map(([x, y]) => [clamp01(x), clamp01(y)]),
    label,
    labelStyle: { font: "serif", size: 18 },
    cardId: null,
    fillColor: "blue",
    opacity: 0.35,
    pattern: "solid",
    patternScale: PATTERN_SCALE.default,
  };
}

export function addZone(content: MapContent, zone: MapZone): MapContent {
  return { ...content, zones: [...content.zones, zone] };
}

export function updateZone(content: MapContent, id: string, patch: Partial<MapZone>): MapContent {
  return {
    ...content,
    zones: content.zones.map((zone) => (zone.id === id ? { ...zone, ...patch } : zone)),
  };
}

export function removeZone(content: MapContent, id: string): MapContent {
  return { ...content, zones: content.zones.filter((zone) => zone.id !== id) };
}

function withPoints(content: MapContent, id: string, change: (points: Point[]) => Point[]) {
  const zone = content.zones.find((other) => other.id === id);
  if (!zone) return content;
  const points = change(zone.points as Point[]);
  return points === zone.points ? content : updateZone(content, id, { points });
}

/** `points` with the vertex `index` at `point` (kept on the image). */
export function withVertexAt(points: Point[], index: number, point: Point): Point[] {
  return index < 0 || index >= points.length
    ? points
    : points.map((other, at) => (at === index ? [clamp01(point[0]), clamp01(point[1])] : other));
}

/** `points` with a new vertex at `point` after `index` (on the edge from `index` to the next one). */
export function withVertexAfter(points: Point[], index: number, point: Point): Point[] {
  return index < 0 || index >= points.length
    ? points
    : [
        ...points.slice(0, index + 1),
        [clamp01(point[0]), clamp01(point[1])],
        ...points.slice(index + 1),
      ];
}

export function moveVertex(
  content: MapContent,
  id: string,
  index: number,
  point: Point,
): MapContent {
  return withPoints(content, id, (points) => withVertexAt(points, index, point));
}

/** A new vertex after `index` (on the edge from `index` to the next vertex). */
export function insertVertex(
  content: MapContent,
  id: string,
  index: number,
  point: Point,
): MapContent {
  return withPoints(content, id, (points) => withVertexAfter(points, index, point));
}

/** Without the vertex `index`; a zone keeps {@link MIN_VERTICES} vertices. */
export function removeVertex(content: MapContent, id: string, index: number): MapContent {
  return withPoints(content, id, (points) =>
    points.length <= MIN_VERTICES || index < 0 || index >= points.length
      ? points
      : points.filter((_, at) => at !== index),
  );
}

/** The point of the segment `a`–`b` nearest to `p`, and how far it is. */
export function nearestOnSegment(p: Point, a: Point, b: Point): { point: Point; distance: number } {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const length = dx * dx + dy * dy;
  const t =
    length === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length));
  const point: Point = [a[0] + t * dx, a[1] + t * dy];
  return { point, distance: Math.hypot(p[0] - point[0], p[1] - point[1]) };
}

/** What a pointer at `p` is over on a selected zone: one of its vertices, or one of its edges. */
export type ZoneHit =
  | { kind: "vertex"; index: number }
  /** The edge from vertex `index` to the next one, at `point`. */
  | { kind: "edge"; index: number; point: Point };

/**
 * The vertex of the closed polygon `points` within `vertexRadius` of `p`
 * (the nearest one), else the edge within `edgeTolerance` (the nearest
 * one, with the point of it under `p`), else null. All in the same unit:
 * the map works in screen pixels, so that the reach does not change with
 * the zoom.
 */
export function hitZone(
  points: Point[],
  p: Point,
  vertexRadius: number,
  edgeTolerance: number,
): ZoneHit | null {
  let vertex: ZoneHit | null = null;
  let nearest = vertexRadius;
  for (const [index, [x, y]] of points.entries()) {
    const distance = Math.hypot(p[0] - x, p[1] - y);
    if (distance <= nearest) {
      vertex = { kind: "vertex", index };
      nearest = distance;
    }
  }
  if (vertex || points.length < 2) return vertex;
  let edge: ZoneHit | null = null;
  nearest = edgeTolerance;
  for (const [index, start] of points.entries()) {
    const end = points[(index + 1) % points.length] ?? start;
    const near = nearestOnSegment(p, start, end);
    if (near.distance <= nearest) {
      edge = { kind: "edge", index, point: near.point };
      nearest = near.distance;
    }
  }
  return edge;
}

/** Centre of the zone's vertices, where its label goes. */
export function centroid(points: Point[]): Point {
  if (points.length === 0) return [0.5, 0.5];
  const sum = points.reduce<Point>(([sx, sy], [x, y]) => [sx + x, sy + y], [0, 0]);
  return [sum[0] / points.length, sum[1] / points.length];
}
