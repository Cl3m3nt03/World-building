import { expect, test } from "vitest";
import type { HomeBlock, HomeBlockKind, HomeLayout } from "@/lib/bindings";
import {
  add,
  addableKinds,
  countOf,
  DEFAULT_LAYOUT,
  free,
  leaveLine,
  MAX_ROWS,
  MIN_ROWS,
  maxSpan,
  moveInLine,
  moveLine,
  moveToLine,
  normalize,
  placeBeside,
  placeInFree,
  remove,
  resize,
  setOptions,
  setRows,
  sortOf,
} from "./model";

const block = (id: string, span: number, kind: HomeBlockKind = "graph"): HomeBlock => ({
  id,
  kind,
  span,
});

/** Each line as `id:span` tokens. */
const shape = (layout: HomeLayout) =>
  layout.lines.map((line) => line.blocks.map((b) => `${b.id}:${b.span}`).join(" "));

const DEFAULT_SHAPE = ["graph:9 manage:3", "recent:9"];

test("the default layout is the Home of before: the graph with « Gérer », the recent documents under it", () => {
  expect(shape(DEFAULT_LAYOUT)).toEqual(DEFAULT_SHAPE);
  expect(normalize(DEFAULT_LAYOUT)).toEqual(DEFAULT_LAYOUT);
  // Its free place is the one at the right of the recent documents.
  expect(DEFAULT_LAYOUT.lines.map(free)).toEqual([0, 3]);
});

test("normalize keeps known kinds once, bounds widths and lines, drops empty lines", () => {
  const layout = normalize({
    lines: [
      {
        blocks: [
          block("a", 1, "graph"),
          { id: "f", kind: "future" as HomeBlockKind, span: 6 },
          block("b", 40, "recent"),
        ],
      },
      { blocks: [] },
      // A second graph, and a line wider than the whole.
      { blocks: [block("c", 9, "graph"), block("d", 9, "manage"), block("e", 9, "recent")] },
    ],
  });
  // The first line, wider than the whole, is shared equally.
  expect(shape(layout)).toEqual(["a:6 b:6", "d:9"]);
});

test("moving a line, or a block on its line", () => {
  expect(shape(moveLine(DEFAULT_LAYOUT, "recent", -1))).toEqual(["recent:9", "graph:9 manage:3"]);
  expect(moveLine(DEFAULT_LAYOUT, "graph", -1)).toBe(DEFAULT_LAYOUT);
  expect(shape(moveInLine(DEFAULT_LAYOUT, "manage", -1))).toEqual(["manage:3 graph:9", "recent:9"]);
  expect(moveInLine(DEFAULT_LAYOUT, "manage", 1)).toBe(DEFAULT_LAYOUT);
});

test("a block taken out of its line goes under it, as wide as it was", () => {
  expect(shape(leaveLine(DEFAULT_LAYOUT, "manage"))).toEqual(["graph:9", "manage:3", "recent:9"]);
  expect(leaveLine(DEFAULT_LAYOUT, "recent")).toBe(DEFAULT_LAYOUT);
});

test("a block placed beside another takes the free place, or the line is shared", () => {
  // The recent documents' line has 3 free columns: « Gérer » takes them.
  expect(shape(placeBeside(DEFAULT_LAYOUT, "manage", "recent", "right"))).toEqual([
    "graph:9",
    "recent:9 manage:3",
  ]);
  // No free place on the graph's line: it is shared equally.
  expect(shape(placeBeside(DEFAULT_LAYOUT, "recent", "graph", "left"))).toEqual([
    "recent:4 graph:4 manage:4",
  ]);
  // Same line: only the order changes.
  expect(shape(placeBeside(DEFAULT_LAYOUT, "graph", "manage", "right"))).toEqual([
    "manage:3 graph:9",
    "recent:9",
  ]);
  // A full line refuses.
  const full = normalize({
    lines: [{ blocks: [block("a", 4), block("b", 4, "recent"), block("c", 4, "manage")] }],
  });
  const layout = {
    lines: [...full.lines, { blocks: [{ id: "x", kind: "graph" as const, span: 12 }] }],
  };
  expect(placeBeside(layout, "x", "a", "left")).toBe(layout);
});

test("a block dropped on a free place takes it", () => {
  expect(shape(placeInFree(DEFAULT_LAYOUT, "manage", 1))).toEqual(["graph:9", "recent:9 manage:3"]);
  // A block wider than the free place shrinks to it.
  const wide = resize(leaveLine(DEFAULT_LAYOUT, "manage"), "manage", 3);
  expect(shape(placeInFree(wide, "manage", 2))).toEqual(["graph:9", "recent:9 manage:3"]);
  // No free place: refused.
  expect(placeInFree(DEFAULT_LAYOUT, "recent", 0)).toBe(DEFAULT_LAYOUT);
});

test("a block dropped away from the sides goes on its own line, before or after the target's", () => {
  expect(shape(moveToLine(DEFAULT_LAYOUT, "recent", "graph"))).toEqual([
    "recent:9",
    "graph:9 manage:3",
  ]);
  expect(shape(moveToLine(DEFAULT_LAYOUT, "manage", "recent"))).toEqual([
    "graph:9",
    "recent:9",
    "manage:3",
  ]);
});

