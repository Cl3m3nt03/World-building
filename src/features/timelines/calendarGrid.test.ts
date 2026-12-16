import { expect, test } from "vitest";
import type { TimelineItem, WorldCalendar } from "@/lib/bindings";
import { toDays, weekday } from "./calendar";
import {
  monthRows,
  monthSpan,
  moveFocus,
  openingDay,
  rowSegments,
  shortName,
  shownSpan,
  sortItems,
  stepPeriod,
  timelineSearch,
  weekStartOf,
} from "./calendarGrid";

/** Ten months of 36 days, a week of 6 days, the year 0 starting on its third day. */
const forge: WorldCalendar = {
  eras: [],
  months: [
    "Brume",
    "Givre",
    "Sève",
    "Floraison",
    "Zénith",
    "Moisson",
    "Braise",
    "Cendre",
    "Gel",
    "Nuit",
  ].map((name) => ({ name, days: 36 })),
  week: { days: ["Lunaire", "Forgeron", "Ventôse", "Marché", "Veille", "Sabbat"], dayZero: 2 },
};
const day = (year: number, month: number, date: number) =>
  toDays(forge, { year, month, day: date });

function item(id: string, start: number, end: number | null, precision: TimelineItem["precision"]) {
  return {
    id,
    trackId: "t",
    cardId: null,
    title: id,
    color: "amber",
    description: "",
    start,
    end,
    precision,
  } satisfies TimelineItem;
}

test("a month's rows: its first day in its weekday's column, empty cells around", () => {
  const rows = monthRows(forge, 0, 1);
  // The year 0 starts on the third weekday (dayZero 2): two empty cells first.
  expect(rows[0]).toEqual([null, null, 0, 1, 2, 3]);
  // 36 days + 2 empty cells = 38 cells: 7 rows, the last one cut.
  expect(rows).toHaveLength(7);
  expect(rows[6]).toEqual([34, 35, null, null, null, null]);
  // The next month carries on the week (36 is not a multiple of 6 + 2).
  expect(monthRows(forge, 0, 2)[0]).toEqual([null, null, 36, 37, 38, 39]);
  // Every day of the month is in its weekday's column.
  for (const row of monthRows(forge, 300, 7)) {
    row.forEach((cell, column) => {
      if (cell !== null) expect(weekday(forge, cell)).toBe(column);
    });
  }
});

test("months before the year 0 and a month shorter than a week", () => {
  const before = monthRows(forge, -3, 10);
  const span = monthSpan(forge, -3, 10);
  expect(before.flat().filter((cell) => cell !== null)).toHaveLength(36);
  expect(before.flat().find((cell) => cell !== null)).toBe(span.from);
  const tiny: WorldCalendar = { eras: [], months: [{ name: "", days: 3 }] };
  // The default week: Monday to Sunday, the year 0 on a Monday.
  expect(monthRows(tiny, 1, 1)).toEqual([[null, null, null, 3, 4, 5, null]]);
});

test("the spans of a month, a week and a year", () => {
  const at = day(300, 2, 10);
  expect(shownSpan(forge, "month", at)).toEqual(monthSpan(forge, 300, 2));
  const week = shownSpan(forge, "week", at);
  expect(week.to - week.from).toBe(5);
  expect(weekday(forge, week.from)).toBe(0);
  expect(week.from).toBe(weekStartOf(forge, at));
  expect(shownSpan(forge, "year", at)).toEqual({ from: day(300, 1, 1), to: day(301, 1, 1) - 1 });
});

test("previous and next: a month, a week or a year, the day kept when it can", () => {
  const at = day(300, 10, 20);
  expect(stepPeriod(forge, "month", at, 1)).toBe(day(301, 1, 20));
  expect(stepPeriod(forge, "month", day(301, 1, 20), -1)).toBe(at);
  expect(stepPeriod(forge, "week", at, -1)).toBe(at - 6);
  expect(stepPeriod(forge, "year", at, 1)).toBe(day(301, 10, 20));
  const uneven: WorldCalendar = {
    eras: [],
    months: [
      { name: "", days: 31 },
      { name: "", days: 28 },
    ],
  };
  // The 31st of a month goes to the last day of a shorter one.
  expect(stepPeriod(uneven, "month", toDays(uneven, { year: 0, month: 1, day: 31 }), 1)).toBe(
    toDays(uneven, { year: 0, month: 2, day: 28 }),
  );
});

