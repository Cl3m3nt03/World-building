import { expect, test } from "vitest";
import type { WorldCalendar } from "@/lib/bindings";
import {
  type CalendarWords,
  DEFAULT_CALENDAR,
  dayZeroFor,
  eraYear,
  formatDate,
  fromDays,
  fromEraYear,
  lastDay,
  resizeWeek,
  toDays,
  type WeekWords,
  weekday,
  weekdayName,
  weekLength,
  writtenWeek,
  yearLength,
} from "./calendar";

const words: CalendarWords = {
  month: (n) => (n === 1 ? "1er mois" : `${n}e mois`),
  day: (day, month, year, named) =>
    named ? `${day} ${month} ${year}` : `${day} du ${month} ${year}`,
  monthYear: (month, year) => `${month} ${year}`,
};

const westeros: WorldCalendar = {
  eras: [
    { name: "Après la Conquête", abbreviation: "DC", startYear: 0 },
    { name: "Avant la Conquête", abbreviation: "AC", startYear: -12000, backwards: true },
  ],
  months: Array.from({ length: 12 }, () => ({ name: "", days: 30 })),
};

test("days count from the year 0, and back", () => {
  expect(yearLength(DEFAULT_CALENDAR)).toBe(360);
  expect(toDays(DEFAULT_CALENDAR, { year: 0 })).toBe(0);
  expect(toDays(DEFAULT_CALENDAR, { year: 298, month: 3, day: 12 })).toBe(298 * 360 + 60 + 11);
  expect(fromDays(DEFAULT_CALENDAR, 298 * 360 + 71)).toEqual({ year: 298, month: 3, day: 12 });
  // Before the year 0.
  expect(fromDays(DEFAULT_CALENDAR, -1)).toEqual({ year: -1, month: 12, day: 30 });
  expect(toDays(DEFAULT_CALENDAR, { year: -1, month: 12, day: 30 })).toBe(-1);
});

test("the last day of a year or a month", () => {
  expect(lastDay(DEFAULT_CALENDAR, { year: 1 }, "year")).toBe(719);
  expect(lastDay(DEFAULT_CALENDAR, { year: 1, month: 2 }, "month")).toBe(360 + 59);
});

test("eras count up, or down to the next era", () => {
  expect(eraYear(westeros, 298)).toMatchObject({ year: 298, era: { abbreviation: "DC" } });
  expect(eraYear(westeros, -2)).toMatchObject({ year: 2, era: { abbreviation: "AC" } });
  expect(fromEraYear(westeros, westeros.eras[1] ?? null, 2)).toBe(-2);
  expect(fromEraYear(westeros, westeros.eras[0] ?? null, 298)).toBe(298);
  expect(eraYear(DEFAULT_CALENDAR, 5)).toEqual({ era: null, year: 5 });
});

test("a date is written in the calendar's words", () => {
  const day = toDays(westeros, { year: 298, month: 3, day: 12 });
  expect(formatDate(westeros, day, "day", words)).toBe("12 du 3e mois 298 DC");
  expect(formatDate(westeros, day, "month", words)).toBe("3e mois 298 DC");
  expect(formatDate(westeros, day, "year", words)).toBe("298 DC");
  const named = {
    ...westeros,
    months: [{ name: "Lune de feu", days: 30 }, ...westeros.months.slice(1)],
  };
  expect(formatDate(named, toDays(named, { year: -2 }), "month", words)).toBe("Lune de feu 2 AC");
});

const weekWords: WeekWords = {
  weekday: (index) =>
    ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"][index] ?? "?",
  weekdayNumber: (number) => `Jour ${number}`,
};

const forge: WorldCalendar = {
  eras: [],
  months: [
    { name: "Brume", days: 36 },
    { name: "Givre", days: 36 },
  ],
  week: { days: ["Lunaire", "", "Forgeron", "Ventôse", "Sabbat"], dayZero: 2 },
};

test("without a week, the year 0 starts a Monday-to-Sunday week", () => {
  expect(weekLength(DEFAULT_CALENDAR)).toBe(7);
  expect(weekday(DEFAULT_CALENDAR, 0)).toBe(0);
  expect(weekday(DEFAULT_CALENDAR, 6)).toBe(6);
  expect(weekday(DEFAULT_CALENDAR, 7)).toBe(0);
  expect(weekdayName(DEFAULT_CALENDAR, weekday(DEFAULT_CALENDAR, 3), weekWords)).toBe("Jeudi");
});

test("the week runs on across months, years and the year 0", () => {
  expect(weekLength(forge)).toBe(5);
  // The first day of the year 0 is the third weekday (dayZero 2).
  expect(weekday(forge, 0)).toBe(2);
  // A month of 36 days is not a whole number of weeks: the next one goes on.
  expect(weekday(forge, toDays(forge, { year: 0, month: 2, day: 1 }))).toBe((36 + 2) % 5);
  expect(weekday(forge, toDays(forge, { year: 1 }))).toBe((72 + 2) % 5);
  // Before the year 0: Euclidean modulo, never negative.
  expect(weekday(forge, -1)).toBe(1);
  expect(weekday(forge, -3)).toBe(4);
  expect(weekday(forge, -1000)).toBe(2);
  for (let day = -20; day < 20; day++) {
    expect(weekday(forge, day + 1)).toBe((weekday(forge, day) + 1) % 5);
  }
});

test("a weekday without a name is « Jour N »", () => {
  expect(weekdayName(forge, 0, weekWords)).toBe("Lunaire");
  expect(weekdayName(forge, 1, weekWords)).toBe("Jour 2");
  expect(weekdayName({ ...forge, week: null }, 1, weekWords)).toBe("Mardi");
});

test("the anchor: a date falls on the weekday chosen for it", () => {
  const date = toDays(forge, { year: 300, month: 1, day: 1 });
  for (let index = 0; index < 5; index++) {
    const dayZero = dayZeroFor(date, index, 5);
    expect(dayZero).toBeGreaterThanOrEqual(0);
    expect(dayZero).toBeLessThan(5);
    expect(weekday({ ...forge, week: { days: forge.week?.days ?? [], dayZero } }, date)).toBe(
      index,
    );
  }
  // Monday to Sunday by default: eight days before the year 0 is a Sunday.
  expect(weekday(DEFAULT_CALENDAR, -8)).toBe(6);
});

test("the default week is written in the app's language once set", () => {
  expect(writtenWeek(DEFAULT_CALENDAR, weekWords)).toEqual({
    days: ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"],
    dayZero: 0,
  });
  expect(writtenWeek(forge, weekWords)).toBe(forge.week);
});

test("resizing the week keeps the names and the reference's weekday when it can", () => {
  const week = forge.week as NonNullable<WorldCalendar["week"]>;
  const reference = toDays(forge, { year: 300, month: 1, day: 1 });
  const before = weekday(forge, reference);
  const longer = resizeWeek(week, 8, reference);
  expect(longer.days).toEqual([...week.days, "", "", ""]);
  expect(weekday({ ...forge, week: longer }, reference)).toBe(before);
  const shorter = resizeWeek(week, 2, reference);
  expect(shorter.days).toEqual(["Lunaire", ""]);
  expect(shorter.dayZero).toBeLessThan(2);
  // No date moves: the same day, only its weekday's name changes.
  expect(toDays({ ...forge, week: shorter }, { year: 300, month: 1, day: 1 })).toBe(reference);
});
