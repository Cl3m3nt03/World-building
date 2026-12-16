// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import type { MapText } from "@/lib/bindings";
import { createQueryClient } from "@/lib/query";
import { TextPanel } from "./components/TextPanel";
import { ZonePanel } from "./components/ZonePanel";
import { newZone } from "./zones";

// The panel links to the zone's card; no router here.
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  useParams: () => ({ worldId: "w1" }),
}));

afterEach(cleanup);

const TEXT: MapText = {
  id: "t1",
  layerId: "l1",
  x: 10,
  y: 10,
  text: "Gondor",
  style: { font: "serif", size: 28, spacing: 0, arc: 0, scaleWithZoom: false },
};

/** Mirrors the page: every change is saved and fed back as the new prop. */
function Harness({ onSave }: { onSave: (text: MapText) => void }) {
  const [text, setText] = useState(TEXT);
  return (
    <TextPanel
      text={text}
      layers={[{ id: "l1", name: "Calque 1", visible: true }]}
      autoFocus={false}
      onChange={(patch) => {
        const next = { ...text, ...patch };
        setText(next);
        onSave(next);
      }}
      onDelete={() => {}}
    />
  );
}

test("typing a font size applies and saves it, partial values included", () => {
  const onSave = vi.fn();
  render(<Harness onSave={onSave} />);
  const field = screen.getByLabelText<HTMLInputElement>("Taille");

  // Clearing then typing "4" (below the minimum) must not reset the field.
  fireEvent.change(field, { target: { value: "" } });
  fireEvent.change(field, { target: { value: "4" } });
  expect(field.value).toBe("4");
  fireEvent.change(field, { target: { value: "42" } });

  expect(onSave).toHaveBeenLastCalledWith(
    expect.objectContaining({ style: expect.objectContaining({ size: 42 }) }),
  );
  expect(field.value).toBe("42");
});

test("an out-of-range size is clamped when leaving the field", () => {
  const onSave = vi.fn();
  render(<Harness onSave={onSave} />);
  const field = screen.getByLabelText<HTMLInputElement>("Taille");

  fireEvent.change(field, { target: { value: "500" } });
  expect(field.value).toBe("500");
  fireEvent.blur(field);

  expect(field.value).toBe("200");
  expect(onSave).toHaveBeenLastCalledWith(
    expect.objectContaining({ style: expect.objectContaining({ size: 200 }) }),
  );
});

test.each([
  ["text", () => <Harness onSave={() => {}} />],
  [
    "zone",
    () => (
      <QueryClientProvider client={createQueryClient()}>
        <ZonePanel
          zone={newZone("l1", [])}
          card={undefined}
          layers={[{ id: "l1", name: "Calque 1", visible: true }]}
          onChange={() => {}}
          onDelete={() => {}}
        />
      </QueryClientProvider>
    ),
  ],
])("the font of a %s shrinks to its column, beside the size (#645)", (_, panel) => {
  render(panel());
  const font = screen.getByRole("combobox", { name: "Police" });

  // jsdom has no layout: the trigger fills a column that may shrink under
  // the width of the font's name.
  expect(font.classList.contains("w-full")).toBe(true);
  expect(font.classList.contains("w-fit")).toBe(false);
  expect(font.parentElement?.classList.contains("min-w-0")).toBe(true);
  expect(font.parentElement?.parentElement?.className).toContain("minmax(0,1fr)");
});
