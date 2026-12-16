import i18next from "i18next";
import { beforeAll, expect, test } from "vitest";
import fr from "@/i18n/fr.json";
import type { AssetUsage } from "@/lib/bindings";
import { describeUsage, usageKey } from "./usage";

const i18n = i18next.createInstance();
beforeAll(() =>
  i18n.init({
    lng: "fr",
    resources: { fr: { translation: fr } },
    keySeparator: false,
    nsSeparator: false,
    interpolation: { escapeValue: false },
  }),
);

test("the uses of a font are said where they are", () => {
  const usages: AssetUsage[] = [
    { kind: "worldHeadingFont", worldName: "Aldria" },
    { kind: "wikiFont" },
    { kind: "storyFont", storyId: "s1", storyTitle: "Le Nord" },
    { kind: "mapFont", mapId: "m1", mapTitle: "Royaume", inTrash: false },
    { kind: "mapFont", mapId: "m2", mapTitle: "Brouillon", inTrash: true },
  ];
  expect(usages.map((usage) => describeUsage(i18n.t, usage))).toEqual([
    "police des titres du monde « Aldria »",
    "police du wiki",
    "police de lecture de l'histoire « Le Nord »",
    "police de textes de la carte « Royaume »",
    "police de textes de la carte « Brouillon » (à la corbeille)",
  ]);
  expect(new Set(usages.map(usageKey)).size).toBe(usages.length);
});

test("the same document used two ways gives two keys", () => {
  expect(usageKey({ kind: "mapFont", mapId: "m1", mapTitle: "R", inTrash: false })).not.toBe(
    usageKey({ kind: "mapBackground", mapId: "m1", mapTitle: "R", inTrash: false }),
  );
});
