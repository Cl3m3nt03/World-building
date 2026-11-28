import { expect, test } from "vitest";
import { DEFAULT_CALENDAR } from "@/features/timelines/calendar";
import type { CardProperty, PropertyDefinition, PropertyValue } from "@/lib/bindings";
import { propertyText } from "./propertyText";

const definition: PropertyDefinition = {
  id: "p",
  owner: { on: "type", typeId: "place" },
  label: "Climat",
  kind: "text",
  targetTypeIds: [],
  relationTypeId: null,
  options: [
    { id: "o1", label: "Brumeux" },
    { id: "o2", label: "Froid" },
  ],
  multiple: true,
  appliesToExisting: true,
  sortOrder: 0,
  createdAt: "2026-01-01T00:00:00Z",
};

const words = {
  month: (number: number) => `mois ${number}`,
  day: (day: number, month: string, year: string) => `${day} ${month} ${year}`,
  monthYear: (month: string, year: string) => `${month} ${year}`,
};

const text = (value: PropertyValue | null) =>
  propertyText(
    { definition, value } satisfies CardProperty,
    (id) => ({ ys: "Ys", nord: "Nord" })[id],
    DEFAULT_CALENDAR,
    words,
    "fr",
  );

test("a property value reads as one line, empty when there is nothing to show", () => {
  expect(text(null)).toBe("");
  expect(text({ kind: "text", value: "  Brumeux " })).toBe("Brumeux");
  expect(text({ kind: "number", value: 12000 })).toBe("12 000");
  expect(text({ kind: "number", value: null })).toBe("");
  // Choices in the property's order; linked cards that are gone are left out.
  expect(text({ kind: "select", value: ["o2", "o1"] })).toBe("Brumeux, Froid");
  expect(text({ kind: "card", value: "ys" })).toBe("Ys");
  expect(text({ kind: "card", value: "gone" })).toBe("");
  expect(text({ kind: "cards", value: ["nord", "gone", "ys"] })).toBe("Nord, Ys");
  expect(text({ kind: "date", value: { days: 0, precision: "year" } })).toMatch(/\d/);
});
