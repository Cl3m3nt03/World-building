import type { TimelineItem, WorldCalendar } from "@/lib/bindings";
import { fromDays, toDays, weekday, weekLength } from "./calendar";
import { itemEnd } from "./scale";

/**
 * The calendar view of a timeline (ADR 0022): a month, a week or a year of
 * the world's calendar, drawn from the calendar and the timeline's items
 * alone. Days are counted from the year 0, as everywhere else.
 */

export type CalendarScale = "month" | "week" | "year";

/** A span of days, both ends included. */
export type Span = { from: number; to: number };

/** The days of a month (from 1) of a year. */
export function monthSpan(calendar: WorldCalendar, year: number, month: number): Span {
  const from = toDays(calendar, { year, month, day: 1 });
  return { from, to: from + (calendar.months[month - 1]?.days ?? 1) - 1 };
}

/** The days of a year. */
export function yearSpan(calendar: WorldCalendar, year: number): Span {
  return { from: toDays(calendar, { year }), to: toDays(calendar, { year: year + 1 }) - 1 };
}

/** The first day of the week holding `day`. */
export function weekStartOf(calendar: WorldCalendar, day: number): number {
  return day - weekday(calendar, day);
}

/**
 * The weeks of a month, one row each of `weekLength` cells: the month's
 * days, and `null` for the cells before its first day and after its last.
 * The week runs on: the first day falls in its own weekday's column.
 */
export function monthRows(
  calendar: WorldCalendar,
  year: number,
  month: number,
): (number | null)[][] {
  const { from, to } = monthSpan(calendar, year, month);
  const length = weekLength(calendar);
  const rows: (number | null)[][] = [];
  for (let start = weekStartOf(calendar, from); start <= to; start += length) {
    rows.push(
      Array.from({ length }, (_, index) => {
        const day = start + index;
        return day >= from && day <= to ? day : null;
      }),
    );
  }
  return rows;
}

/** The days a scale shows around `at`. */
export function shownSpan(calendar: WorldCalendar, scale: CalendarScale, at: number): Span {
  const date = fromDays(calendar, at);
  if (scale === "year") return yearSpan(calendar, date.year);
  if (scale === "month") return monthSpan(calendar, date.year, date.month);
  const from = weekStartOf(calendar, at);
  return { from, to: from + weekLength(calendar) - 1 };
}

/**
 * The day `at` goes to with « previous » (-1) or « next » (1): the same
 * day of the next month or year (the last one when that is shorter), or a
 * week later.
 */
export function stepPeriod(
  calendar: WorldCalendar,
  scale: CalendarScale,
  at: number,
  by: -1 | 1,
): number {
  if (scale === "week") return at + by * weekLength(calendar);
  const date = fromDays(calendar, at);
  if (scale === "year") return toDays(calendar, { ...date, year: date.year + by });
  const count = calendar.months.length;
  const index = date.month - 1 + by;
  const year = date.year + Math.floor(index / count);
  const month = (((index % count) + count) % count) + 1;
  // `toDays` keeps the day inside the shorter month.
  return toDays(calendar, { year, month, day: date.day });
}

/** Where a key moves the focused day in the grid; null for other keys. */
export function moveFocus(calendar: WorldCalendar, at: number, key: string): number | null {
  const length = weekLength(calendar);
  switch (key) {
    case "ArrowLeft":
      return at - 1;
    case "ArrowRight":
      return at + 1;
    case "ArrowUp":
      return at - length;
    case "ArrowDown":
      return at + length;
    case "Home":
      return weekStartOf(calendar, at);
    case "End":
      return weekStartOf(calendar, at) + length - 1;
    case "PageUp":
      return stepPeriod(calendar, "month", at, -1);
    case "PageDown":
      return stepPeriod(calendar, "month", at, 1);
    default:
      return null;
  }
}

/** The days an item covers, its last one included. */
export function itemSpan(calendar: WorldCalendar, item: TimelineItem): Span {
  return { from: item.start, to: Math.max(item.start, itemEnd(calendar, item)) };
}

function overlaps(a: Span, b: Span): boolean {
  return a.from <= b.to && a.to >= b.from;
}

/**
 * The items of a span, by how they are drawn: those dated to the day go in
 * the days' cells, those dated to the month or the year in the « Tout le
 * mois » and « Toute l'année » bands; never on a day the author did not
 * give.
 */
