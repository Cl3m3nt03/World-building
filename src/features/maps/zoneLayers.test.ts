// @vitest-environment jsdom
import L from "leaflet";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { MapZone } from "@/lib/bindings";
import { ZoneLayers } from "./components/zoneLayers";
import { newZone, type Point } from "./zones";

/**
 * The selected zone's shape edited on the map (#622). The map is 100 × 100
 * at zoom 0 around its corner, so a relative point (x, y) is at (100x, 100y)
 * on the screen, as jsdom puts the container at (0, 0).
 */

const SIZE = 100;
const SQUARE: Point[] = [
  [0.2, 0.2],
  [0.6, 0.2],
  [0.6, 0.6],
  [0.2, 0.6],
];

let element: HTMLDivElement;
let map: L.Map;
let layers: ZoneLayers;
let frames: FrameRequestCallback[];
const handlers = {
  onZoneClick: vi.fn(),
  onVertexMove: vi.fn(),
  onVertexInsert: vi.fn(),
  onVertexRemove: vi.fn(),
  onVertexNudge: vi.fn(),
};

beforeEach(() => {
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.push(callback);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  element = document.createElement("div");
  document.body.appendChild(element);
  map = L.map(element, { crs: L.CRS.Simple, center: [0, 0], zoom: 0, zoomAnimation: false });
  layers = new ZoneLayers(
    map,
    (x, y) => L.latLng(-y * SIZE, x * SIZE),
    (latlng) => ({ x: latlng.lng / SIZE, y: -latlng.lat / SIZE }),
    () => handlers,
  );
});

