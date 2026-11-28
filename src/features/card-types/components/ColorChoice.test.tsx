// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { initI18n } from "@/i18n";
import { customVariants } from "../colors";
import { ColorChoice } from "./ColorChoice";

let frames: FrameRequestCallback[] = [];
beforeAll(async () => {
  await initI18n("fr");
});
beforeEach(() => {
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const runFrames = () =>
  act(() => {
    for (const frame of frames.splice(0)) frame(0);
  });

function setup(initial: string) {
  const onChange = vi.fn();
  const onPreview = vi.fn();
  function Host() {
    const [value, setValue] = useState(initial);
    return (
      <ColorChoice
        label="Couleur"
        value={value}
        onPreview={onPreview}
        onChange={(color) => {
          onChange(color);
          setValue(color);
        }}
      />
    );
  }
  render(<Host />);
  return { onChange, onPreview };
}

const picker = () => screen.getByLabelText(/^Couleur personnalisée/) as HTMLInputElement;

test("the nine swatches stay radio choices, then the custom colour", () => {
  const { onChange } = setup("blue");
  expect(screen.getAllByRole("radio")).toHaveLength(9);
  expect(screen.getByRole("radio", { name: "Bleu" }).getAttribute("data-state")).toBe("checked");
  expect(picker().getAttribute("aria-label")).toBe("Couleur personnalisée");
  fireEvent.click(screen.getByRole("radio", { name: "Vert" }));
  expect(onChange).toHaveBeenCalledWith("green");
});

test("dragging the custom colour shows it once a frame and saves it once, when the picker closes", () => {
  const { onChange, onPreview } = setup("blue");
  for (let i = 0; i < 30; i++) {
    fireEvent.input(picker(), { target: { value: `#10${(10 + i).toString(16)}00` } });
  }
  expect(onPreview).not.toHaveBeenCalled();
  runFrames();
  expect(onPreview).toHaveBeenCalledTimes(1);
  expect(onPreview).toHaveBeenLastCalledWith("#102700");
  expect(onChange).not.toHaveBeenCalled();
  // The swatch already shows the dragged colour, no palette color is checked.
  expect(picker().getAttribute("aria-label")).toBe("Couleur personnalisée (#102700)");
  expect(screen.getAllByRole("radio").some((r) => r.getAttribute("data-state") === "checked")).toBe(
    false,
  );

  fireEvent.input(picker(), { target: { value: "#3366CC" } });
  fireEvent(picker(), new Event("change"));
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenCalledWith("#3366cc");
  // Leaving the field afterwards saves nothing more.
  fireEvent.blur(picker());
  runFrames();
  expect(onChange).toHaveBeenCalledTimes(1);
});

test("a colour dragged then left by Tab is saved on blur", () => {
  const { onChange } = setup("#3366cc");
  fireEvent.input(picker(), { target: { value: "#aa2200" } });
  fireEvent.blur(picker());
  expect(onChange).toHaveBeenCalledWith("#aa2200");
});

test("the custom swatch shows the saved free colour in its readable variant", () => {
  setup("#3366cc");
  const { light } = customVariants("#3366cc");
  expect(picker().value).toBe("#3366cc");
  const dot = picker().parentElement?.querySelector("span > span > span") as HTMLElement;
  expect(dot.style.background).toContain(light);
  expect(picker().parentElement?.getAttribute("data-state")).toBe("checked");
});

test("closing the panel while dragging keeps the colour", () => {
  const onChange = vi.fn();
  const { unmount } = render(<ColorChoice label="Couleur" value="blue" onChange={onChange} />);
  fireEvent.input(picker(), { target: { value: "#00aa55" } });
  unmount();
  expect(onChange).toHaveBeenCalledWith("#00aa55");
});
