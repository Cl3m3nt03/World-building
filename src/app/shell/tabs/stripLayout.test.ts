import { expect, test } from "vitest";
import { stripLayout } from "./stripLayout";

// Widths in rem. The world island with its name: 12 rem; the rail folded, its button before it.
const base = { island: 12, railButton: true, hasActive: true };

test("with room, every tab shows its name and the island its name", () => {
  expect(stripLayout({ ...base, column: 60, tabs: 3 })).toEqual({
    mode: "full",
    compactIsland: false,
  });
  // No tab: only « + » after the island.
  expect(stripLayout({ ...base, column: 20, tabs: 0 })).toEqual({
    mode: "full",
    compactIsland: false,
  });
});

test("narrower, the inactive tabs keep their icon only", () => {
  // 60 rem: three named tabs need 7 rem each, eight do not.
  expect(stripLayout({ ...base, column: 60, tabs: 8 }).mode).toBe("icons");
});

test("with no active tab (outside World), every tab may be an icon", () => {
  const narrow = { ...base, column: 34, tabs: 6 };
  expect(stripLayout({ ...narrow, hasActive: false }).mode).toBe("icons");
  expect(stripLayout({ ...narrow, hasActive: true }).mode).toBe("scroll");
});

test("the world island shrinks to its image when two tabs no longer fit beside it", () => {
  // Near 1024 px: about 23 rem in the column.
  const layout = stripLayout({ ...base, column: 23, tabs: 2 });
  expect(layout.compactIsland).toBe(true);
  expect(layout.mode).toBe("full");
  // Without the rail button, the island keeps its name a little longer.
  expect(stripLayout({ ...base, column: 30, tabs: 2 }).compactIsland).toBe(true);
  expect(stripLayout({ ...base, column: 30, tabs: 2, railButton: false }).compactIsland).toBe(
    false,
  );
});

test("narrower still, the strip scrolls, then keeps only « Tous les onglets » and « + »", () => {
  expect(stripLayout({ ...base, column: 21, tabs: 12 })).toEqual({
    mode: "scroll",
    compactIsland: true,
  });
  expect(stripLayout({ ...base, column: 12, tabs: 12 })).toEqual({
    mode: "menu",
    compactIsland: true,
  });
});
