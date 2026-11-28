import { expect, test } from "vitest";
import { CENTRE, dragFocus, nudgeFocus, objectPosition, overflows } from "./focus";

test("the focal point is the image's object-position, the centre without one", () => {
  expect(objectPosition(null)).toBe("50% 50%");
  expect(objectPosition(undefined)).toBe("50% 50%");
  expect(objectPosition({ x: 20, y: 85 })).toBe("20% 85%");
});

test("arrow steps stay within the image", () => {
  expect(nudgeFocus(CENTRE, -5, 0)).toEqual({ x: 45, y: 50 });
  expect(nudgeFocus({ x: 2, y: 98 }, -20, 20)).toEqual({ x: 0, y: 100 });
});

test("dragging a wide image in a banner moves only across, against the drag", () => {
  // 2000×1000 in a 400×100 frame: drawn 400×200, it overflows 100 px down only.
  const natural = { width: 2000, height: 1000 };
  const frame = { width: 400, height: 100 };
  // Dragged down by 50 px: more of the top shows, the point goes up by half.
  expect(dragFocus(CENTRE, 30, 50, natural, frame)).toEqual({ x: 50, y: 0 });
  expect(dragFocus(CENTRE, 0, -25, natural, frame)).toEqual({ x: 50, y: 75 });
  // Beyond the edge, it stops there.
  expect(dragFocus(CENTRE, 0, -500, natural, frame)).toEqual({ x: 50, y: 100 });
});

test("dragging a tall image in a portrait frame moves only sideways when it overflows there", () => {
  // 1000×1000 in a 300×400 frame: drawn 400×400, it overflows 100 px across.
  const moved = dragFocus(
    { x: 50, y: 50 },
    -20,
    40,
    { width: 1000, height: 1000 },
    { width: 300, height: 400 },
  );
  expect(moved).toEqual({ x: 70, y: 50 });
});

test("an image not loaded yet does not move", () => {
  expect(dragFocus(CENTRE, 10, 10, { width: 0, height: 0 }, { width: 300, height: 100 })).toBe(
    CENTRE,
  );
});

test("an image overflows its frame across or down, never both, unknown sizes block nothing", () => {
  expect(overflows({ width: 2000, height: 1000 }, { width: 400, height: 100 })).toEqual([
    false,
    true,
  ]);
  expect(overflows({ width: 1000, height: 1000 }, { width: 300, height: 400 })).toEqual([
    true,
    false,
  ]);
  expect(overflows({ width: 0, height: 0 }, { width: 300, height: 400 })).toEqual([true, true]);
});
