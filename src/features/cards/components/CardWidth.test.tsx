// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { CARD_WIDTH, useUiStore } from "@/app/stores/ui";
import { TooltipProvider } from "@/components/ui/tooltip";
import { initI18n } from "@/i18n";
import { CardWidthFrame, WIDTH_STEP } from "./CardWidth";

let frames: FrameRequestCallback[] = [];
beforeAll(async () => {
  await initI18n("fr");
});
beforeEach(() => {
  frames = [];
  useUiStore.setState({ cardWidth: CARD_WIDTH.default });
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => {});
  HTMLElement.prototype.setPointerCapture = () => {};
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const width = () => useUiStore.getState().cardWidth;
const runFrames = () =>
  act(() => {
    for (const frame of frames.splice(0)) frame(0);
  });

function setup() {
  render(
    <TooltipProvider>
      <CardWidthFrame>
        <article aria-label="Aragorn" />
      </CardWidthFrame>
    </TooltipProvider>,
  );
  return {
    left: screen.getByRole("separator", { name: /gauche/ }),
    right: screen.getByRole("separator", { name: /droit/ }),
  };
}

test("each side is a focusable separator that tells the width", () => {
  const { left, right } = setup();
  for (const handle of [left, right]) {
    expect(handle.tabIndex).toBe(0);
    expect(handle.getAttribute("aria-orientation")).toBe("vertical");
    expect(handle.getAttribute("aria-valuenow")).toBe("896");
    expect(handle.getAttribute("aria-valuemin")).toBe(String(CARD_WIDTH.min));
    expect(handle.getAttribute("aria-valuemax")).toBe(String(CARD_WIDTH.max));
    expect(handle.getAttribute("aria-valuetext")).toBe("896 px de large");
  }
});

test("the arrows move the side they are on, both sides move together", () => {
  const { left, right } = setup();
  fireEvent.keyDown(right, { key: "ArrowRight" });
  expect(width()).toBe(896 + 2 * WIDTH_STEP);
  // On the left side, the left arrow widens.
  fireEvent.keyDown(left, { key: "ArrowLeft" });
  expect(width()).toBe(896 + 4 * WIDTH_STEP);
  fireEvent.keyDown(left, { key: "ArrowRight", shiftKey: true });
  expect(width()).toBe(896 + 4 * WIDTH_STEP - 8 * WIDTH_STEP);
  fireEvent.keyDown(right, { key: "Home" });
  expect(width()).toBe(CARD_WIDTH.min);
  fireEvent.keyDown(right, { key: "ArrowDown" });
  expect(width()).toBe(CARD_WIDTH.min);
  fireEvent.keyDown(left, { key: "End" });
  expect(width()).toBe(CARD_WIDTH.max);
  fireEvent.keyDown(left, { key: "Enter" });
  expect(width()).toBe(CARD_WIDTH.default);
});

test("dragging a side widens the page twice as much, once a frame, centred", () => {
  const { left, right } = setup();
  fireEvent.pointerDown(right, { button: 0, clientX: 1000, pointerId: 1 });
  for (let x = 1001; x <= 1050; x++) fireEvent.pointerMove(right, { clientX: x, pointerId: 1 });
  expect(width()).toBe(896);
  runFrames();
  expect(width()).toBe(996);
  fireEvent.pointerUp(right, { clientX: 1050, pointerId: 1 });

  // From the left side, moving right narrows; never under the minimum.
  fireEvent.pointerDown(left, { button: 0, clientX: 200, pointerId: 1 });
  fireEvent.pointerMove(left, { clientX: 700, pointerId: 1 });
  fireEvent.pointerUp(left, { clientX: 700, pointerId: 1 });
  expect(width()).toBe(CARD_WIDTH.min);
});

test("grabbing a side gives it the focus, so the arrows work on it next", () => {
  const { right } = setup();
  fireEvent.pointerDown(right, { button: 0, clientX: 1000, pointerId: 1 });
  fireEvent.pointerUp(right, { clientX: 1000, pointerId: 1 });
  expect(document.activeElement).toBe(right);
  fireEvent.keyDown(document.activeElement as Element, { key: "Home" });
  expect(width()).toBe(CARD_WIDTH.min);
});

test("a double-click gives back the default width", () => {
  const { right } = setup();
  act(() => useUiStore.getState().setCardWidth(1300));
  fireEvent.doubleClick(right);
  expect(width()).toBe(CARD_WIDTH.default);
});

test("the page takes the width of the setting", () => {
  setup();
  const frame = screen.getByRole("article").parentElement;
  expect(frame?.className).toContain("max-w-[var(--bz-card-width,56rem)]");
  expect(frame?.className).toContain("mx-auto");
});
