import { expect, test } from "vitest";
import { stripLayout, windowOf } from "./stripLayout";

// Widths in rem. The world island with its name: 9 rem; the rail folded,
// its button before it.
const base = { island: 9, railButton: true, hasActive: true };

test("with room, every tab shows its name and the island its name", () => {
  expect(stripLayout({ ...base, column: 60, tabs: 6 })).toEqual({
    mode: "full",
    compactIsland: false,
    visible: 6,
  });
  // No tab: the island keeps its name whatever the room.
  expect(stripLayout({ ...base, column: 10, tabs: 0 }).compactIsland).toBe(false);
});

test("the island shrinks to its image before a single name is lost", () => {
  // 6 named tabs at 4.5 rem need about 30 rem: not beside the island at 40.
  expect(stripLayout({ ...base, column: 40, tabs: 6 })).toEqual({
    mode: "full",
    compactIsland: true,
    visible: 6,
  });
});

test("narrower, the inactive tabs keep their icon only, the active one its name", () => {
  expect(stripLayout({ ...base, column: 34, tabs: 8 })).toEqual({
    mode: "icons",
    compactIsland: true,
    visible: 8,
  });
});

test("narrower still, only whole tabs around the active one show", () => {
  const layout = stripLayout({ ...base, column: 30, tabs: 20 });
  expect(layout.mode).toBe("window");
  // 30 rem, less the rail button and the shrunk island (5.5), « + » and « Tous
  // les onglets » (5.5): the active tab (7) and 5 icons with their gaps.
  expect(layout.visible).toBe(6);
});

test("with hardly any room, only « Tous les onglets » and « + » are left", () => {
  expect(stripLayout({ ...base, column: 12, tabs: 20 })).toEqual({
    mode: "menu",
    compactIsland: true,
    visible: 0,
  });
});

test("a window is centred on the active tab as far as the ends allow", () => {
  expect(windowOf(20, 5, 10)).toEqual([8, 13]);
  expect(windowOf(20, 5, 1)).toEqual([0, 5]);
  expect(windowOf(20, 5, 19)).toEqual([15, 20]);
  // No active tab (outside World): from the first.
  expect(windowOf(20, 5, -1)).toEqual([0, 5]);
  expect(windowOf(3, 5, 2)).toEqual([0, 3]);
});
