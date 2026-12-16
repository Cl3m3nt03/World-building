import type { HomeBlock, HomeBlockKind, HomeLayout, HomeLine, HomeSort } from "@/lib/bindings";

/**
 * The layout of the Home under its header (ADR 0023,
 * docs/features/00-interface.md): lines of one to three blocks, each as wide
 * as a number of twelfths of the line. What the blocks of a line leave is a
 * free place, where « + » adds a block. Like the blocks of a card (layout of
 * `features/cards/blocks`), a block goes beside another or on its own line,
 * and the border on its right sets its width.
 */

/** A line is cut in twelfths. */
export const COLUMNS = 12;
/** Narrowest block: a quarter of the line. */
export const MIN_SPAN = 3;
/** Most blocks on one line. */
export const MAX_LINE_BLOCKS = 3;
/**
 * A block's height, when set, is a number of rows of 2.5 rem (#658), from
 * 4 (10 rem) to 30 (75 rem), as the Rust side bounds it. Unset, the block
 * has the height of its content.
 */
export const ROW_REM = 2.5;
export const MIN_ROWS = 4;
export const MAX_ROWS = 30;

/** The kinds of blocks this version knows, in the order « Ajouter un bloc » offers them. */
export const BLOCK_KINDS: readonly HomeBlockKind[] = [
  "graph",
  "recent",
  "chapters",
  "typeCards",
  "manage",
];

/** Kinds that the Home shows once at most. */
const SINGLE_KINDS: ReadonlySet<HomeBlockKind> = new Set(["graph", "recent", "chapters", "manage"]);

/** Width of a block added on a line of its own. */
const NEW_SPAN: Record<HomeBlockKind, number> = {
  graph: 12,
  recent: 12,
  chapters: 12,
  typeCards: 12,
  manage: 4,
};

/** Most items a list block shows (as the Rust side bounds it). */
export const MAX_COUNT = 24;

/**
 * The options of the blocks that are lists: the orders they offer (the
 * first is theirs by default) and the counts their menu proposes.
 */
export const LIST_OPTIONS: Partial<
  Record<HomeBlockKind, { sorts: readonly HomeSort[]; counts: readonly number[]; count: number }>
> = {
  recent: { sorts: ["opened", "updated", "newest", "oldest"], counts: [4, 8, 12, 24], count: 8 },
  chapters: { sorts: ["updated", "newest", "oldest"], counts: [3, 4, 6, 8, 12], count: 6 },
  typeCards: { sorts: ["name", "updated", "newest", "oldest"], counts: [4, 8, 12, 24], count: 8 },
};

/** Most properties a card of « Fiches d'un type » shows (as the Rust side bounds it). */
export const MAX_PROPERTIES = 4;

/** What a block can set besides its place: its list's options. */
export type BlockOptions = Partial<Pick<HomeBlock, "sort" | "count" | "typeId" | "properties">>;

/** The order of a list block: its own, if it offers it, or its kind's. */
export function sortOf(block: HomeBlock): HomeSort | null {
  const options = LIST_OPTIONS[block.kind];
  if (!options) return null;
  return block.sort && options.sorts.includes(block.sort) ? block.sort : (options.sorts[0] ?? null);
}

/** How many items a list block shows. */
export function countOf(block: HomeBlock): number {
  const options = LIST_OPTIONS[block.kind];
  const count = block.count ?? options?.count ?? 8;
  return Math.min(MAX_COUNT, Math.max(1, Math.round(count)));
}

/**
 * The Home of a world whose layout was never changed: the graph with
 * « Gérer » on its right, the recent documents under the graph (the Home
 * of before #646).
 */
export const DEFAULT_LAYOUT: HomeLayout = {
  lines: [
    {
      blocks: [
        { id: "graph", kind: "graph", span: 9 },
        { id: "manage", kind: "manage", span: 3 },
      ],
    },
    { blocks: [{ id: "recent", kind: "recent", span: 9 }] },
  ],
};

/** Columns the blocks of `line` use. */
export function used(line: HomeLine): number {
  return line.blocks.reduce((sum, block) => sum + block.span, 0);
}

