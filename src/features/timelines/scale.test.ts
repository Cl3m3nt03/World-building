import { expect, test } from "vitest";
import type { TimelineItem, WorldCalendar } from "@/lib/bindings";
import { type CalendarWords, DEFAULT_CALENDAR, toDays } from "./calendar";
import {
  boundDays,
  centerOn,
  constrain,
  context,
  dayAt,
  eraBands,
  extent,
  frame,
  framed,
  labelled,
  lanes,
  MAX_SCALE,
  reach,
  ticks,
  tickUnit,
  xOf,
  zoomAt,
} from "./scale";

const words: CalendarWords = {
  month: (n) => (n === 1 ? "1er mois" : `${n}e mois`),
  day: (day, month, year) => `${day} du ${month} ${year}`,
  monthYear: (month, year) => `${month} ${year}`,
};

const westeros: WorldCalendar = {
  eras: [
    { name: "Après la Conquête", abbreviation: "DC", startYear: 0 },
    { name: "Avant la Conquête", abbreviation: "AC", startYear: -12000, backwards: true },
  ],
  months: DEFAULT_CALENDAR.months,
};

function item(start: number, end: number | null = null, id = String(start)): TimelineItem {
  return {
    id,
    trackId: "t",
    cardId: null,
    title: id,
    color: "amber",
    description: "",
    start,
    end,
    precision: "year",
  };
}

test("zooming keeps the day under the pointer where it is", () => {
  const view = { start: 1000, scale: 0.5 };
  const under = dayAt(view, 300);
  for (const factor of [2, 0.1, 37]) {
    const zoomed = zoomAt(view, factor, 300);
    expect(dayAt(zoomed, 300)).toBeCloseTo(under, 6);
  }
  // The scale stops at its bounds, the pointer still holds.
  const most = zoomAt(view, 1e9, 300);
  expect(most.scale).toBe(MAX_SCALE);
  expect(dayAt(most, 300)).toBeCloseTo(under, 6);
});

test("fitting frames the days, centring puts one in the middle", () => {
  const view = frame(0, 999, 1100, 50);
  expect(xOf(view, 0)).toBeCloseTo(50);
  expect(xOf(view, 1000)).toBeCloseTo(1050);
  expect(xOf(centerOn(view, 500, 1100), 500)).toBeCloseTo(550);
});

test("the graduation goes from centuries to days as one zooms in", () => {
  const year = 360;
  expect(tickUnit(DEFAULT_CALENDAR, 1 / year)).toMatchObject({ kind: "year", step: 100 });
  expect(tickUnit(DEFAULT_CALENDAR, 10 / year)).toMatchObject({ kind: "year", step: 10 });
  expect(tickUnit(DEFAULT_CALENDAR, 200 / year)).toMatchObject({ kind: "year", step: 1 });
  expect(tickUnit(DEFAULT_CALENDAR, 3)).toMatchObject({ kind: "month" });
  expect(tickUnit(DEFAULT_CALENDAR, 50)).toMatchObject({ kind: "day", step: 1 });
  // Far out, powers of ten.
  expect(tickUnit(DEFAULT_CALENDAR, 1e-6)).toMatchObject({ kind: "year", step: 1_000_000 });
});

test("ticks are written in the world's calendar", () => {
  const years = ticks(westeros, { start: toDays(westeros, { year: -3 }), scale: 0.5 }, 2000, words);
  expect(years.map((tick) => tick.label)).toContain("1 AC");
  expect(years.map((tick) => tick.label)).toContain("0 DC");
  expect(years.map((tick) => tick.label)).toContain("2 DC");

  const months = ticks(westeros, { start: toDays(westeros, { year: 298 }), scale: 4 }, 500, words);
  expect(months.slice(0, 3).map((tick) => tick.label)).toEqual([
    "1er mois 298 DC",
    "2e mois",
    "3e mois",
  ]);
  expect(months[0]?.major).toBe(true);

  const days = ticks(westeros, { start: toDays(westeros, { year: 298 }), scale: 60 }, 300, words);
  expect(days.slice(0, 6).map((tick) => tick.label)).toEqual([
    "1er mois 298 DC",
    "2",
    "3",
    "4",
    "5",
    "6",
  ]);
});

test("eras are bands up to the next era", () => {
  const bands = eraBands(westeros);
  expect(bands.map((band) => band.era.abbreviation)).toEqual(["AC", "DC"]);
  expect(bands[0]?.to).toBe(-1);
  expect(bands[1]).toMatchObject({ from: 0, to: null });
});

