import type {
  DatePrecision,
  Era,
  TimelineBounds,
  TimelineItem,
  WorldCalendar,
} from "@/lib/bindings";
import {
  type CalendarWords,
  formatDate,
  fromDays,
  lastDay,
  monthName,
  toDays,
  yearLength,
} from "./calendar";

/**
 * What a timeline shows (docs/features/09-frise.md): the day at its left
 * edge and its scale, in pixels per day. Days are counted from the year 0.
 */
export type Viewport = { start: number; scale: number };

/** Ten days fill a wide screen at most; a million years fit in a few pixels at least. */
export const MAX_SCALE = 120;
export const MIN_SCALE = 1e-7;

export function clampScale(scale: number): number {
  return Math.min(Math.max(scale, MIN_SCALE), MAX_SCALE);
}

export function xOf(view: Viewport, day: number): number {
  return (day - view.start) * view.scale;
}

export function dayAt(view: Viewport, x: number): number {
  return view.start + x / view.scale;
}

/** Zooms by `factor` keeping the day under `x` (the pointer) where it is. */
export function zoomAt(view: Viewport, factor: number, x: number): Viewport {
  const scale = clampScale(view.scale * factor);
  return { scale, start: dayAt(view, x) - x / scale };
}

/** Puts `day` in the middle of a view `width` wide. */
export function centerOn(view: Viewport, day: number, width: number): Viewport {
  return { ...view, start: day - width / 2 / view.scale };
}

/**
 * Frames the days `from`..`to` (both shown) with `left` and `right` pixels
 * around them (room for the last items' names on the right).
 */
export function frame(from: number, to: number, width: number, left = 48, right = left): Viewport {
  const span = Math.max(1, to - from + 1);
  const scale = clampScale(Math.max(1, width - left - right) / span);
  return { scale, start: from - left / scale };
}

/** The last day an item covers (its date's last day for an event). */
export function itemEnd(calendar: WorldCalendar, item: TimelineItem): number {
  return lastDay(calendar, fromDays(calendar, item.end ?? item.start), item.precision);
}

/** The days a timeline's items cover, or null when it has none. */
export function extent(
  calendar: WorldCalendar,
  items: readonly TimelineItem[],
): { from: number; to: number } | null {
  if (items.length === 0) return null;
  let from = Number.POSITIVE_INFINITY;
  let to = Number.NEGATIVE_INFINITY;
  for (const item of items) {
    from = Math.min(from, item.start);
    to = Math.max(to, itemEnd(calendar, item));
  }
  return { from, to };
}

/** The first day and the last day a timeline's bounds name (#623), each null when not set. */
export function boundDays(
  calendar: WorldCalendar,
  bounds: TimelineBounds | null | undefined,
): { from: number | null; to: number | null } {
  const from = bounds?.from ?? null;
  const to = bounds?.to ?? null;
  return {
    from: from ? from.days : null,
    to: to ? lastDay(calendar, fromDays(calendar, to.days), to.precision) : null,
  };
}

/** How many days a hundred years last: a timeline framed on one bound only shows that much. */
const century = (calendar: WorldCalendar) => 100 * yearLength(calendar);

/**
 * The days a timeline is framed on (« Tout voir », the opening view): its
 * bounds where they are set, its items' first and last days elsewhere; null
 * when it has neither.
 */
export function framed(
  calendar: WorldCalendar,
  timeline: { items: readonly TimelineItem[]; bounds?: TimelineBounds | null },
): { from: number; to: number } | null {
  const bounds = boundDays(calendar, timeline.bounds);
  const items = extent(calendar, timeline.items);
  let from = bounds.from ?? items?.from ?? null;
  let to = bounds.to ?? items?.to ?? null;
  if (from === null && to === null) return null;
  // One bound alone, its other side out of reach of the items: a century.
  if (from === null || (bounds.from === null && to !== null && from > to)) {
    from = (to ?? 0) - century(calendar) + 1;
  }
  if (to === null || to < from) to = from + century(calendar) - 1;
  return { from, to };
}

/** How far the view may go on each side (null: no end), or null when the timeline has no bounds. */
export type Reach = { from: number | null; to: number | null };

/**
 * A timeline's bounds widened to its items outside them, so that none is
 * ever out of reach; null without bounds (the view goes anywhere).
 */