/** Columns left free at the end of `line`. */
export function free(line: HomeLine): number {
  return Math.max(0, COLUMNS - used(line));
}

function clampRows(rows: number): number {
  return Math.min(MAX_ROWS, Math.max(MIN_ROWS, Math.round(rows)));
}

function clampSpan(span: number): number {
  return Math.min(COLUMNS, Math.max(MIN_SPAN, Math.round(Number.isFinite(span) ? span : COLUMNS)));
}

/** Equal widths for the blocks of a line wider than the whole (12, 6 or 4 each). */
function shared(blocks: HomeBlock[]): HomeBlock[] {
  const span = Math.floor(COLUMNS / Math.max(1, blocks.length));
  return blocks.map((block) => (block.span === span ? block : { ...block, span }));
}

/**
 * The layout tidied: kinds this version knows, each id once, single kinds
 * once, widths between a quarter and the whole, three blocks a line at
 * most, a line wider than the whole shared equally, no empty line. Applied
 * when reading and after every change, so any saved shape ends up valid.
 */
export function normalize(layout: HomeLayout): HomeLayout {
  const ids = new Set<string>();
  const kinds = new Set<HomeBlockKind>();
  const lines: HomeLine[] = [];
  for (const line of layout.lines ?? []) {
    let blocks: HomeBlock[] = [];
    for (const block of line.blocks ?? []) {
      if (blocks.length >= MAX_LINE_BLOCKS) break;
      if (!BLOCK_KINDS.includes(block.kind) || !block.id || ids.has(block.id)) continue;
      if (SINGLE_KINDS.has(block.kind) && kinds.has(block.kind)) continue;
      ids.add(block.id);
      kinds.add(block.kind);
      const span = clampSpan(block.span);
      const sort =
        block.sort && LIST_OPTIONS[block.kind]?.sorts.includes(block.sort) ? block.sort : null;
      const rows =
        typeof block.rows === "number" && Number.isFinite(block.rows)
          ? clampRows(block.rows)
          : null;
      const tidy =
        span === block.span && (block.sort ?? null) === sort && (block.rows ?? null) === rows;
      if (tidy) {
        blocks.push(block);
        continue;
      }
      const { rows: _rows, ...rest } = block;
      blocks.push(rows === null ? { ...rest, span, sort } : { ...rest, span, sort, rows });
    }
    if (blocks.length === 0) continue;
    if (used({ blocks }) > COLUMNS) blocks = shared(blocks);
    lines.push({ blocks });
  }
  return { lines };
}

/** The line holding the block `id`, and where the block is on it. */
export function find(
  layout: HomeLayout,
  id: string,
): { line: HomeLine; lineIndex: number; column: number } | null {
  for (const [lineIndex, line] of layout.lines.entries()) {
    const column = line.blocks.findIndex((block) => block.id === id);
    if (column >= 0) return { line, lineIndex, column };
  }
  return null;
}

/** The blocks in reading order, line after line. */
export function flat(layout: HomeLayout): HomeBlock[] {
  return layout.lines.flatMap((line) => line.blocks);
}

/** The kinds that can still be added (a single kind already shown cannot). */
export function addableKinds(layout: HomeLayout): HomeBlockKind[] {
  const shown = new Set(flat(layout).map((block) => block.kind));
  return BLOCK_KINDS.filter((kind) => !SINGLE_KINDS.has(kind) || !shown.has(kind));
}

function withLines(lines: HomeLine[]): HomeLayout {
  return normalize({ lines });
}

/** The layout without the block `id` (its line keeps the others). */
function without(layout: HomeLayout, id: string): HomeLine[] {
  return layout.lines.map((line) => ({ blocks: line.blocks.filter((block) => block.id !== id) }));
}

/**
 * `block` fitted into a line whose other blocks are `others`: it keeps its
 * width if the free place allows, takes the free place if it is a quarter
 * at least, and otherwise the line is shared equally.
 */
function fitInto(others: HomeBlock[], block: HomeBlock, at: number): HomeBlock[] {
  const room = COLUMNS - used({ blocks: others });
  const placed = room >= MIN_SPAN ? { ...block, span: Math.min(block.span, room) } : block;
  const blocks = [...others.slice(0, at), placed, ...others.slice(at)];
  return room >= MIN_SPAN ? blocks : shared(blocks);
}