test("the keys move the focused day", () => {
  const at = day(300, 2, 10);
  expect(moveFocus(forge, at, "ArrowRight")).toBe(at + 1);
  expect(moveFocus(forge, at, "ArrowUp")).toBe(at - 6);
  expect(weekday(forge, moveFocus(forge, at, "Home") ?? 0)).toBe(0);
  expect(weekday(forge, moveFocus(forge, at, "End") ?? 0)).toBe(5);
  expect(moveFocus(forge, at, "PageDown")).toBe(day(300, 3, 10));
  expect(moveFocus(forge, at, "a")).toBeNull();
});

test("items dated to the month or the year go to the bands, never on a day", () => {
  const span = monthSpan(forge, 300, 2);
  const sorted = sortItems(
    forge,
    [
      item("battle", day(300, 2, 5), null, "day"),
      item("siege", day(300, 1, 30), day(300, 2, 3), "day"),
      item("famine", day(300, 2, 1), null, "month"),
      item("winter", day(299, 1, 1), day(300, 1, 1), "year"),
      item("elsewhere", day(300, 3, 1), null, "day"),
      item("spring", day(300, 1, 1), day(300, 3, 1), "month"),
    ],
    span,
  );
  expect(sorted.days.map((each) => each.id)).toEqual(["siege", "battle"]);
  expect(sorted.months.map((each) => each.id)).toEqual(["spring", "famine"]);
  expect(sorted.years.map((each) => each.id)).toEqual(["winter"]);
});

test("a period is one bar per row, cut at the row's ends and at the month's", () => {
  const rows = monthRows(forge, 0, 1);
  const period = item("war", 3, 10, "day");
  const event = item("feast", 4, null, "day");
  const first = rowSegments(forge, [period, event], rows[0] ?? []);
  expect(first).toEqual([{ item: period, first: 5, last: 5, lane: 0, starts: true, ends: false }]);
  const second = rowSegments(forge, [period, event], rows[1] ?? []);
  // Days 4 to 9: the war covers the whole row, the feast on a second line.
  expect(second[0]).toMatchObject({ first: 0, last: 5, lane: 0, starts: false, ends: false });
  expect(second[1]).toMatchObject({ item: event, first: 0, last: 0, lane: 1 });
  const third = rowSegments(forge, [period], rows[2] ?? []);
  expect(third[0]).toMatchObject({ first: 0, last: 0, starts: false, ends: true });
  // A period running into the next month stops at the month's last cell.
  const cut = rowSegments(forge, [item("long", 30, 50, "day")], rows[6] ?? []);
  expect(cut[0]).toMatchObject({ first: 0, last: 1, ends: false });
});

test("lines are reused once free", () => {
  const segments = rowSegments(
    forge,
    [item("a", 0, 1, "day"), item("b", 1, 2, "day"), item("c", 3, null, "day")],
    [null, null, 0, 1, 2, 3],
  );
  expect(segments.map((segment) => segment.lane)).toEqual([0, 1, 0]);
});

test("where the calendar opens", () => {
  const items = [item("a", 900, null, "day"), item("b", 400, null, "year")];
  expect(openingDay(items, items[0] ?? null, 10)).toBe(900);
  expect(openingDay(items, null, 10)).toBe(10);
  expect(openingDay(items, null, null)).toBe(400);
  expect(openingDay([], null, null)).toBe(0);
});

test("short weekday names and the address", () => {
  expect(shortName("Forgeron")).toBe("For.");
  expect(shortName("Jeu")).toBe("Jeu");
  expect(timelineSearch({ view: "calendar", scale: "week", at: "-42", card: "c" })).toEqual({
    view: "calendar",
    scale: "week",
    at: -42,
    card: "c",
  });
  expect(timelineSearch({ view: "map", scale: "decade", at: "soon" })).toEqual({});
});
