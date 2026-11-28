import { expect, test } from "vitest";
import type { Card, CardType } from "@/lib/bindings";
import { sortCards, typeFamily } from "./typeCards";

const card = (id: string, title: string, created: string, updated: string): Card => ({
  id,
  title,
  typeId: "t",
  imageAssetId: null,
  imageFocus: { x: 50, y: 50 },
  aliases: [],
  createdAt: created,
  updatedAt: updated,
  trashedAt: null,
});

const CARDS = [
  card("b", "éole", "2026-01-02", "2026-01-09"),
  card("a", "Zeph", "2026-01-01", "2026-01-03"),
  card("c", "Ariel 10", "2026-01-03", "2026-01-04"),
  card("d", "Ariel 9", "2026-01-04", "2026-01-05"),
];
const ids = (cards: Card[]) => cards.map((c) => c.id);

test("cards sort by name (accents and numbers read naturally), change or creation", () => {
  expect(ids(sortCards(CARDS, "name", "fr"))).toEqual(["d", "c", "b", "a"]);
  expect(ids(sortCards(CARDS, "updated", "fr"))).toEqual(["b", "d", "c", "a"]);
  expect(ids(sortCards(CARDS, "newest", "fr"))).toEqual(["d", "c", "b", "a"]);
  expect(ids(sortCards(CARDS, "oldest", "fr"))).toEqual(["a", "b", "c", "d"]);
});

test("a type's family is the type and its subtypes", () => {
  const type = (id: string, parentId: string | null) => ({ id, parentId }) as CardType;
  expect(
    typeFamily([type("place", null), type("city", "place"), type("ship", null)], "place"),
  ).toEqual(["place", "city"]);
});
