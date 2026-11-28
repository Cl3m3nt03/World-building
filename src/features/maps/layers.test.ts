import { expect, test } from "vitest";
import type { MapContent, MapPin } from "@/lib/bindings";
import {
  addLayer,
  hiddenLayers,
  layerElements,
  layerItemCount,
  moveLayer,
  neighbourLayer,
  removeLayer,
  renameLayer,
  setLayerVisible,
} from "./layers";
import { newText } from "./texts";
import { newZone } from "./zones";

function pin(id: string, layerId: string): MapPin {
  return {
    id,
    layerId,
    cardId: null,
    x: 0.5,
    y: 0.5,
    icon: "flag",
    color: "red",
    label: "",
    size: 1,
  };
}

const CONTENT: MapContent = {
  layers: [
    { id: "fond", name: "Fond", visible: true },
    { id: "villes", name: "Villes", visible: true },
    { id: "routes", name: "Routes", visible: true },
  ],
  pins: [pin("p1", "villes"), pin("p2", "routes")],
  zones: [],
  texts: [],
};

const names = (content: MapContent) => content.layers.map((layer) => layer.id);

test("layers are added on top, renamed, hidden and moved", () => {
  const added = addLayer(CONTENT, { id: "noms", name: "Noms" });
  expect(names(added)).toEqual(["fond", "villes", "routes", "noms"]);
  expect(added.layers.at(-1)?.visible).toBe(true);
  expect(renameLayer(CONTENT, "villes", "Cités").layers[1]?.name).toBe("Cités");

  const hidden = setLayerVisible(CONTENT, "villes", false);
  expect([...hiddenLayers(hidden)]).toEqual(["villes"]);

  expect(names(moveLayer(CONTENT, "routes", 0))).toEqual(["routes", "fond", "villes"]);
  expect(moveLayer(CONTENT, "routes", 3)).toBe(CONTENT);
  expect(moveLayer(CONTENT, "nowhere", 0)).toBe(CONTENT);
});

test("a removed layer gives its content to its neighbour, or takes it along", () => {
  expect(neighbourLayer(CONTENT, "villes")?.id).toBe("fond");
  expect(neighbourLayer(CONTENT, "fond")?.id).toBe("villes");
  expect(layerItemCount(CONTENT, "villes")).toBe(1);

  const moved = removeLayer(CONTENT, "villes", "move");
  expect(names(moved)).toEqual(["fond", "routes"]);
  expect(moved.pins.map((p) => p.layerId)).toEqual(["fond", "routes"]);

  const deleted = removeLayer(CONTENT, "villes", "delete");
  expect(deleted.pins.map((p) => p.id)).toEqual(["p2"]);

  const single: MapContent = {
    ...CONTENT,
    layers: [{ id: "fond", name: "Fond", visible: true }],
    pins: [],
  };
  expect(removeLayer(single, "fond", "delete")).toBe(single);
});

test("a layer lists its pins, texts and zones as seen from above, with where to centre", () => {
  const zone = newZone("l1", [
    [0.2, 0.2],
    [0.6, 0.2],
    [0.4, 0.8],
  ]);
  const content: MapContent = {
    layers: [
      { id: "l1", name: "Calque 1", visible: true },
      { id: "l2", name: "Villes", visible: true },
    ],
    pins: [pin("p1", "l1"), pin("p2", "l2"), { ...pin("p3", "l1"), x: 0.1, y: 0.9 }],
    zones: [zone],
    texts: [{ ...newText("l1", 0.3, 0.4, "Mer"), id: "t1" }],
  };
  const listed = layerElements(content, "l1");
  expect(listed.map((element) => `${element.kind}:${element.id}`)).toEqual([
    "pin:p3",
    "pin:p1",
    "text:t1",
    `zone:${zone.id}`,
  ]);
  expect(listed[0]).toMatchObject({ x: 0.1, y: 0.9 });
  expect(listed[2]).toMatchObject({ x: 0.3, y: 0.4 });
  expect(listed[3]?.x).toBeCloseTo(0.4);
  expect(listed[3]?.y).toBeCloseTo(0.4);
  expect(layerElements(content, "l2").map((element) => element.id)).toEqual(["p2"]);
  expect(layerElements(content, "none")).toEqual([]);
});
