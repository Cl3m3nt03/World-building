import type { DatePrecision, TimelineItem, WorldCalendar } from "@/lib/bindings";
import { fromDays, lastDay, toDays } from "./calendar";

/**
 * Editing a timeline's items (docs/features/09-frise.md, 11.4): moves and
 * stretches go by whole units of the world's calendar (years, months or
 * days), so a date keeps its month and day when it moves by years. An item
 * less precise than the visible unit becomes that precise as it moves
 * (#630), so it can be placed on a day by zooming in.
 */

const RANK: Record<DatePrecision, number> = { year: 0, month: 1, day: 2 };

/**
 * The unit Alt + an arrow moves an item by: the visible one, never finer
 * than the item's date (its date fields make it more precise).
 */
export function stepOf(visible: DatePrecision, precision: DatePrecision): DatePrecision {
  return RANK[visible] < RANK[precision] ? visible : precision;
}

/** `day` moved by `count` units (a day of month past the month's end is kept to its last day). */
export function shiftDay(
  calendar: WorldCalendar,
  day: number,
  unit: DatePrecision,
  count: number,
): number {
  if (count === 0) return day;
  if (unit === "day") return day + count;
  const date = fromDays(calendar, day);
  if (unit === "year") return toDays(calendar, { ...date, year: date.year + count });
  const months = Math.max(1, calendar.months.length);
  const index = date.year * months + (date.month - 1) + count;
  const year = Math.floor(index / months);
  return toDays(calendar, { year, month: index - year * months + 1, day: date.day });
}

/** The item moved by `count` units, both its dates. */
export function moveItem(
  calendar: WorldCalendar,
  item: TimelineItem,
  unit: DatePrecision,
  count: number,
): TimelineItem {
  return {
    ...item,
    start: shiftDay(calendar, item.start, unit, count),
    end: item.end === null ? null : shiftDay(calendar, item.end, unit, count),
  };
}

/**
 * A period stretched at one end by `count` units; it keeps at least its
 * own length of one unit (an end never comes before the start).
 */
export function stretchItem(
  calendar: WorldCalendar,
  item: TimelineItem,
  edge: "start" | "end",
  unit: DatePrecision,
  count: number,
): TimelineItem {
  if (item.end === null) return item;
  if (edge === "start") {
    const start = shiftDay(calendar, item.start, unit, count);
    return start > item.end ? item : { ...item, start };
  }
  const end = shiftDay(calendar, item.end, unit, count);
  return end < item.start ? item : { ...item, end };
}

/** The rank of the unit holding `day`: its year, its month counted from the year 0, or the day. */
export function unitIndex(calendar: WorldCalendar, day: number, unit: DatePrecision): number {
  if (unit === "day") return Math.floor(day);
  const date = fromDays(calendar, Math.floor(day));
  if (unit === "year") return date.year;
  return date.year * Math.max(1, calendar.months.length) + date.month - 1;
}

/**
 * How many whole units a date moves when dragged `pixels` at `scale` pixels
 * a day: from the unit holding it to the unit under its middle once moved,
 * counted on the calendar (months of uneven lengths are each their own).
 */
export function unitsMoved(
  calendar: WorldCalendar,
  day: number,
  pixels: number,
  scale: number,
  unit: DatePrecision,
): number {
  const first = snapDay(calendar, day, unit);
  const last = lastDay(calendar, fromDays(calendar, first), unit);
  const middle = (first + last + 1) / 2;
  return unitIndex(calendar, middle + pixels / scale, unit) - unitIndex(calendar, middle, unit);
}

/**
 * The item made as precise as `unit` (unchanged when it already is): its
 * start stays, its end becomes the start of the last `unit` it covered, so
 * a period keeps its span.
 */
export function refineItem(
  calendar: WorldCalendar,
  item: TimelineItem,
  unit: DatePrecision,
): TimelineItem {
  if (RANK[unit] <= RANK[item.precision]) return item;
  const end =
    item.end === null
      ? null
      : snapDay(calendar, lastDay(calendar, fromDays(calendar, item.end), item.precision), unit);
  return { ...item, precision: unit, end };
}

/**
 * The item moved (or stretched by an edge) by `count` units of the visible
 * unit: a drag, or Alt + an arrow. An item less precise than that unit
 * becomes as precise; nothing changes for no move, nor for a stretch that
 * would end a period before it starts.
 */
export function shiftItem(
  calendar: WorldCalendar,
  item: TimelineItem,
  edge: "move" | "start" | "end",
  visible: DatePrecision,
  count: number,
): TimelineItem {
  if (count === 0) return item;
  const refined = refineItem(calendar, item, visible);
  if (edge === "move") return moveItem(calendar, refined, visible, count);
  const stretched = stretchItem(calendar, refined, edge, visible, count);
  return stretched === refined ? item : stretched;
}

/**
 * The item dragged `pixels` at `scale` by `edge`: the units are counted
 * from the date the pointer holds (the start, or the end for its edge).
 */
export function dragItem(
  calendar: WorldCalendar,
  item: TimelineItem,
  edge: "move" | "start" | "end",
  visible: DatePrecision,
  pixels: number,
  scale: number,
): TimelineItem {
  const refined = refineItem(calendar, item, visible);
  const held = edge === "end" && refined.end !== null ? refined.end : refined.start;
  return shiftItem(
    calendar,
    item,
    edge,
    visible,
    unitsMoved(calendar, held, pixels, scale, visible),
  );
}

/** The first day of the unit holding `day` (where a new item lands). */
export function snapDay(calendar: WorldCalendar, day: number, unit: DatePrecision): number {
  const date = fromDays(calendar, Math.floor(day));
  if (unit === "year") return toDays(calendar, { year: date.year });
  if (unit === "month") return toDays(calendar, { year: date.year, month: date.month });
  return toDays(calendar, date);
}
