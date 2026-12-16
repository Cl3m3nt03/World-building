// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { renderAt, setUpWorld, state, strip, T1, T2, tab, tearDownWorld, world } from "./testWorld";

beforeEach(setUpWorld);
afterEach(tearDownWorld);

test("the saved tabs come back with the world, none active outside World", async () => {
  await renderAt("/world/demo/home");
  await waitFor(() => expect(tab("Boromir")).toBeTruthy());
  expect(
    within(strip())
      .getAllByRole("tab")
      .map((item) => item.getAttribute("aria-label")),
  ).toEqual(["Aragorn", "Boromir"]);
  // On Home, no tab is marked active, but World keeps its active tab.
  expect(tab("Boromir").getAttribute("aria-selected")).toBe("false");
  expect(state().active).toBe(T2);
  // One tab stop for the whole list.
  expect(tab("Boromir").tabIndex).toBe(-1);
  expect(tab("Aragorn").tabIndex).toBe(0);
});

test("back to World from Home shows its active tab", async () => {
  const router = await renderAt("/world/demo/home");
  await waitFor(() => expect(tab("Boromir")).toBeTruthy());

  fireEvent.click(screen.getByRole("tab", { name: "Monde" }));

  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/world/demo/world/card/boromir"),
  );
  await waitFor(() => expect(tab("Boromir").getAttribute("aria-selected")).toBe("true"));
});

/** A real click on a space: Radix switches on press, then the click comes. */
function press(element: HTMLElement) {
  fireEvent.pointerDown(element, { button: 0 });
  fireEvent.mouseDown(element, { button: 0 });
  fireEvent.pointerUp(element, { button: 0 });
  fireEvent.mouseUp(element, { button: 0 });
  fireEvent.click(element, { button: 0, detail: 1 });
}

test("pressed with the mouse, « Monde » from Home shows the active tab, not World's home", async () => {
  const router = await renderAt("/world/demo/home");
  await waitFor(() => expect(tab("Boromir")).toBeTruthy());

  press(screen.getByRole("tab", { name: "Monde" }));

  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/world/demo/world/card/boromir"),
  );
  await waitFor(() => expect(state().active).toBe(T2));
  // Pressed again, from the document: World's home (#583).
  await screen.findByLabelText("Nom de la fiche");
  press(screen.getByRole("tab", { name: "Monde" }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world"));
  expect(state().active).toBe(null);
});

test("a second click on « Monde » shows World's home without closing a tab (#583)", async () => {
  const router = await renderAt("/world/demo/world/card/boromir");
  await screen.findByLabelText("Nom de la fiche");

  fireEvent.click(screen.getByRole("tab", { name: "Monde" }));

  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world"));
  expect(state()).toEqual({ tabs: world.saved.tabs, active: null });
});

test("a click on a tab shows its document; a document opened fills the active tab", async () => {
  const router = await renderAt("/world/demo/world/card/boromir");
  await screen.findByLabelText("Nom de la fiche");

  fireEvent.click(tab("Aragorn"));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/world/demo/world/card/aragorn"),
  );
  expect(state().active).toBe(T1);

  // Opened from elsewhere (the sidebar, a link): in the active tab.
  await act(() =>
    router.navigate({
      to: "/world/$worldId/world/card/$cardId",
      params: { worldId: "demo", cardId: "gimli" },
    }),
  );
  expect(state()).toEqual({
    tabs: [
      { id: T1, document: "gimli" },
      { id: T2, document: "boromir" },
    ],
    active: T1,
  });

  // A document that has a tab activates it: never two tabs for one document.
  await act(() =>
    router.navigate({
      to: "/world/$worldId/world/card/$cardId",
      params: { worldId: "demo", cardId: "boromir" },
    }),
  );
  expect(state().tabs).toHaveLength(2);
  expect(state().active).toBe(T2);
});

test("a deep link opens its document in a tab of its own", async () => {
  await renderAt("/world/demo/world/card/gimli");
  await screen.findByLabelText("Nom de la fiche");
  const { tabs, active } = state();
  expect(tabs.map((item) => item.document)).toEqual(["aragorn", "boromir", "gimli"]);
  expect(active).toBe(tabs[2]?.id);
});

test("« + » opens an empty tab on World's home, which a document then fills", async () => {
  const router = await renderAt("/world/demo/world/card/aragorn");
  await screen.findByLabelText("Nom de la fiche");

  fireEvent.click(screen.getByRole("button", { name: "Ouvrir un nouvel onglet" }));

  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world"));
  expect(tab("Nouvel onglet").getAttribute("aria-selected")).toBe("true");
  expect(state().tabs.map((item) => item.document)).toEqual(["aragorn", null, "boromir"]);

  await act(() =>
    router.navigate({
      to: "/world/$worldId/world/card/$cardId",
      params: { worldId: "demo", cardId: "gimli" },
    }),
  );
  expect(state().tabs.map((item) => item.document)).toEqual(["aragorn", "gimli", "boromir"]);
});

test("closing the active tab shows its right neighbour, and the tabs are saved", async () => {
  world.saved = { ...world.saved, active: T1 };
  const router = await renderAt("/world/demo/world/card/aragorn");
  await screen.findByLabelText("Nom de la fiche");

  fireEvent.keyDown(tab("Aragorn"), { key: "Delete" });

  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/world/demo/world/card/boromir"),
  );
  expect(state()).toEqual({ tabs: [{ id: T2, document: "boromir" }], active: T2 });
  // Saved a moment later, once.
  await waitFor(() =>
    expect(world.writes).toEqual([{ tabs: [{ id: T2, document: "boromir" }], active: T2 }]),
  );
});

test("the arrow keys move the focus along the tabs, Enter shows the tab", async () => {
  const router = await renderAt("/world/demo/world/card/boromir");
  await screen.findByLabelText("Nom de la fiche");
  tab("Boromir").focus();

  fireEvent.keyDown(tab("Boromir"), { key: "ArrowRight" });
  expect(document.activeElement).toBe(tab("Aragorn"));
  fireEvent.keyDown(tab("Aragorn"), { key: "Enter" });

  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/world/demo/world/card/aragorn"),
  );
});

test("past twenty tabs, a document opens in the active tab with a message", async () => {
  world.saved = {
    tabs: Array.from({ length: 20 }, (_, index) => ({
      id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      document: index === 0 ? "aragorn" : null,
    })),
    active: null,
  };
  const router = await renderAt("/world/demo/world");
  await waitFor(() => expect(state().tabs).toHaveLength(20));

  await act(() =>
    router.navigate({
      to: "/world/$worldId/world/card/$cardId",
      params: { worldId: "demo", cardId: "gimli" },
    }),
  );

  expect(state().tabs).toHaveLength(20);
  expect(state().tabs.at(-1)?.document).toBe("gimli");
  expect(
    await screen.findByText("20 onglets au plus : le document s'ouvre dans l'onglet actif."),
  ).toBeTruthy();
});