afterEach(() => {
  layers.remove();
  map.remove();
  element.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

/** Runs the animation frames asked for so far. */
function flushFrames() {
  const pending = frames;
  frames = [];
  for (const callback of pending) callback(performance.now());
}

function pointer(type: string, x: number, y: number, extra: PointerEventInit = {}) {
  const event = new PointerEvent(type, {
    clientX: x,
    clientY: y,
    pointerId: 1,
    button: 0,
    bubbles: true,
    cancelable: true,
    ...extra,
  });
  element.dispatchEvent(event);
  return event;
}

/** The polygon's outline as Leaflet holds it, in relative points. */
function outline(zone: MapZone): Point[] {
  const polygon = Object.values((map as unknown as { _layers: Record<string, L.Layer> })._layers)
    .filter((layer): layer is L.Polygon => layer instanceof L.Polygon)
    .find((layer) => layer.getElement()?.getAttribute("aria-label") === zone.id);
  const ring = (polygon?.getLatLngs()[0] ?? []) as L.LatLng[];
  return ring.map((latlng): Point => [latlng.lng / SIZE, -latlng.lat / SIZE]);
}

function show(zone: MapZone) {
  layers.sync([zone], zone.id, (other) => other.id);
}

test("a dragged vertex redraws the zone at each frame and hands one move over on release", () => {
  const zone = newZone("l1", SQUARE);
  show(zone);
  const down = pointer("pointerdown", 21, 19);
  expect(down.defaultPrevented).toBe(true);

  pointer("pointermove", 30, 25);
  pointer("pointermove", 40, 30);
  // Several moves within a frame make one redraw, at the latest position.
  expect(frames).toHaveLength(1);
  flushFrames();
  expect(outline(zone)[0]?.[0]).toBeCloseTo(0.4);
  expect(outline(zone)[0]?.[1]).toBeCloseTo(0.3);
  expect(handlers.onVertexMove).not.toHaveBeenCalled();

  pointer("pointerup", 42, 31);
  expect(handlers.onVertexMove).toHaveBeenCalledTimes(1);
  const [id, index, x, y] = handlers.onVertexMove.mock.calls[0] ?? [];
  expect([id, index]).toEqual([zone.id, 0]);
  expect(x).toBeCloseTo(0.42);
  expect(y).toBeCloseTo(0.31);
});

test("a press on an edge adds a vertex there, and Escape during a drag puts the shape back", () => {
  const zone = newZone("l1", SQUARE);
  show(zone);
  // Between vertex 1 (60, 20) and vertex 2 (60, 60), a little off the line.
  pointer("pointerdown", 62, 40);
  expect(outline(zone)).toHaveLength(5);
  pointer("pointerup", 62, 40);
  expect(handlers.onVertexInsert).toHaveBeenCalledTimes(1);
  const [id, index, x, y] = handlers.onVertexInsert.mock.calls[0] ?? [];
  expect([id, index]).toEqual([zone.id, 1]);
  expect(x).toBeCloseTo(0.6);
  expect(y).toBeCloseTo(0.4);
  // The zone itself did not change (the page applies the change): back to 4.
  show({ ...zone });
  expect(outline(zone)).toHaveLength(4);

  pointer("pointerdown", 60, 60, { pointerId: 2 });
  pointer("pointermove", 80, 80, { pointerId: 2 });
  flushFrames();
  expect(outline(zone)[2]?.[0]).toBeCloseTo(0.8);
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  expect(outline(zone)[2]).toEqual([0.6, 0.6]);
  pointer("pointerup", 80, 80, { pointerId: 2 });
  expect(handlers.onVertexMove).not.toHaveBeenCalled();
});

test("hovering shows a halo on a vertex, a ghost vertex and the add cursor on an edge", () => {
  show(newZone("l1", SQUARE));
  // No more handles in the middle of the edges: one per vertex.
  expect(element.querySelectorAll(".bz-map-vertex")).toHaveLength(4);
  expect(element.querySelector(".bz-map-edge-middle")).toBeNull();

  pointer("pointermove", 41, 21, { buttons: 0 });
  flushFrames();
  expect(element.querySelector(".bz-map-vertex-ghost")).not.toBeNull();
  expect(element.classList.contains("bz-zone-edge-hover")).toBe(true);

  pointer("pointermove", 59, 22, { buttons: 0 });
  flushFrames();
  expect(element.querySelector(".bz-map-vertex-ghost")).toBeNull();
  expect(element.querySelectorAll(".bz-map-vertex.bz-hover")).toHaveLength(1);
  expect(element.classList.contains("bz-zone-vertex-hover")).toBe(true);

  pointer("pointermove", 90, 90, { buttons: 0 });
  flushFrames();
  expect(element.querySelector(".bz-hover, .bz-map-vertex-ghost")).toBeNull();
  expect(element.className).not.toMatch(/bz-zone-/);
});

test("a press away from the selected zone is left to the map", () => {
  const zone = newZone("l1", SQUARE);
  show(zone);
  expect(pointer("pointerdown", 90, 90).defaultPrevented).toBe(false);
  pointer("pointerup", 90, 90);
  layers.sync([zone], null, (other) => other.id);
  // Not selected: its edges and vertices are not handles.
  expect(pointer("pointerdown", 20, 20).defaultPrevented).toBe(false);
  expect(handlers.onVertexMove).not.toHaveBeenCalled();
  expect(handlers.onVertexInsert).not.toHaveBeenCalled();
});

test("Alt+click removes a vertex, a right click no longer does (#624)", () => {
  const zone = newZone("l1", SQUARE);
  show(zone);
  const right = new MouseEvent("contextmenu", { clientX: 20, clientY: 20, bubbles: true });
  element.dispatchEvent(right);
  expect(handlers.onVertexRemove).not.toHaveBeenCalled();

  expect(pointer("pointerdown", 60, 21, { altKey: true }).defaultPrevented).toBe(true);
  pointer("pointerup", 60, 21, { altKey: true });
  expect(handlers.onVertexRemove).toHaveBeenCalledWith(zone.id, 1);
  // Alt on an edge adds nothing.
  pointer("pointerdown", 40, 20, { altKey: true, pointerId: 2 });
  pointer("pointerup", 40, 20, { altKey: true, pointerId: 2 });
  expect(handlers.onVertexInsert).not.toHaveBeenCalled();
});

test("a pressed vertex is selected: Delete removes it, the arrows move it", () => {
  const zone = newZone("l1", SQUARE);
  show(zone);
  const handles = () => [...element.querySelectorAll<HTMLElement>(".bz-map-vertex")];
  expect(handles().every((handle) => handle.tabIndex === 0)).toBe(true);
  expect(handles()[2]?.getAttribute("aria-label")).toBe("3");

  pointer("pointerdown", 60, 60);
  pointer("pointerup", 60, 60);
  expect(document.activeElement).toBe(handles()[2]);
  expect(handles()[2]?.classList.contains("bz-selected")).toBe(true);

  const key = (init: KeyboardEventInit) => {
    const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
    document.activeElement?.dispatchEvent(event);
    return event;
  };
  key({ key: "ArrowRight" });
  const [, index, x, y] = handlers.onVertexNudge.mock.calls[0] ?? [];
  expect(index).toBe(2);
  expect(x).toBeCloseTo(0.605);
  expect(y).toBeCloseTo(0.6);

  // Ctrl+Z goes on to the page (undo); other keys stay with the vertex.
  const parent = vi.fn();
  element.addEventListener("keydown", parent);
  key({ key: "z", ctrlKey: true });
  key({ key: "ArrowUp" });
  expect(parent).toHaveBeenCalledTimes(1);

  key({ key: "Delete" });
  expect(handlers.onVertexRemove).toHaveBeenCalledWith(zone.id, 2);
  // The page removes it: the focus goes to the vertex that took its place.
  show({ ...zone, points: SQUARE.filter((_, at) => at !== 2) });
  expect(document.activeElement).toBe(handles()[2]);
  // Three left: no more removal.
  handlers.onVertexRemove.mockClear();
  key({ key: "Backspace" });
  expect(handlers.onVertexRemove).not.toHaveBeenCalled();
});
