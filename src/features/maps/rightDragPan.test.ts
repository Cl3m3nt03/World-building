// @vitest-environment jsdom
import L from "leaflet";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { rightDragPan } from "./components/rightDragPan";

/** A drag with the right button moves the view of the editor (#624). */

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
  map = L.map(element, { crs: L.CRS.Simple, center: [0, 0], zoom: 0 });
  stop = rightDragPan(map);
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

function pointer(type: string, x: number, y: number, buttons: number) {
  element.dispatchEvent(
    new PointerEvent(type, {
      clientX: x,
      clientY: y,
      pointerId: 1,
      button: type === "pointermove" ? -1 : 2,
      buttons,
      bubbles: true,
      cancelable: true,
    }),
  );
}

/** Opens the context menu as Windows does, on release; true when it got through. */
function contextMenu() {
  const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
  const reached = vi.fn();
  map.once("contextmenu", reached);
  element.dispatchEvent(event);
  return reached.mock.calls.length > 0;
}

test("a right drag moves the view once a frame and swallows the menu that follows", () => {
  const panBy = vi.spyOn(map, "panBy");
  pointer("pointerdown", 100, 100, 2);
  pointer("pointermove", 120, 110, 2);
  pointer("pointermove", 140, 130, 2);
  expect(element.classList.contains("bz-map-panning")).toBe(true);
  expect(panBy).not.toHaveBeenCalled();
  flushFrames();
  expect(panBy).toHaveBeenCalledTimes(1);
  expect(panBy.mock.calls[0]?.[0]).toEqual([-40, -30]);

  pointer("pointermove", 150, 130, 2);
  pointer("pointerup", 150, 130, 0);
  // The last move is applied on release.
  expect(panBy).toHaveBeenLastCalledWith([-10, -0], { animate: false });
  expect(element.classList.contains("bz-map-panning")).toBe(false);
  expect(contextMenu()).toBe(false);
});

test("a right click that does not move still opens the map's menu", () => {
  const panBy = vi.spyOn(map, "panBy");
  pointer("pointerdown", 100, 100, 2);
  pointer("pointermove", 102, 101, 2);
  pointer("pointerup", 102, 101, 0);
  flushFrames();
  expect(panBy).not.toHaveBeenCalled();
  expect(contextMenu()).toBe(true);
});

test("the left button is left to the map", () => {
  const panBy = vi.spyOn(map, "panBy");
  element.dispatchEvent(
    new PointerEvent("pointerdown", {
      clientX: 0,
      clientY: 0,
      pointerId: 1,
      button: 0,
      buttons: 1,
    }),
  );
  pointer("pointermove", 50, 50, 1);
  flushFrames();
  expect(panBy).not.toHaveBeenCalled();
  expect(element.classList.contains("bz-map-panning")).toBe(false);
});
