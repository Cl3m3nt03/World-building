import { expect, test } from "vitest";
import type { TimelineItem, WorldCalendar } from "@/lib/bindings";
import { DEFAULT_CALENDAR, fromDays, toDays } from "./calendar";
import {
  dragItem,
  moveItem,
  refineItem,
  shiftDay,
  snapDay,
  stepOf,
  stretchItem,
  unitIndex,
  unitsMoved,
} from "./edit";

const uneven: WorldCalendar = {
  eras: [],
  months: [
    { name: "Long", days: 40 },
    { name: "Court", days: 10 },
  ],
};

function period(start: number, end: number | null): TimelineItem {
  return {
    id: "i",
    trackId: "t",
    cardId: null,
    title: "",
    color: "amber",
    description: "",
    start,
    end,
    precision: "day",
  };
}

test("Alt + arrows go by the visible unit, never finer than the date", () => {
  expect(stepOf("day", "year")).toBe("year");
  expect(stepOf("year", "day")).toBe("year");
  expect(stepOf("month", "day")).toBe("month");
});

test("moving by years or months keeps the month and the day", () => {
  const day = toDays(DEFAULT_CALENDAR, { year: 298, month: 3, day: 12 });
  expect(fromDays(DEFAULT_CALENDAR, shiftDay(DEFAULT_CALENDAR, day, "year", 1))).toEqual({
    year: 299,
    month: 3,
    day: 12,
  });
  expect(fromDays(DEFAULT_CALENDAR, shiftDay(DEFAULT_CALENDAR, day, "month", -3))).toEqual({
    year: 297,
    month: 12,
    day: 12,
  });
  // A day past a short month's end is kept to its last day.
  const long = toDays(uneven, { year: 5, month: 1, day: 35 });
  expect(fromDays(uneven, shiftDay(uneven, long, "month", 1))).toEqual({
    year: 5,
    month: 2,
    day: 10,
  });
});

test("an item moves whole; a period stretches without ending before it starts", () => {
  const item = period(100, 110);
  expect(moveItem(DEFAULT_CALENDAR, item, "day", 5)).toMatchObject({ start: 105, end: 115 });
  expect(moveItem(DEFAULT_CALENDAR, period(100, null), "day", -1)).toMatchObject({
    start: 99,
    end: null,
  });
  expect(stretchItem(DEFAULT_CALENDAR, item, "end", "day", 3)).toMatchObject({ end: 113 });
  expect(stretchItem(DEFAULT_CALENDAR, item, "end", "day", -20)).toBe(item);
  expect(stretchItem(DEFAULT_CALENDAR, item, "start", "day", 10)).toMatchObject({ start: 110 });
  expect(stretchItem(DEFAULT_CALENDAR, item, "start", "day", 11)).toBe(item);
});

test("pixels make whole units of the calendar, and a new item lands at its unit's start", () => {
  // From the middle of the unit: half a unit either way.
  expect(unitsMoved(DEFAULT_CALENDAR, 0, 100, 1 / 36, "year")).toBe(10);
  expect(unitsMoved(DEFAULT_CALENDAR, 0, 44, 1, "month")).toBe(1);
  expect(unitsMoved(DEFAULT_CALENDAR, 0, 14, 1, "month")).toBe(0);
  expect(unitsMoved(DEFAULT_CALENDAR, 10, -0.6, 1, "day")).toBe(-1);
  const day = toDays(DEFAULT_CALENDAR, { year: 3, month: 4, day: 20 });
  expect(snapDay(DEFAULT_CALENDAR, day + 0.6, "year")).toBe(toDays(DEFAULT_CALENDAR, { year: 3 }));
  expect(snapDay(DEFAULT_CALENDAR, day, "month")).toBe(
    toDays(DEFAULT_CALENDAR, { year: 3, month: 4 }),
  );
});

/** Ten months of 36 days, as in a world of the tester's (#589). */
const tenMonths: WorldCalendar = {
  eras: [],
  months: Array.from({ length: 10 }, (_, index) => ({ name: `Lune ${index + 1}`, days: 36 })),
};

test("months are counted on the calendar, uneven ones each their own (#630)", () => {
  // « Long » (40 days) then « Court » (10): a year of 50 days.
  expect(unitIndex(uneven, 39, "month")).toBe(0);
  expect(unitIndex(uneven, 40, "month")).toBe(1);
  expect(unitIndex(uneven, 50, "month")).toBe(2);
  // From the middle of « Court » (day 45), 6 days on is the next year's « Long »:
  // an average month (25 days) would round that to no move at all.
  expect(unitsMoved(uneven, 40, 6, 1, "month")).toBe(1);
  // From the middle of « Long » (day 20), 19 days on is still « Long ».
  expect(unitsMoved(uneven, 0, 19, 1, "month")).toBe(0);
  expect(unitsMoved(uneven, 0, 21, 1, "month")).toBe(1);
  expect(unitsMoved(tenMonths, 0, 36 * 3, 1, "month")).toBe(3);
});

test("a less precise item becomes as precise as the visible unit, keeping its span (#630)", () => {
  const year = (start: number, end: number | null): TimelineItem => ({
    ...period(start, end),
    precision: "year",
  });
  // « 300 » to « 302 »: from the first day of 300 to the last of 302.
  const reign = year(300 * 360, 302 * 360);
  expect(refineItem(tenMonths, reign, "day")).toMatchObject({
    precision: "day",
    start: 300 * 360,
    end: 303 * 360 - 1,
  });
  expect(refineItem(tenMonths, reign, "month")).toMatchObject({
    precision: "month",
    end: 302 * 360 + 9 * 36,
  });
  // Already as precise: unchanged.
  expect(refineItem(tenMonths, reign, "year")).toBe(reign);
  const day = period(5, null);
  expect(refineItem(tenMonths, day, "month")).toBe(day);
});

test("a drag at day zoom places a year's item on the day under the pointer (#630)", () => {
  const founding = { ...period(300 * 360, null), precision: "year" as const };
  // 40 days to the right at 10 px a day: 400 px.
  const moved = dragItem(tenMonths, founding, "move", "day", 400, 10);
  expect(moved).toMatchObject({ precision: "day", start: 300 * 360 + 40, end: null });
  expect(fromDays(tenMonths, moved.start)).toEqual({ year: 300, month: 2, day: 5 });
  // Not a whole day: nothing changes, not even the precision.
  expect(dragItem(tenMonths, founding, "move", "day", 3, 10)).toBe(founding);
  // A year's item at year zoom moves by years, as before.
  expect(dragItem(tenMonths, founding, "move", "year", 2 * 360 * 0.1, 0.1)).toMatchObject({
    precision: "year",
    start: 302 * 360,
  });
  // A day's item at year zoom keeps its day (and its precision).
  const day = period(300 * 360 + 40, null);
  expect(dragItem(tenMonths, day, "move", "year", 360, 1)).toMatchObject({
    precision: "day",
    start: 301 * 360 + 40,
  });
});

test("a period's edge dragged at month zoom stretches it by calendar months (#630)", () => {
  const reign = { ...period(300 * 360, 302 * 360), precision: "year" as const };
  // Its end edge, two months (72 days) further at 2 px a day.
  const longer = dragItem(tenMonths, reign, "end", "month", 144, 2);
  expect(longer).toMatchObject({ precision: "month", start: 300 * 360, end: 303 * 360 + 36 });
  // Its start edge past its end: refused, unchanged.
  expect(dragItem(tenMonths, reign, "start", "month", 360 * 2 * 4, 2)).toBe(reign);
});