export function reach(
  calendar: WorldCalendar,
  timeline: { items: readonly TimelineItem[]; bounds?: TimelineBounds | null },
): Reach | null {
  const bounds = boundDays(calendar, timeline.bounds);
  if (bounds.from === null && bounds.to === null) return null;
  const items = extent(calendar, timeline.items);
  return {
    from: bounds.from === null ? null : Math.min(bounds.from, items?.from ?? bounds.from),
    to: bounds.to === null ? null : Math.max(bounds.to, items?.to ?? bounds.to),
  };
}

/**
 * The view kept within `limits`, with `left` and `right` pixels of room
 * beyond them (those of « Tout voir »): it zooms out no further than the
 * whole, and pans no further than its ends.
 */
export function constrain(
  view: Viewport,
  width: number,
  limits: Reach | null,
  left = 48,
  right = left,
): Viewport {
  if (!limits || width <= 0) return view;
  let { scale, start } = view;
  if (limits.from !== null && limits.to !== null) {
    const span = Math.max(1, limits.to - limits.from + 1);
    const least = clampScale(Math.max(1, width - left - right) / span);
    if (scale < least) {
      // Zoomed out past the whole: it stays whole, around the same middle.
      const middle = start + width / 2 / scale;
      scale = least;
      start = middle - width / 2 / scale;
    }
  }
  const lowest = limits.from === null ? Number.NEGATIVE_INFINITY : limits.from - left / scale;
  const highest =
    limits.to === null ? Number.POSITIVE_INFINITY : limits.to + 1 + right / scale - width / scale;
  if (lowest > highest) start = (lowest + highest) / 2;
  else start = Math.min(Math.max(start, lowest), highest);
  return start === view.start && scale === view.scale ? view : { scale, start };
}

/** A tick of the graduation; a minor one (between labelled ticks) has no label. */
export type Tick = { day: number; label: string; major: boolean };

/** Steps of the graduation in years, the smallest first. */
const YEAR_STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
/** Steps in days within a month. */
const DAY_STEPS = [1, 2, 5, 10];
/** The narrowest gap between two labelled ticks, in pixels. */
const MIN_GAP = 84;
/** No graduation draws more ticks than this. */
const MAX_TICKS = 400;
/** Unlabelled ticks need this much room between them, in pixels: months in a year, then days. */
const MINOR_GAP = 8;
const MINOR_DAY = 6;

/** The unit the graduation counts in at this scale: also what a drag snaps to. */
export type TickUnit =
  | { kind: "year"; step: number }
  | { kind: "month" }
  | { kind: "day"; step: number };

export function tickUnit(calendar: WorldCalendar, scale: number): TickUnit {
  const months = Math.max(1, calendar.months.length);
  const shortestMonth = Math.min(...calendar.months.map((month) => month.days), 30);
  for (const step of DAY_STEPS) {
    if (step * scale >= MIN_GAP / 2 && step <= shortestMonth) return { kind: "day", step };
  }
  if ((yearLength(calendar) / months) * scale >= MIN_GAP) return { kind: "month" };
  const year = yearLength(calendar) * scale;
  for (const step of YEAR_STEPS) {
    if (step * year >= MIN_GAP) return { kind: "year", step };
  }
  // Beyond the list: powers of ten.
  let step = 10_000;
  while (step * year < MIN_GAP) step *= 10;
  return { kind: "year", step };
}

/** What a tick unit names, as a date precision. */
export function unitPrecision(unit: TickUnit): DatePrecision {
  return unit.kind === "day" ? "day" : unit.kind === "month" ? "month" : "year";
}