export function sortItems(
  calendar: WorldCalendar,
  items: readonly TimelineItem[],
  span: Span,
): { days: TimelineItem[]; months: TimelineItem[]; years: TimelineItem[] } {
  const days: TimelineItem[] = [];
  const months: TimelineItem[] = [];
  const years: TimelineItem[] = [];
  // By start, the longer first, then by name: the same order at each opening.
  const ordered = [...items].sort(
    (a, b) =>
      a.start - b.start ||
      itemEnd(calendar, b) - itemEnd(calendar, a) ||
      a.title.localeCompare(b.title) ||
      a.id.localeCompare(b.id),
  );
  for (const item of ordered) {
    if (!overlaps(itemSpan(calendar, item), span)) continue;
    if (item.precision === "day") days.push(item);
    else if (item.precision === "month") months.push(item);
    else years.push(item);
  }
  return { days, months, years };
}

/** A piece of an item dated to the day, in a row of the grid. */
export type Segment = {
  item: TimelineItem;
  /** Its first and last column in the row (from 0). */
  first: number;
  last: number;
  /** Its line in the row, from 0. */
  lane: number;
  /** Whether the item starts or ends in this row (else the bar is cut). */
  starts: boolean;
  ends: boolean;
};

/**
 * The pieces of the day-dated items in a row of cells (`null` cells are
 * outside the month: a period is cut there), each on the first free line.
 */
export function rowSegments(
  calendar: WorldCalendar,
  items: readonly TimelineItem[],
  cells: readonly (number | null)[],
): Segment[] {
  const shown = cells.flatMap((day, column) => (day === null ? [] : [{ day, column }]));
  const first = shown[0];
  const last = shown[shown.length - 1];
  if (!first || !last) return [];
  const segments: Segment[] = [];
  // The last column taken on each line.
  const lines: number[] = [];
  for (const item of items) {
    const span = itemSpan(calendar, item);
    if (!overlaps(span, { from: first.day, to: last.day })) continue;
    const from = Math.max(span.from, first.day);
    const to = Math.min(span.to, last.day);
    const start = first.column + (from - first.day);
    const end = first.column + (to - first.day);
    let lane = lines.findIndex((taken) => taken < start);
    if (lane === -1) lane = lines.length;
    lines[lane] = end;
    segments.push({
      item,
      first: start,
      last: end,
      lane,
      starts: span.from >= first.day,
      ends: span.to <= last.day,
    });
  }
  return segments;
}

/** The days covered by day-dated items, with how many items each. */
export function dayCounts(
  calendar: WorldCalendar,
  items: readonly TimelineItem[],
  span: Span,
): Map<number, number> {
  const counts = new Map<number, number>();
  for (const item of items) {
    if (item.precision !== "day") continue;
    const covered = itemSpan(calendar, item);
    const from = Math.max(covered.from, span.from);
    const to = Math.min(covered.to, span.to);
    for (let day = from; day <= to; day++) counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return counts;
}

/** A weekday's short name for a column: its first three letters. */
export function shortName(name: string): string {
  const letters = Array.from(name);
  return letters.length <= 4 ? name : `${letters.slice(0, 3).join("")}.`;
}

/**
 * Where the calendar opens (ADR 0022): on the selected item, else the
 * timeline's earliest date, else its first item, else the year 0.
 */
export function openingDay(
  items: readonly TimelineItem[],
  selected: TimelineItem | null,
  earliest: number | null,
): number {
  if (selected) return selected.start;
  if (earliest !== null) return earliest;
  if (items.length > 0) return Math.min(...items.map((item) => item.start));
  return 0;
}

/** What the address of a timeline keeps (ADR 0022): `?view=calendar&scale=month&at=<days>`. */
export type TimelineSearch = {
  /** A card whose item the timeline opens on (« Cité dans »). */
  card?: string;
  view?: "calendar";
  scale?: CalendarScale;
  at?: number;
};

/** Reads a timeline's address tolerantly: what is not understood is left out. */
export function timelineSearch(search: Record<string, unknown>): TimelineSearch {
  const read: TimelineSearch = {};
  if (typeof search.card === "string" && search.card !== "") read.card = search.card;
  if (search.view === "calendar") read.view = "calendar";
  if (search.scale === "month" || search.scale === "week" || search.scale === "year") {
    read.scale = search.scale;
  }
  const at = typeof search.at === "string" ? Number(search.at) : search.at;
  if (typeof at === "number" && Number.isSafeInteger(at)) read.at = at;
  return read;
}