test("the border on the right of a block shares with its neighbour or uses the free place", () => {
  // Between two blocks: neither under a quarter.
  expect(shape(resize(DEFAULT_LAYOUT, "graph", -2))).toEqual(["graph:7 manage:5", "recent:9"]);
  expect(shape(resize(DEFAULT_LAYOUT, "graph", -9))).toEqual(["graph:3 manage:9", "recent:9"]);
  expect(resize(DEFAULT_LAYOUT, "graph", 1)).toBe(DEFAULT_LAYOUT);
  // At the end of the line: the free place.
  expect(shape(resize(DEFAULT_LAYOUT, "recent", 5))).toEqual(["graph:9 manage:3", "recent:12"]);
  expect(shape(resize(DEFAULT_LAYOUT, "recent", -4))).toEqual(["graph:9 manage:3", "recent:5"]);
  expect(maxSpan(DEFAULT_LAYOUT, "graph")).toBe(9);
  expect(maxSpan(DEFAULT_LAYOUT, "recent")).toBe(12);
});

test("adding and removing blocks; single kinds once", () => {
  const without = remove(DEFAULT_LAYOUT, "manage");
  expect(shape(without)).toEqual(["graph:9", "recent:9"]);
  expect(addableKinds(DEFAULT_LAYOUT)).toEqual(["chapters", "typeCards"]);
  expect(addableKinds(without)).toEqual(["chapters", "typeCards", "manage"]);
  // At a free place: as wide as it.
  expect(shape(add(without, "manage", 0, "m").layout)).toEqual(["graph:9 m:3", "recent:9"]);
  // On a new line.
  expect(shape(add(without, "manage", null, "m").layout)).toEqual(["graph:9", "recent:9", "m:4"]);
  // Everything removed: no line left.
  expect(remove(remove(without, "graph"), "recent")).toEqual({ lines: [] });
});

test("a list block has its kind's order and count until it chooses its own", () => {
  const { layout, id } = add(DEFAULT_LAYOUT, "chapters", 1, "c");
  const chapters = layout.lines[1]?.blocks.find((b) => b.id === id) as HomeBlock;
  expect(sortOf(chapters)).toBe("updated");
  expect(countOf(chapters)).toBe(6);
  const chosen = setOptions(layout, id, { sort: "oldest", count: 4 });
  const block = chosen.lines[1]?.blocks.find((b) => b.id === id) as HomeBlock;
  expect([sortOf(block), countOf(block)]).toEqual(["oldest", 4]);
  // An order the kind does not offer is dropped; a count is bounded.
  const odd = normalize(setOptions(layout, id, { sort: "opened", count: 99 }));
  const tidy = odd.lines[1]?.blocks.find((b) => b.id === id) as HomeBlock;
  expect([tidy.sort, sortOf(tidy), countOf(tidy)]).toEqual([null, "updated", 24]);
  // Blocks that are not lists have no order.
  expect(sortOf({ id: "g", kind: "graph", span: 9 })).toBeNull();
});

test("« Fiches d'un type » can be on the Home several times, each with its type", () => {
  const first = add(DEFAULT_LAYOUT, "typeCards", null, "a", { typeId: "place" }).layout;
  const both = add(first, "typeCards", null, "b", { typeId: "character" }).layout;
  expect(addableKinds(both)).toContain("typeCards");
  const blocks = normalize(both).lines.flatMap((line) => line.blocks);
  expect(blocks.filter((b) => b.kind === "typeCards").map((b) => b.typeId)).toEqual([
    "place",
    "character",
  ]);
  const block = blocks.find((b) => b.id === "a") as HomeBlock;
  expect([sortOf(block), countOf(block)]).toEqual(["name", 8]);
  expect(
    setOptions(both, "a", { properties: ["p"] })
      .lines.flatMap((l) => l.blocks)
      .find((b) => b.id === "a")?.properties,
  ).toEqual(["p"]);
});

test("the recent documents keep their order of before until another is chosen", () => {
  const recent = DEFAULT_LAYOUT.lines[1]?.blocks[0] as HomeBlock;
  expect([sortOf(recent), countOf(recent)]).toEqual(["opened", 8]);
  const changed = setOptions(DEFAULT_LAYOUT, "recent", { sort: "updated" });
  expect(sortOf(changed.lines[1]?.blocks[0] as HomeBlock)).toBe("updated");
});

test("a block's height is set in bounded rows, and given back to its content (#658)", () => {
  const tall = setRows(DEFAULT_LAYOUT, "manage", 12);
  expect(tall.lines[0]?.blocks[1]?.rows).toBe(12);
  // The other blocks keep the height of their content.
  expect(tall.lines[0]?.blocks[0]).not.toHaveProperty("rows");
  expect(setRows(DEFAULT_LAYOUT, "manage", 1).lines[0]?.blocks[1]?.rows).toBe(MIN_ROWS);
  expect(setRows(DEFAULT_LAYOUT, "manage", 99).lines[0]?.blocks[1]?.rows).toBe(MAX_ROWS);
  // `null`: the height of its content again, with no field left.
  expect(setRows(tall, "manage", null)).toEqual(DEFAULT_LAYOUT);
  // Read back: a saved height out of bounds is brought back, a broken one dropped.
  const read = normalize({
    lines: [
      {
        blocks: [
          { ...block("a", 6), rows: 2.6 },
          { ...block("b", 6, "manage"), rows: Number.NaN },
        ],
      },
    ],
  });
  expect(read.lines[0]?.blocks.map((b) => b.rows ?? null)).toEqual([MIN_ROWS, null]);
  expect(read.lines[0]?.blocks[1]).not.toHaveProperty("rows");
});
