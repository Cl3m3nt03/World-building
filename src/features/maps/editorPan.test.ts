// @vitest-environment jsdom
import L from "leaflet";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { editorPan } from "./components/editorPan";

/**
 * How the view moves in the map editor (#624): right or middle button, or
 * Space + left; the left button alone is for working.
 */

let element: HTMLDivElement;
let map: L.Map;
let stop: () => void;
let frames: FrameRequestCallback[];

beforeEach(() => {
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.push(callback);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  element = document.createElement("div");
  document.body.appendChild(element);
  // As MapView makes it for the editor: Leaflet's own (left button) drag is off.
  map = L.map(element, { crs: L.CRS.Simple, center: [0, 0], zoom: 0, dragging: false });
  stop = editorPan(map);
});

afterEach(() => {
  stop();
  map.remove();
  element.remove();
  vi.unstubAllGlobals();
});

function flushFrames() {
  const pending = frames;
  frames = [];
  for (const callback of pending) callback(performance.now());
}

function pointer(type: string, x: number, y: number, button: number, buttons: number) {
  const event = new PointerEvent(type, {
    clientX: x,
    clientY: y,
    pointerId: 1,
    button,
    buttons,
    bubbles: true,
    cancelable: true,
  });
  element.dispatchEvent(event);
  return event;
}

/** A drag from (100, 100) by (dx, dy) with `button` (0 left, 1 middle, 2 right). */
function drag(button: number, dx: number, dy: number) {
  const buttons = button === 0 ? 1 : button === 1 ? 4 : 2;
  const down = pointer("pointerdown", 100, 100, button, buttons);
  pointer("pointermove", 100 + dx / 2, 100 + dy / 2, -1, buttons);
  pointer("pointermove", 100 + dx, 100 + dy, -1, buttons);
  flushFrames();
  pointer("pointerup", 100 + dx, 100 + dy, button, 0);
  return down;
}

/** Opens the context menu as Windows does, on release; true when it reached the map. */
function contextMenu() {
  const reached = vi.fn();
  map.once("contextmenu", reached);
  element.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  return reached.mock.calls.length > 0;
}

test("a right drag moves the view once a frame and swallows the menu that follows", () => {
  const panBy = vi.spyOn(map, "panBy");
  pointer("pointerdown", 100, 100, 2, 2);
  pointer("pointermove", 120, 110, -1, 2);
  pointer("pointermove", 140, 130, -1, 2);
  expect(element.classList.contains("bz-map-panning")).toBe(true);
  expect(panBy).not.toHaveBeenCalled();
  flushFrames();
  expect(panBy).toHaveBeenCalledTimes(1);
  expect(panBy.mock.calls[0]?.[0]).toEqual([-40, -30]);

  pointer("pointermove", 150, 130, -1, 2);
  pointer("pointerup", 150, 130, 2, 0);
  // The last move is applied on release.
  expect(panBy).toHaveBeenLastCalledWith([-10, -0], { animate: false });
  expect(element.classList.contains("bz-map-panning")).toBe(false);
  expect(contextMenu()).toBe(false);
});

test("a right click that does not move still opens the map's menu", () => {
  const panBy = vi.spyOn(map, "panBy");
  pointer("pointerdown", 100, 100, 2, 2);
  pointer("pointermove", 102, 101, -1, 2);
  pointer("pointerup", 102, 101, 2, 0);
  flushFrames();
  expect(panBy).not.toHaveBeenCalled();
  expect(contextMenu()).toBe(true);
});

test("the middle button moves the view, and nothing else gets its press", () => {
  const panBy = vi.spyOn(map, "panBy");
  const down = drag(1, 30, 20);
  expect(down.defaultPrevented).toBe(true);
  expect(panBy).toHaveBeenCalledWith([-30, -20], { animate: false });
});

test("a left drag on the background does not move the view, Space + left does", () => {
  const panBy = vi.spyOn(map, "panBy");
  const left = drag(0, 50, 50);
  expect(panBy).not.toHaveBeenCalled();
  // The press is left to the map (a vertex, a pin, a tool).
  expect(left.defaultPrevented).toBe(false);
  expect(map.dragging.enabled()).toBe(false);

  window.dispatchEvent(new KeyboardEvent("keydown", { key: " ", cancelable: true }));
  expect(element.classList.contains("bz-map-space")).toBe(true);
  const reached = vi.fn();
  element.addEventListener("pointerdown", reached);
  const spaced = drag(0, 50, 40);
  expect(spaced.defaultPrevented).toBe(true);
  expect(reached).not.toHaveBeenCalled();
  expect(panBy).toHaveBeenCalledWith([-50, -40], { animate: false });
  // The click of that press places nothing.
  const click = vi.fn();
  map.once("click", click);
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  expect(click).not.toHaveBeenCalled();

  window.dispatchEvent(new KeyboardEvent("keyup", { key: " " }));
  expect(element.classList.contains("bz-map-space")).toBe(false);
  panBy.mockClear();
  drag(0, 50, 50);
  expect(panBy).not.toHaveBeenCalled();
});

test("Space in a field is typed, not taken", () => {
  const field = document.createElement("input");
  document.body.appendChild(field);
  const event = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
  field.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);
  expect(element.classList.contains("bz-map-space")).toBe(false);
  field.remove();
});
