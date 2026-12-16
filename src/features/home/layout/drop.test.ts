import { expect, test } from "vitest";
import type { HomeLayout } from "@/lib/bindings";
import { applyDrop, dropAt, ghostOf, keyboardTarget } from "./drop";
import { DEFAULT_LAYOUT, moveToLineAt } from "./model";

/** Each line as `id:span` tokens. */
const shape = (layout: HomeLayout) =>
  layout.lines.map((line) => line.blocks.map((b) => `${b.id}:${b.span}`).join(" "));

/** A target block 400 px wide and 200 px high, at the origin. */
const RECT = { left: 0, top: 0, width: 400, height: 200 };

test("over another block, its sides put the dragged one beside it, its halves on a line before or after (#657)", () => {
  // « Gérer » over the recent documents: left and right quarters.
  expect(dropAt(DEFAULT_LAYOUT, "manage", "recent", RECT, 50, 100)).toEqual({
    kind: "side",
    id: "recent",
    side: "left",
  });
  expect(dropAt(DEFAULT_LAYOUT, "manage", "recent", RECT, 350, 100)).toEqual({
    kind: "side",
    id: "recent",
    side: "right",
  });
  // The middle: upper half before the target's line, lower half after it.
  expect(dropAt(DEFAULT_LAYOUT, "manage", "recent", RECT, 200, 40)).toEqual({
    kind: "line",
    lineIndex: 1,
    where: "before",
  });
  expect(dropAt(DEFAULT_LAYOUT, "manage", "recent", RECT, 200, 160)).toEqual({
    kind: "line",
    lineIndex: 1,
    where: "after",
  });
  // Over itself: nothing.
  expect(dropAt(DEFAULT_LAYOUT, "manage", "manage", RECT, 50, 100)).toBeNull();
});

test("a full line takes no block beside its own, but one of its blocks can change side", () => {
  const full: HomeLayout = {
    lines: [
      {
        blocks: [
          { id: "graph", kind: "graph", span: 4 },
          { id: "manage", kind: "manage", span: 4 },
          { id: "chapters", kind: "chapters", span: 4 },
        ],
      },
      { blocks: [{ id: "recent", kind: "recent", span: 12 }] },
    ],
  };
  // From another line, a side of a full line falls back to a line of its own.
  expect(dropAt(full, "recent", "graph", RECT, 20, 20)).toEqual({
    kind: "line",
    lineIndex: 0,
    where: "before",
  });
  // From the same line: a change of place.
  const drop = dropAt(full, "chapters", "graph", RECT, 20, 20);
  expect(drop).toEqual({ kind: "side", id: "graph", side: "left" });
  expect(shape(applyDrop(full, "chapters", drop as never))).toEqual([
    "chapters:4 graph:4 manage:4",
    "recent:12",
  ]);
});

test("a block goes on a line of its own right before or after a given line, keeping its width", () => {
  expect(shape(moveToLineAt(DEFAULT_LAYOUT, "manage", 0, "before"))).toEqual([
    "manage:3",
    "graph:9",
    "recent:9",
  ]);
  expect(shape(moveToLineAt(DEFAULT_LAYOUT, "manage", 1, "after"))).toEqual([
    "graph:9",
    "recent:9",
    "manage:3",
  ]);
  // The line it leaves empty goes away.
  expect(shape(moveToLineAt(DEFAULT_LAYOUT, "recent", 0, "before"))).toEqual([
    "recent:9",
    "graph:9 manage:3",
  ]);
  expect(moveToLineAt(DEFAULT_LAYOUT, "manage", 7, "after")).toBe(DEFAULT_LAYOUT);
});

test("the preview says where the block lands and how wide, and nothing for a drop that changes nothing", () => {
  // « Gérer » beside the recent documents, on their right: columns 10 to 12.
  expect(ghostOf(DEFAULT_LAYOUT, "manage", { kind: "side", id: "recent", side: "right" })).toEqual({
    lineIndex: 1,
    at: "in",
    start: 10,
    span: 3,
  });
  // On their left: first, and the line keeps its free place for none (9 + 3).
  expect(ghostOf(DEFAULT_LAYOUT, "manage", { kind: "side", id: "recent", side: "left" })).toEqual({
    lineIndex: 1,
    at: "in",
    start: 1,
    span: 3,
  });
  // In the free place of the recent documents' line.
  expect(ghostOf(DEFAULT_LAYOUT, "manage", { kind: "free", lineIndex: 1 })).toEqual({
    lineIndex: 1,
    at: "in",
    start: 10,
    span: 3,
  });
  // A new line after the recent documents, as wide as « Gérer ».
  expect(ghostOf(DEFAULT_LAYOUT, "manage", { kind: "line", lineIndex: 1, where: "after" })).toEqual(
    { lineIndex: 1, at: "after", start: 1, span: 3 },
  );
  // The recent documents, alone on the last line, dropped right after the line above: no change.
  expect(
    ghostOf(DEFAULT_LAYOUT, "recent", { kind: "line", lineIndex: 0, where: "after" }),
  ).toBeNull();
  // The graph moved to the right of « Gérer », on their line.
  expect(ghostOf(DEFAULT_LAYOUT, "graph", { kind: "side", id: "manage", side: "right" })).toEqual({
    lineIndex: 0,
    at: "in",
    start: 4,
    span: 9,
  });
});

test("with the keyboard, an arrow reaches the nearest block or free place that way", () => {
  // « Gérer » at the right of the first line; under it, the graph (left) and a free place (right).
  const manage = { left: 760, top: 0, width: 220, height: 200 };
  const targets = [
    { id: "recent", rect: { left: 40, top: 0, width: 700, height: 300 } },
    { id: "graph", rect: { left: 40, top: 320, width: 700, height: 360 } },
    { id: "free:1", rect: { left: 760, top: 320, width: 220, height: 360 } },
  ];
  expect(keyboardTarget(manage, targets, "ArrowDown")).toBe("free:1");
  expect(keyboardTarget(manage, targets, "ArrowLeft")).toBe("recent");
  expect(keyboardTarget(manage, targets, "ArrowRight")).toBeNull();
  expect(keyboardTarget(manage, targets, "ArrowUp")).toBeNull();
});
