import type { HomeLayout } from "@/lib/bindings";
import { find, MAX_LINE_BLOCKS, moveToLineAt, placeBeside, placeInFree } from "./model";

/**
 * Where a block dragged on the Home lands (#657): beside another block
 * (`side`), in the free place of a line (`free`), or alone on a new line
 * right before or after a line (`line`).
 */
export type Drop =
  | { kind: "side"; id: string; side: "left" | "right" }
  | { kind: "line"; lineIndex: number; where: "before" | "after" }
  | { kind: "free"; lineIndex: number };

/** The share of a block, on its left and on its right, that drops beside it. */
export const SIDE_ZONE = 0.25;

/**
 * The drop for a pointer at (`x`, `y`) over the block `targetId`, whose
 * box is `rect`: on its left or right quarter, beside it (if its line has
 * room); elsewhere, on a line of its own, before the target's line in the
 * upper half and after it in the lower half. `null` over the block itself.
 */
export function dropAt(
  layout: HomeLayout,
  id: string,
  targetId: string,
  rect: { left: number; top: number; width: number; height: number },
  x: number,
  y: number,
): Drop | null {
  if (id === targetId) return null;
  const from = find(layout, id);
  const target = find(layout, targetId);
  if (!from || !target) return null;
  const room = from.lineIndex === target.lineIndex || target.line.blocks.length < MAX_LINE_BLOCKS;
  if (room && x < rect.left + rect.width * SIDE_ZONE)
    return { kind: "side", id: targetId, side: "left" };
  if (room && x > rect.left + rect.width * (1 - SIDE_ZONE))
    return { kind: "side", id: targetId, side: "right" };
  return {
    kind: "line",
    lineIndex: target.lineIndex,
    where: y < rect.top + rect.height / 2 ? "before" : "after",
  };
}

/** The layout once the block `id` is dropped at `drop`. */
export function applyDrop(layout: HomeLayout, id: string, drop: Drop): HomeLayout {
  if (drop.kind === "free") return placeInFree(layout, id, drop.lineIndex);
  if (drop.kind === "side") return placeBeside(layout, id, drop.id, drop.side);
  return moveToLineAt(layout, id, drop.lineIndex, drop.where);
}

/**
 * What the drop preview draws, on the line `lineIndex` of the layout as it
 * is: the block in that line from column `start` (1 to 12) over `span`
 * columns (`at: "in"`), or a new line of that width right before or after
 * it. `null` when the drop changes nothing (or is refused).
 */
export type Ghost = {
  lineIndex: number;
  at: "in" | "before" | "after";
  start: number;
  span: number;
};

export function ghostOf(layout: HomeLayout, id: string, drop: Drop): Ghost | null {
  const after = applyDrop(layout, id, drop);
  if (JSON.stringify(after) === JSON.stringify(layout)) return null;
  const landed = find(after, id);
  const block = landed?.line.blocks[landed.column];
  if (!landed || !block) return null;
  const start = landed.line.blocks.slice(0, landed.column).reduce((sum, b) => sum + b.span, 0) + 1;
  if (drop.kind === "line")
    return { lineIndex: drop.lineIndex, at: drop.where, start: 1, span: block.span };
  const lineIndex =
    drop.kind === "free" ? drop.lineIndex : (find(layout, drop.id)?.lineIndex ?? -1);
  if (lineIndex < 0) return null;
  return { lineIndex, at: "in", start, span: block.span };
}

type Box = { left: number; top: number; width: number; height: number };

/**
 * With the keyboard, the drop target an arrow reaches from `from` (the
 * carried block): among `targets` (blocks and free places, the carried one
 * left out), the nearest whose centre lies that way, a straight line
 * counting more than a slanted one. `null` when there is none.
 */
export function keyboardTarget(
  from: Box,
  targets: { id: string; rect: Box }[],
  code: string,
): string | null {
  const cx = from.left + from.width / 2;
  const cy = from.top + from.height / 2;
  let best: { id: string; score: number } | null = null;
  for (const { id, rect } of targets) {
    const dx = rect.left + rect.width / 2 - cx;
    const dy = rect.top + rect.height / 2 - cy;
    const [along, across] =
      code === "ArrowDown"
        ? [dy, dx]
        : code === "ArrowUp"
          ? [-dy, dx]
          : code === "ArrowRight"
            ? [dx, dy]
            : code === "ArrowLeft"
              ? [-dx, dy]
              : [0, 0];
    if (along <= 1) continue;
    const score = along + 2 * Math.abs(across);
    if (!best || score < best.score) best = { id, score };
  }
  return best?.id ?? null;
}
