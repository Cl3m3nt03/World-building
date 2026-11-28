import type { ImageFocus } from "@/lib/bindings";

/**
 * The focal point of a cropped image (#637, ADR 0019): the part of it that
 * shows in its frame, as the CSS `object-position` in percent.
 */
export const CENTRE: ImageFocus = { x: 50, y: 50 };

/** Arrow keys move the focal point by this many percent (Shift: four times more). */
export const FOCUS_STEP = 5;

function percent(value: number): number {
  return Math.round(Math.min(100, Math.max(0, value)));
}

/** `object-position` of an image cropped around `focus` (the centre without one). */
export function objectPosition(focus: ImageFocus | null | undefined): string {
  const { x, y } = focus ?? CENTRE;
  return `${percent(x)}% ${percent(y)}%`;
}

export function sameFocus(a: ImageFocus, b: ImageFocus): boolean {
  return a.x === b.x && a.y === b.y;
}

/** `focus` moved by `dx` and `dy` percent, kept within the image. */
export function nudgeFocus(focus: ImageFocus, dx: number, dy: number): ImageFocus {
  return { x: percent(focus.x + dx), y: percent(focus.y + dy) };
}

export type Size = { width: number; height: number };

/**
 * Whether an image of `natural` size covering a `frame` goes beyond it
 * across and down. Not known yet (no size): both, so nothing is blocked.
 */
export function overflows(natural: Size, frame: Size): [boolean, boolean] {
  if (natural.width <= 0 || natural.height <= 0 || frame.width <= 0 || frame.height <= 0) {
    return [true, true];
  }
  const scale = Math.max(frame.width / natural.width, frame.height / natural.height);
  return [natural.width * scale - frame.width >= 1, natural.height * scale - frame.height >= 1];
}

/**
 * The focal point after dragging the image by `dx`, `dy` pixels from `start`,
 * for an image of `natural` size covering a `frame` (`object-fit: cover`).
 * Dragging the image right shows more of its left: the point moves left.
 * An axis the image does not overflow does not move.
 */
export function dragFocus(
  start: ImageFocus,
  dx: number,
  dy: number,
  natural: Size,
  frame: Size,
): ImageFocus {
  if (natural.width <= 0 || natural.height <= 0) return start;
  const scale = Math.max(frame.width / natural.width, frame.height / natural.height);
  const overflowX = natural.width * scale - frame.width;
  const overflowY = natural.height * scale - frame.height;
  return {
    x: overflowX >= 1 ? percent(start.x - (dx / overflowX) * 100) : start.x,
    y: overflowY >= 1 ? percent(start.y - (dy / overflowY) * 100) : start.y,
  };
}
