// The calendar alone (pure), not the module and its components.
import { type CalendarWords, formatDate } from "@/features/timelines/calendar";
import type { CardProperty, WorldCalendar } from "@/lib/bindings";

/**
 * A card's property value as one line of text, for the tiles of « Fiches
 * d'un type » (#648): the text, the number, the labels of the choices, the
 * date of the world's calendar, the names of the linked cards (those still
 * there). Empty when there is nothing to show.
 */
export function propertyText(
  property: CardProperty,
  cardName: (id: string) => string | undefined,
  calendar: WorldCalendar,
  words: CalendarWords,
  language: string,
): string {
  const value = property.value;
  if (!value) return "";
  switch (value.kind) {
    case "text":
      return value.value.trim();
    case "number":
      return value.value === null ? "" : value.value.toLocaleString(language);
    case "select":
      return property.definition.options
        .filter((option) => value.value.includes(option.id))
        .map((option) => option.label)
        .join(", ");
    case "date":
      return formatDate(calendar, value.value.days, value.value.precision, words);
    case "card":
      return cardName(value.value) ?? "";
    case "cards":
      return value.value
        .map(cardName)
        .filter((name): name is string => Boolean(name))
        .join(", ");
  }
}
