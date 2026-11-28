import { expect, test } from "vitest";
import type { MapContent } from "@/lib/bindings";
import {
  addZone,
  centroid,
  hitZone,
  insertVertex,
  moveVertex,
  nearestOnSegment,
  newZone,
  type Point,
  removeVertex,
  removeZone,
  updateZone,
} from "./zones";

const EMPTY: MapContent = {
  layers: [{ id: "l1", name: "Calque 1", visible: true }],
  pins: [],
  zones: [],
  texts: [],
};
const SQUARE: Point[] = [
  [0.2, 0.2],
  [0.6, 0.2],
  [0.6, 0.6],
  [0.2, 0.6],
];

test("a zone of ten vertices is drawn, linked to a card and styled", () => {
  const ten: Point[] = Array.from({ length: 10 }, (_, i) => [
    0.5 + 0.3 * Math.cos((i / 10) * Math.PI * 2),
    0.5 + 0.3 * Math.sin((i / 10) * Math.PI * 2),
  ]);
  const zone = newZone("l1", ten, "Mordor");
  let content = addZone(EMPTY, zone);
  content = updateZone(content, zone.id, { cardId: "mordor", pattern: "hatch", opacity: 0.6 });
  expect(content.zones[0]).toMatchObject({ label: "Mordor", cardId: "mordor", pattern: "hatch" });
  expect(content.zones[0]?.points).toHaveLength(10);
  expect(removeZone(content, zone.id).zones).toEqual([]);
});

test("vertices move, are added on an edge and removed, never under three", () => {
  const zone = newZone("l1", SQUARE);
  let content = addZone(EMPTY, zone);
  content = moveVertex(content, zone.id, 0, [0.1, -0.5]);
  expect(content.zones[0]?.points[0]).toEqual([0.1, 0]);

  const middle: Point = [0.35, 0.1];
  content = insertVertex(content, zone.id, 0, middle);
  expect(content.zones[0]?.points).toHaveLength(5);
  expect(content.zones[0]?.points[1]).toEqual(middle);

  content = removeVertex(content, zone.id, 1);
  content = removeVertex(content, zone.id, 0);
  expect(content.zones[0]?.points).toHaveLength(3);
  expect(removeVertex(content, zone.id, 0)).toBe(content);
  const [cx, cy] = centroid(SQUARE);
  expect(cx).toBeCloseTo(0.4);
  expect(cy).toBeCloseTo(0.4);
});

test("the nearest point of a segment is found, its ends included", () => {
  expect(nearestOnSegment([5, 3], [0, 0], [10, 0])).toEqual({ point: [5, 0], distance: 3 });
  expect(nearestOnSegment([-4, 3], [0, 0], [10, 0])).toEqual({ point: [0, 0], distance: 5 });
  expect(nearestOnSegment([2, 2], [1, 1], [1, 1])).toEqual({
    point: [1, 1],
    distance: Math.SQRT2,
  });
});

test("a pointer hits a vertex first, then the nearest edge, the closing one included", () => {
  const square: Point[] = [
    [0, 0],
    [100, 0],
    [100, 100],
    [0, 100],
  ];
  expect(hitZone(square, [98, 3], 10, 6)).toEqual({ kind: "vertex", index: 1 });
  expect(hitZone(square, [50, 4], 10, 6)).toEqual({ kind: "edge", index: 0, point: [50, 0] });
  // The edge from the last vertex back to the first.
  expect(hitZone(square, [-3, 40], 10, 6)).toEqual({ kind: "edge", index: 3, point: [0, 40] });
  expect(hitZone(square, [50, 50], 10, 6)).toBeNull();
  expect(hitZone([], [0, 0], 10, 6)).toBeNull();
});