/** Removes the block `id`. */
export function remove(layout: HomeLayout, id: string): HomeLayout {
  return withLines(without(layout, id));
}

/**
 * Adds a block of `kind`: at the free place of the line `lineIndex`, as
 * wide as that place, or on a new line at the end. Returns the layout and
 * the new block's id.
 */
export function add(
  layout: HomeLayout,
  kind: HomeBlockKind,
  lineIndex: number | null,
  id: string = crypto.randomUUID(),
  options: BlockOptions = {},
): { layout: HomeLayout; id: string } {
  const line = lineIndex === null ? undefined : layout.lines[lineIndex];
  if (line && line.blocks.length < MAX_LINE_BLOCKS && free(line) >= MIN_SPAN) {
    const lines = layout.lines.map((other, index) =>
      index === lineIndex ? { blocks: [...other.blocks, { id, kind, span: free(other) }] } : other,
    );
    return { layout: withLines(lines), id };
  }
  const block = { ...options, id, kind, span: NEW_SPAN[kind] };
  return { layout: withLines([...layout.lines, { blocks: [block] }]), id };
}

/** Moves the line holding the block `id` one line up (-1) or down (+1). */
export function moveLine(layout: HomeLayout, id: string, step: -1 | 1): HomeLayout {
  const found = find(layout, id);
  const to = (found?.lineIndex ?? -1) + step;
  if (!found || to < 0 || to >= layout.lines.length) return layout;
  const lines = [...layout.lines];
  [lines[found.lineIndex], lines[to]] = [lines[to] as HomeLine, found.line];
  return withLines(lines);
}

/** Moves the block `id` one place left (-1) or right (+1) on its line. */
export function moveInLine(layout: HomeLayout, id: string, step: -1 | 1): HomeLayout {
  const found = find(layout, id);
  const to = (found?.column ?? -1) + step;
  if (!found || to < 0 || to >= found.line.blocks.length) return layout;
  const blocks = [...found.line.blocks];
  [blocks[found.column], blocks[to]] = [blocks[to] as HomeBlock, blocks[found.column] as HomeBlock];
  return withLines(
    layout.lines.map((line, index) => (index === found.lineIndex ? { blocks } : line)),
  );
}

/** Takes the block `id` off its line: it goes right under it, alone, as wide as it was. */
export function leaveLine(layout: HomeLayout, id: string): HomeLayout {
  const found = find(layout, id);
  const block = found?.line.blocks[found.column];
  if (!found || !block || found.line.blocks.length < 2) return layout;
  const lines = without(layout, id);
  lines.splice(found.lineIndex + 1, 0, { blocks: [block] });
  return withLines(lines);
}

/**
 * Puts the block `id` beside `targetId`, on its `side`. Refused (layout
 * unchanged) when the target's line is full or the target is the block. On
 * its own line, the block only changes place.
 */
export function placeBeside(
  layout: HomeLayout,
  id: string,
  targetId: string,
  side: "left" | "right",
): HomeLayout {
  const moved = find(layout, id);
  const target = find(layout, targetId);
  const block = moved?.line.blocks[moved.column];
  if (!moved || !target || !block || id === targetId) return layout;
  const sameLine = moved.lineIndex === target.lineIndex;
  if (!sameLine && target.line.blocks.length >= MAX_LINE_BLOCKS) return layout;
  const lines = without(layout, id);
  const others = lines[target.lineIndex]?.blocks ?? [];
  const at = others.findIndex((other) => other.id === targetId) + (side === "right" ? 1 : 0);
  lines[target.lineIndex] = {
    blocks: sameLine
      ? [...others.slice(0, at), block, ...others.slice(at)]
      : fitInto(others, block, at),
  };
  return withLines(lines);
}