test("the extent covers whole years of year-precise items", () => {
  expect(extent(DEFAULT_CALENDAR, [])).toBeNull();
  expect(extent(DEFAULT_CALENDAR, [item(360), item(0, 720)])).toEqual({ from: 0, to: 1079 });
});

test("items that would overlap go on separate lanes", () => {
  const span = (each: TimelineItem) => ({ left: each.start, right: (each.end ?? each.start) + 10 });
  const result = lanes([item(0, 50, "a"), item(20, null, "b"), item(70, null, "c")], span);
  expect(Object.fromEntries(result)).toEqual({ a: 0, b: 1, c: 0 });
});

test("tick labels never run into each other, the major ones win", () => {
  const graduation = [
    { day: 0, label: "1er mois 298 DC", major: true },
    { day: 1, label: "2", major: false },
    { day: 2, label: "3", major: false },
    { day: 20, label: "21", major: false },
  ];
  // Ten pixels a day: the month's name covers the next days.
  expect([...labelled(graduation, (day) => day * 10)].sort((a, b) => a - b)).toEqual([0, 20]);
  // Centred on their ticks (the axis view), labels reach back as far as forward (#630):
  // « 1er mois 298 DC » (117 px) runs into « 5 » 4 days (40 px) before it,
  // and no longer into « 15 » after it.
  const centred = [
    { day: 0, label: "5", major: false },
    { day: 4, label: "1er mois 298 DC", major: true },
    { day: 14, label: "15", major: false },
  ];
  expect([...labelled(centred, (day) => day * 10)].sort((a, b) => a - b)).toEqual([0, 4]);
  expect([...labelled(centred, (day) => day * 10, "center")].sort((a, b) => a - b)).toEqual([
    4, 14,
  ]);
});

/** Ten named months of 36 days, two eras: a world of the tester's (#589). */
const tenMonths: WorldCalendar = {
  eras: [{ name: "Âge de l'Aube", abbreviation: "AdA", startYear: 0 }],
  months: [
    "Givre",
    "Brume",
    "Sève",
    "Fleur",
    "Soleil",
    "Moisson",
    "Braise",
    "Cendre",
    "Ombre",
    "Nuit",
  ].map((name) => ({ name, days: 36 })),
};

test("each zoom level of the graduation follows the world's calendar (#630)", () => {
  const year = 360;
  const at = (scale: number, width = 1000) =>
    ticks(tenMonths, { start: toDays(tenMonths, { year: 303 }), scale }, width, words);
  // A year 200 px wide: the years, and the months between them, unlabelled.
  const years = at(200 / year);
  expect(
    years
      .filter((tick) => tick.label)
      .map((tick) => tick.label)
      .slice(0, 3),
  ).toEqual(["303 AdA", "304 AdA", "305 AdA"]);
  const minor = years.filter((tick) => !tick.label).map((tick) => tick.day);
  expect(minor.slice(0, 9)).toEqual(
    Array.from({ length: 9 }, (_, index) => 303 * year + (index + 1) * 36),
  );
  // Months, by name, with their year on the first.
  const months = at(3);
  expect(months.slice(0, 2).map((tick) => tick.label)).toEqual(["Givre 303 AdA", "Brume"]);
  // Days every 5 (a month of 36 days ends with 35, not 30), and every day between them.
  const days = at(12);
  const labels = days.filter((tick) => tick.label).map((tick) => tick.label);
  expect(labels.slice(0, 9)).toEqual([
    "Givre 303 AdA",
    "5",
    "10",
    "15",
    "20",
    "25",
    "30",
    "35",
    "Brume 303 AdA",
  ]);
  expect(days.slice(0, 37).map((tick) => tick.day)).toEqual(
    Array.from({ length: 37 }, (_, index) => 303 * year + index),
  );
  // Minor ticks are never written.
  expect(
    [...labelled(days, (day) => (day - 303 * year) * 12)].every(
      (day) => days.find((tick) => tick.day === day)?.label,
    ),
  ).toBe(true);
});

test("at month and day zoom, the year and month left out by the ticks are told (#630)", () => {
  // The middle of the view tells: 29 Brume on the left, 600 px wide.
  const start = toDays(tenMonths, { year: 303, month: 2, day: 29 });
  expect(context(tenMonths, { start, scale: 0.5 }, 600, words)).toBeNull();
  expect(context(tenMonths, { start, scale: 3 }, 600, words)).toBe("303 AdA");
  expect(context(tenMonths, { start, scale: 30 }, 600, words)).toBe("Sève 303 AdA");
  expect(context(tenMonths, { start, scale: 120 }, 600, words)).toBe("Brume 303 AdA");
});

