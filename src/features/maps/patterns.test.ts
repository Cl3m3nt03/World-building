// @vitest-environment jsdom
import L from "leaflet";
import { expect, test } from "vitest";
import type { MapZone } from "@/lib/bindings";
import { ZoneLayers } from "./components/zoneLayers";
import { PATTERN_SCALE, patternKey, patternScaleOf, patternShapes } from "./patterns";
import { newZone } from "./zones";

test("a new zone and a zone without a scale have today's pattern size", () => {
  expect(newZone("l1", []).patternScale).toBe(1);
  expect(PATTERN_SCALE.default).toBe(1);
  expect(patternScaleOf({} as MapZone)).toBe(1);
  expect(patternScaleOf({ patternScale: Number.NaN })).toBe(1);
});

test("the scale stays within its bounds", () => {
  expect(patternScaleOf({ patternScale: 2.5 })).toBe(2.5);
  expect(patternScaleOf({ patternScale: 0.1 })).toBe(PATTERN_SCALE.min);
  expect(patternScaleOf({ patternScale: 12 })).toBe(PATTERN_SCALE.max);
  expect(PATTERN_SCALE.min).toBeLessThan(1);
  expect(PATTERN_SCALE.max).toBeGreaterThan(1);
});

test("each pattern, colour and scale has its own id, safe in url(#…)", () => {
  expect(patternKey("hatch", "#a1b2c3", 1.5)).toBe("bz-pattern-hatch-a1b2c3-150");
  expect(patternKey("hatch", "blue", 1)).not.toBe(patternKey("hatch", "blue", 2));
  expect(patternShapes("hatch")).toHaveLength(1);
  expect(patternShapes("cross")).toHaveLength(2);
  expect(patternShapes("dots")[0]?.tag).toBe("circle");
});

test("the map draws a zone's pattern at its scale", () => {
  const element = document.createElement("div");
  document.body.appendChild(element);
  const map = L.map(element, { crs: L.CRS.Simple, center: [0, 0], zoom: 0 });
  const layers = new ZoneLayers(
    map,
    (x, y) => L.latLng(-y * 100, x * 100),
    (latlng) => ({ x: latlng.lng / 100, y: -latlng.lat / 100 }),
    () => ({}),
  );
  const zone = {
    ...newZone("l1", [
      [0.1, 0.1],
      [0.5, 0.1],
      [0.3, 0.5],
    ]),
    pattern: "dots",
    patternScale: 2.5,
  } satisfies MapZone;
  layers.sync([zone], null, () => "Zone");
  const path = element.querySelector<SVGPathElement>("path[aria-label]");
  const id = patternKey("dots", zone.fillColor, 2.5);
  expect(path?.style.fill).toContain(`#${id}`);
  expect(document.getElementById(id)?.getAttribute("patternTransform")).toBe("scale(2.5)");

  // At scale 1, the tile is drawn as before.
  layers.sync([{ ...zone, patternScale: 1 }], null, () => "Zone");
  const plain = document.getElementById(patternKey("dots", zone.fillColor, 1));
  expect(plain?.getAttribute("width")).toBe("10");
  expect(plain?.hasAttribute("patternTransform")).toBe(false);
  layers.remove();
  map.remove();
  element.remove();
});