/** Puts the block `id` at the free place of the line `lineIndex`, at its end. */
export function placeInFree(layout: HomeLayout, id: string, lineIndex: number): HomeLayout {
  const moved = find(layout, id);
  const block = moved?.line.blocks[moved.column];
  const line = layout.lines[lineIndex];
  if (!moved || !block || !line) return layout;
  if (moved.lineIndex === lineIndex) {
    // Already on that line: it goes to its end.
    const others = line.blocks.filter((other) => other.id !== id);
    return withLines(
      layout.lines.map((other, index) =>
        index === lineIndex ? { blocks: [...others, block] } : other,
      ),
    );
  }
  if (line.blocks.length >= MAX_LINE_BLOCKS || free(line) < MIN_SPAN) return layout;
  const lines = without(layout, id);
  const others = lines[lineIndex]?.blocks ?? [];
  lines[lineIndex] = { blocks: fitInto(others, block, others.length) };
  return withLines(lines);
}

/**
 * Moves the block `id` (dropped on `targetId`, away from its sides) on a
 * line of its own, before the target's line, or after it when the block
 * came from above. It keeps its width.
 */
export function moveToLine(layout: HomeLayout, id: string, targetId: string): HomeLayout {
  const moved = find(layout, id);
  const target = find(layout, targetId);
  if (!moved || !target) return layout;
  return moveToLineAt(
    layout,
    id,
    target.lineIndex,
    moved.lineIndex < target.lineIndex ? "after" : "before",
  );
}

/**
 * Moves the block `id` on a line of its own, right `before` or `after` the
 * line `lineIndex` (#657). It keeps its width. The line it leaves keeps its
 * other blocks.
 */
export function moveToLineAt(
  layout: HomeLayout,
  id: string,
  lineIndex: number,
  where: "before" | "after",
): HomeLayout {
  const moved = find(layout, id);
  const block = moved?.line.blocks[moved.column];
  if (!moved || !block || lineIndex < 0 || lineIndex >= layout.lines.length) return layout;
  // Emptied lines stay until `withLines`, so the indices still match.
  const lines = without(layout, id);
  lines.splice(lineIndex + (where === "after" ? 1 : 0), 0, { blocks: [block] });
  return withLines(lines);
}

/**
 * Moves the border on the right of the block `id` by `delta` columns. With
 * a block on its right, the two share their width, neither under a
 * quarter; at the end of the line, it takes or leaves free place.
 */
export function resize(layout: HomeLayout, id: string, delta: number): HomeLayout {
  const found = find(layout, id);
  const block = found?.line.blocks[found.column];
  if (!found || !block) return layout;
  const right = found.line.blocks[found.column + 1];
  const most = right ? block.span + right.span - MIN_SPAN : block.span + free(found.line);
  const span = Math.min(most, Math.max(MIN_SPAN, block.span + Math.round(delta)));
  if (span === block.span) return layout;
  const blocks = found.line.blocks.map((other) =>
    other.id === block.id
      ? { ...other, span }
      : right && other.id === right.id
        ? { ...other, span: right.span - (span - block.span) }
        : other,
  );
  return withLines(
    layout.lines.map((line, index) => (index === found.lineIndex ? { blocks } : line)),
  );
}

/** The widest the block `id` can be by moving the border on its right. */
export function maxSpan(layout: HomeLayout, id: string): number {
  const found = find(layout, id);
  const block = found?.line.blocks[found.column];
  if (!found || !block) return COLUMNS;
  const right = found.line.blocks[found.column + 1];
  return right ? block.span + right.span - MIN_SPAN : block.span + free(found.line);
}

/** Changes the options (order, count, type, properties) of the block `id`. */
export function setOptions(layout: HomeLayout, id: string, options: BlockOptions): HomeLayout {
  return withLines(
    layout.lines.map((line) => ({
      blocks: line.blocks.map((block) => (block.id === id ? { ...block, ...options } : block)),
    })),
  );
}

/**
 * Sets the height of the block \`id\`, in rows (bounded), or gives it back the
 * height of its content (\`null\`).
 */
export function setRows(layout: HomeLayout, id: string, rows: number | null): HomeLayout {
  return withLines(
    layout.lines.map((line) => ({
      blocks: line.blocks.map((block) => {
        if (block.id !== id) return block;
        if (rows === null) {
          const { rows: _rows, ...rest } = block;
          return rest;
        }
        return { ...block, rows: clampRows(rows) };
      }),
    })),
  );
}