/** The graduation of the days `from`..`to`, in the world's calendar and words. */
export function ticks(
  calendar: WorldCalendar,
  view: Viewport,
  width: number,
  words: CalendarWords,
): Tick[] {
  const from = dayAt(view, 0);
  const to = dayAt(view, width);
  const unit = tickUnit(calendar, view.scale);
  const first = fromDays(calendar, Math.floor(from));
  const last = fromDays(calendar, Math.ceil(to));
  const result: Tick[] = [];
  const push = (tick: Tick) => {
    if (result.length < MAX_TICKS) result.push(tick);
  };
  if (unit.kind === "year") {
    const big = unit.step * 5;
    // Year by year, the months between them, when there is room (#630).
    const months =
      unit.step === 1 &&
      (yearLength(calendar) / Math.max(1, calendar.months.length)) * view.scale >= MINOR_GAP;
    for (
      let year = Math.floor(first.year / unit.step) * unit.step;
      year <= last.year;
      year += unit.step
    ) {
      const day = toDays(calendar, { year });
      push({ day, label: formatDate(calendar, day, "year", words), major: year % big === 0 });
      if (!months) continue;
      for (let month = 2; month <= calendar.months.length; month++) {
        const at = toDays(calendar, { year, month });
        if (at >= from - 1 && at <= to + 1) push({ day: at, label: "", major: false });
      }
    }
    return result;
  }
  // Days between the labelled ones, when there is room.
  const everyDay = view.scale >= MINOR_DAY;
  for (let year = first.year; year <= last.year; year++) {
    for (let month = 1; month <= calendar.months.length; month++) {
      const day = toDays(calendar, { year, month });
      const days = calendar.months[month - 1]?.days ?? 1;
      if (unit.kind === "month") {
        if (day + days < from || day > to) continue;
        push({
          day,
          label:
            month === 1
              ? formatDate(calendar, day, "month", words)
              : monthName(calendar, month, words),
          major: month === 1,
        });
        if (!everyDay) continue;
        for (let date = 2; date <= days; date++) {
          const at = day + date - 1;
          if (at >= from - 1 && at <= to + 1) push({ day: at, label: "", major: false });
        }
        continue;
      }
      if (day + days < from || day > to) continue;
      // Labelled: the 1st, then every `step` days (1, 5, 10, 15…).
      const shown = (date: number) => date === 1 || date % unit.step === 0;
      for (let date = 1; date <= days; date++) {
        const labelledDay = shown(date);
        if (!labelledDay && !everyDay) continue;
        const at = day + date - 1;
        if (at < from - 1 || at > to + 1) continue;
        push({
          day: at,
          label: !labelledDay
            ? ""
            : date === 1
              ? formatDate(calendar, at, "month", words)
              : String(date),
          major: date === 1,
        });
      }
    }
  }
  return result;
}

/**
 * What the graduation's ticks leave out at month and day zoom, written at
 * the left of the view (#630): the year, or the month and its year, of the
 * day in the middle of the view. Null when the ticks are years.
 */
export function context(
  calendar: WorldCalendar,
  view: Viewport,
  width: number,
  words: CalendarWords,
): string | null {
  const unit = tickUnit(calendar, view.scale);
  if (unit.kind === "year") return null;
  const day = Math.floor(dayAt(view, width / 2));
  return formatDate(calendar, day, unit.kind === "day" ? "month" : "year", words);
}

/** Roughly how wide a tick's label is drawn, in pixels. */
const labelWidth = (label: string) => label.length * 7 + 12;

/**
 * The ticks whose label can be written without running into another: the
 * major ones first, then the others in the gaps left. Labels start at their
 * tick (the track view's ruler) or are centred on it (the axis view).
 */
export function labelled(
  graduation: readonly Tick[],
  x: (day: number) => number,
  align: "start" | "center" = "start",
): Set<number> {
  const taken: { left: number; right: number }[] = [];
  const kept = new Set<number>();
  const order = [...graduation].sort((a, b) => Number(b.major) - Number(a.major));
  for (const tick of order) {
    // Minor ticks are never written.
    if (!tick.label) continue;
    const width = labelWidth(tick.label);
    const left = x(tick.day) - (align === "center" ? width / 2 : 0);
    const right = left + width;
    if (taken.some((span) => left < span.right && right > span.left)) continue;
    taken.push({ left, right });
    kept.add(tick.day);
  }
  return kept;
}

/** An era as a band behind the tracks: from its first day to the day before the next. */
export type EraBand = { era: Era; from: number; to: number | null };

export function eraBands(calendar: WorldCalendar): EraBand[] {
  const eras = [...calendar.eras].sort((a, b) => a.startYear - b.startYear);
  return eras.map((era, index) => {
    const next = eras[index + 1];
    return {
      era,
      from: toDays(calendar, { year: era.startYear }),
      to: next ? toDays(calendar, { year: next.startYear }) - 1 : null,
    };
  });
}

/**
 * Lanes of a track: items that would overlap on screen (their bar or their
 * label) go on separate lanes, the first free one in time order.
 */
export function lanes(
  items: readonly TimelineItem[],
  span: (item: TimelineItem) => { left: number; right: number },
): Map<string, number> {
  const ends: number[] = [];
  const result = new Map<string, number>();
  const sorted = [...items].sort((a, b) => a.start - b.start);
  for (const item of sorted) {
    const { left, right } = span(item);
    let lane = ends.findIndex((end) => end <= left);
    if (lane === -1) {
      lane = ends.length;
      ends.push(right);
    } else {
      ends[lane] = right;
    }
    result.set(item.id, lane);
  }
  return result;
}