/** Ten months of 36 days: a year of 360 days, named months (#623). */
const lunes: WorldCalendar = {
  eras: [],
  months: Array.from({ length: 10 }, (_, index) => ({ name: `Lune ${index + 1}`, days: 36 })),
};

const event = (id: string, start: number, end: number | null = null): TimelineItem => ({
  id,
  trackId: "t",
  cardId: null,
  title: id,
  color: "amber",
  description: "",
  start,
  end,
  precision: "day",
});

test("bounds name their first and last days, a year's or a month's last when less precise", () => {
  expect(boundDays(lunes, null)).toEqual({ from: null, to: null });
  expect(
    boundDays(lunes, {
      from: { days: 100 * 360, precision: "year" },
      to: { days: 900 * 360, precision: "year" },
    }),
  ).toEqual({ from: 100 * 360, to: 901 * 360 - 1 });
  expect(
    boundDays(lunes, { from: null, to: { days: 900 * 360 + 36, precision: "month" } }),
  ).toEqual({ from: null, to: 900 * 360 + 71 });
});

test("a timeline is framed on its bounds where set, on its items elsewhere", () => {
  const items = [event("a", 300 * 360), event("b", 400 * 360)];
  // No bounds: the items, as before.
  expect(framed(lunes, { items, bounds: null })).toEqual(extent(lunes, items));
  expect(framed(lunes, { items: [], bounds: { from: null, to: null } })).toBeNull();
  // Both.
  expect(
    framed(lunes, {
      items,
      bounds: {
        from: { days: 100 * 360, precision: "year" },
        to: { days: 900 * 360, precision: "year" },
      },
    }),
  ).toEqual({ from: 100 * 360, to: 901 * 360 - 1 });
  // One: the other side is the items'.
  expect(
    framed(lunes, { items, bounds: { from: { days: 0, precision: "year" }, to: null } }),
  ).toEqual({ from: 0, to: 400 * 360 });
  // One, with no item beyond it: a century.
  expect(
    framed(lunes, {
      items: [],
      bounds: { from: { days: 1000 * 360, precision: "year" }, to: null },
    }),
  ).toEqual({ from: 1000 * 360, to: 1100 * 360 - 1 });
  expect(
    framed(lunes, {
      items,
      bounds: { from: null, to: { days: 100 * 360, precision: "year" } },
    }),
  ).toEqual({ from: 1 * 360, to: 101 * 360 - 1 });
});

test("the reach of a timeline is its bounds, widened to the items outside them", () => {
  const items = [event("early", -50), event("late", 500 * 360)];
  expect(reach(lunes, { items, bounds: null })).toBeNull();
  expect(
    reach(lunes, {
      items,
      bounds: { from: { days: 0, precision: "year" }, to: null },
    }),
  ).toEqual({ from: -50, to: null });
  expect(
    reach(lunes, {
      items,
      bounds: {
        from: { days: 0, precision: "year" },
        to: { days: 900 * 360, precision: "year" },
      },
    }),
  ).toEqual({ from: -50, to: 901 * 360 - 1 });
});

test("a constrained view pans and zooms out no further than its reach", () => {
  const limits = { from: 0, to: 999 };
  // Framed: untouched.
  const whole = frame(0, 999, 1000, 50, 50);
  expect(constrain(whole, 1000, limits, 50, 50)).toBe(whole);
  // Panned past the first day: it stops with 50 px of room.
  const before = constrain({ start: -500, scale: 2 }, 1000, limits, 50, 50);
  expect(before).toEqual({ start: -25, scale: 2 });
  // Past the last: the last day ends 50 px from the right edge.
  const after = constrain({ start: 900, scale: 2 }, 1000, limits, 50, 50);
  expect(xOf(after, 1000)).toBeCloseTo(950);
  // Zoomed out past the whole: the whole, framed.
  const out = constrain({ start: -10_000, scale: 0.01 }, 1000, limits, 50, 50);
  expect(out.scale).toBeCloseTo(whole.scale);
  expect(out.start).toBeCloseTo(whole.start);
  // One side only: the other is free, and so is the zoom.
  const half = constrain({ start: 5000, scale: 0.01 }, 1000, { from: 0, to: null }, 50, 50);
  expect(half).toEqual({ start: 5000, scale: 0.01 });
  expect(constrain({ start: -9000, scale: 0.01 }, 1000, { from: 0, to: null }, 50, 50).start).toBe(
    -5000,
  );
  // No limits: as it is.
  const free = { start: -1e9, scale: 1e-6 };
  expect(constrain(free, 1000, null)).toBe(free);
});
