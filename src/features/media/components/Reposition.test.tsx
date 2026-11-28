// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { initI18n } from "@/i18n";
import type { ImageFocus } from "@/lib/bindings";
import { RepositionLayer, useReposition } from "./Reposition";

let frames: FrameRequestCallback[] = [];
beforeAll(async () => {
  await initI18n("fr");
});
beforeEach(() => {
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => {});
  HTMLElement.prototype.setPointerCapture = () => {};
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const runFrames = () =>
  act(() => {
    for (const frame of frames.splice(0)) frame(0);
  });

function setup(initial: ImageFocus | null = null) {
  const onSave = vi.fn();
  function Banner() {
    const [saved, setSaved] = useState(initial);
    const state = useReposition(saved, (focus) => {
      onSave(focus);
      setSaved(focus);
    });
    const image = useRef<HTMLImageElement>(null);
    return (
      <div>
        <img
          ref={image}
          alt="bannière"
          style={{ objectPosition: `${state.shown.x}% ${state.shown.y}%` }}
        />
        <button type="button" aria-label="Ajuster" onClick={state.start} />
        <RepositionLayer state={state} image={image} />
      </div>
    );
  }
  render(<Banner />);
  const img = screen.getByAltText("bannière") as HTMLImageElement;
  Object.defineProperty(img, "naturalWidth", { value: 2000 });
  Object.defineProperty(img, "naturalHeight", { value: 1000 });
  return { onSave, img, opener: screen.getByRole("button", { name: "Ajuster" }) };
}

const layer = () => screen.getByRole("application", { name: "Partie visible de l'image" });

test("a banner without a focal point shows its centre, and no layer until asked", () => {
  const { img } = setup();
  expect(img.style.objectPosition).toBe("50% 50%");
  expect(screen.queryByRole("application")).toBeNull();
});

test("the arrows move the visible part, Enter keeps it once and gives the focus back", () => {
  const { onSave, img, opener } = setup({ x: 50, y: 50 });
  opener.focus();
  fireEvent.click(opener);
  // jsdom lays nothing out (a 0×0 frame): both axes move.
  expect(document.activeElement).toBe(layer());
  fireEvent.keyDown(layer(), { key: "ArrowUp" });
  fireEvent.keyDown(layer(), { key: "ArrowLeft", shiftKey: true });
  expect(img.style.objectPosition).toBe("30% 45%");
  expect(screen.getByText("Horizontal 30 %, vertical 45 %")).toBeTruthy();
  expect(onSave).not.toHaveBeenCalled();
  fireEvent.keyDown(layer(), { key: "Enter" });
  expect(onSave).toHaveBeenCalledTimes(1);
  expect(onSave).toHaveBeenCalledWith({ x: 30, y: 45 });
  expect(screen.queryByRole("application")).toBeNull();
  runFrames();
  expect(document.activeElement).toBe(opener);
});

test("Escape puts the saved part back without saving", () => {
  const { onSave, img, opener } = setup({ x: 20, y: 80 });
  fireEvent.click(opener);
  fireEvent.keyDown(layer(), { key: "ArrowRight" });
  expect(img.style.objectPosition).toBe("25% 80%");
  fireEvent.keyDown(layer(), { key: "Escape" });
  expect(onSave).not.toHaveBeenCalled();
  expect(img.style.objectPosition).toBe("20% 80%");
});

test("dragging moves the image once a frame; Done unchanged saves nothing", () => {
  const { onSave, img, opener } = setup();
  fireEvent.click(opener);
  layer().getBoundingClientRect = () => ({ width: 400, height: 100 }) as DOMRect;
  fireEvent.pointerDown(layer(), { button: 0, clientX: 100, clientY: 50, pointerId: 1 });
  for (let y = 51; y <= 75; y++)
    fireEvent.pointerMove(layer(), { clientX: 100, clientY: y, pointerId: 1 });
  expect(img.style.objectPosition).toBe("50% 50%");
  runFrames();
  // 400×200 drawn in 400×100: 25 px down is a quarter of the 100 px overflow.
  expect(img.style.objectPosition).toBe("50% 25%");
  fireEvent.pointerUp(layer(), { pointerId: 1 });
  fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
  expect(onSave).not.toHaveBeenCalled();

  fireEvent.click(opener);
  fireEvent.click(screen.getByRole("button", { name: "Terminé" }));
  expect(onSave).not.toHaveBeenCalled();
});

test("the arrows leave alone an axis the image does not overflow", () => {
  const { img, opener } = setup();
  fireEvent.click(opener);
  // 2000×1000 in 400×100: drawn 400×200, it only overflows down.
  layer().getBoundingClientRect = () => ({ width: 400, height: 100 }) as DOMRect;
  fireEvent.keyDown(layer(), { key: "ArrowRight" });
  fireEvent.keyDown(layer(), { key: "ArrowDown" });
  expect(img.style.objectPosition).toBe("50% 55%");
});
