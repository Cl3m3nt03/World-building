import type { Card, CardType, HomeSort } from "@/lib/bindings";

/** A type and its subtypes: the types whose cards a « Fiches d'un type » block shows. */
export function typeFamily(types: CardType[], typeId: string): string[] {
  return [typeId, ...types.filter((type) => type.parentId === typeId).map((type) => type.id)];
}

/** The cards in the block's order: by name (A to Z), changed last, or by creation. */
export function sortCards(cards: Card[], sort: HomeSort, language: string): Card[] {
  const byName = (a: Card, b: Card) =>
    a.title.localeCompare(b.title, language, { sensitivity: "base", numeric: true });
  const sorted = [...cards];
  switch (sort) {
    case "updated":
      return sorted.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || byName(a, b));
    case "newest":
      return sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || byName(a, b));
    case "oldest":
      return sorted.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || byName(a, b));
    default:
      return sorted.sort(byName);
  }
}
