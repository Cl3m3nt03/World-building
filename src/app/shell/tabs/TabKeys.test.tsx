// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { renderAt, setUpWorld, state, T1, T2, tab, tearDownWorld, world } from "./testWorld";

const T3 = "00000000-0000-4000-8000-000000000003";

beforeEach(() => {
  setUpWorld();
  world.saved = {
    tabs: [
      { id: T1, document: "aragorn" },
      { id: T2, document: "boromir" },
      { id: T3, document: "gimli" },
    ],
    active: T2,
  };
});
afterEach(tearDownWorld);

const documents = () => state().tabs.map((item) => item.document);
const key = (init: KeyboardEventInit) => act(() => fireEvent.keyDown(window, init));

async function openWorld() {
  const router = await renderAt("/world/demo/world/card/boromir");
  await screen.findByLabelText("Nom de la fiche");
  return router;
}

test("Ctrl+W closes the active tab and shows its neighbour; Ctrl+Shift+T reopens it", async () => {
  const router = await openWorld();

  await key({ key: "w", ctrlKey: true });
  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world/card/gimli"));
  expect(documents()).toEqual(["aragorn", "gimli"]);

  await key({ key: "T", ctrlKey: true, shiftKey: true });
  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/world/demo/world/card/boromir"),
  );
  expect(documents()).toEqual(["aragorn", "boromir", "gimli"]);
  expect(state().active).toBe(T2);

  // Nothing left to reopen: a message says so.
  await key({ key: "T", ctrlKey: true, shiftKey: true });
  expect(await screen.findByText("Aucun onglet fermé à rouvrir.")).toBeTruthy();
});

test("Ctrl+Tab and Ctrl+Shift+Tab, Ctrl+PageDown and Ctrl+PageUp go round the tabs", async () => {
  const router = await openWorld();
  const at = (card: string) =>
    waitFor(() => expect(router.state.location.pathname).toBe(`/world/demo/world/card/${card}`));

  await key({ key: "Tab", ctrlKey: true });
  await at("gimli");
  await key({ key: "Tab", ctrlKey: true });
  await at("aragorn");
  await key({ key: "Tab", ctrlKey: true, shiftKey: true });
  await at("gimli");
  await key({ key: "PageUp", ctrlKey: true });
  await at("boromir");
  await key({ key: "PageDown", ctrlKey: true });
  await at("gimli");
});

test("outside World, the tab shortcuts do nothing", async () => {
  await renderAt("/world/demo/home");
  await waitFor(() => expect(tab("Boromir")).toBeTruthy());

  await key({ key: "w", ctrlKey: true });

  expect(documents()).toEqual(["aragorn", "boromir", "gimli"]);
});

test("Ctrl+Shift+arrows move the focused tab, which keeps the focus", async () => {
  await openWorld();
  tab("Aragorn").focus();

  fireEvent.keyDown(tab("Aragorn"), { key: "ArrowRight", ctrlKey: true, shiftKey: true });

  expect(documents()).toEqual(["boromir", "aragorn", "gimli"]);
  await waitFor(() => expect(document.activeElement).toBe(tab("Aragorn")));
  // Already first: Ctrl+Shift+Left twice leaves it first.
  fireEvent.keyDown(tab("Aragorn"), { key: "ArrowLeft", ctrlKey: true, shiftKey: true });
  fireEvent.keyDown(tab("Aragorn"), { key: "ArrowLeft", ctrlKey: true, shiftKey: true });
  expect(documents()).toEqual(["aragorn", "boromir", "gimli"]);
});

test("a middle click closes a tab", async () => {
  await openWorld();

  fireEvent(tab("Gimli"), new MouseEvent("auxclick", { bubbles: true, button: 1 }));

  expect(documents()).toEqual(["aragorn", "boromir"]);
  expect(state().active).toBe(T2);
});

test("a tab's menu closes the other tabs or moves it", async () => {
  const router = await openWorld();

  fireEvent.contextMenu(tab("Gimli"));
  fireEvent.click(await screen.findByRole("menuitem", { name: /Déplacer vers la gauche/ }));
  expect(documents()).toEqual(["aragorn", "gimli", "boromir"]);

  fireEvent.contextMenu(tab("Aragorn"));
  expect(
    (await screen.findByRole("menuitem", { name: /Déplacer vers la gauche/ })).getAttribute(
      "aria-disabled",
    ),
  ).toBe("true");
  fireEvent.click(screen.getByRole("menuitem", { name: /Fermer les autres onglets/ }));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/world/demo/world/card/aragorn"),
  );
  expect(documents()).toEqual(["aragorn"]);
});
