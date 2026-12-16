// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { SearchHit } from "@/lib/bindings";
import {
  DOCUMENTS,
  renderAt,
  setUpWorld,
  state,
  T1,
  T2,
  tearDownWorld,
  treeDocument,
  world,
} from "./testWorld";

beforeEach(() => {
  setUpWorld();
  // Aragorn's tab is active, Boromir's beside it.
  world.saved = { ...world.saved, active: T1 };
});
afterEach(tearDownWorld);

const row = (name: string) =>
  within(screen.getByRole("tree", { name: "Documents du monde" })).getByRole("treeitem", {
    name,
  });
const documents = () => state().tabs.map((tab) => tab.document);

async function openWorld() {
  const router = await renderAt("/world/demo/world/card/aragorn");
  await screen.findByLabelText("Nom de la fiche");
  await screen.findByRole("tree", { name: "Documents du monde" });
  return router;
}

test("a click in the sidebar opens in the active tab, Ctrl+click in a new tab beside it", async () => {
  const router = await openWorld();

  fireEvent.click(row("Gimli"), { ctrlKey: true });

  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world/card/gimli"));
  expect(documents()).toEqual(["aragorn", "gimli", "boromir"]);
  expect(state().active).not.toBe(T1);

  // A plain click: the active tab (Gimli's) takes it.
  fireEvent.click(row("Aragorn"));
  await waitFor(() => expect(state().active).toBe(T1));
  expect(documents()).toEqual(["aragorn", "gimli", "boromir"]);
});

test("a middle click on a row opens in a new tab", async () => {
  world.extra = (command) =>
    command === "document_tree"
      ? { folders: [], documents: [...DOCUMENTS, treeDocument("legolas", "Legolas")] }
      : undefined;
  const router = await openWorld();

  fireEvent.mouseDown(row("Legolas"), { button: 1 });
  fireEvent(row("Legolas"), new MouseEvent("auxclick", { bubbles: true, button: 1 }));

  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/world/demo/world/card/legolas"),
  );
  expect(documents()).toEqual(["aragorn", "legolas", "boromir"]);
});

test("Ctrl+Enter on a row opens in a new tab; a document with a tab only activates it", async () => {
  await openWorld();
  row("Gimli").focus();

  fireEvent.keyDown(row("Gimli"), { key: "Enter", ctrlKey: true });
  await waitFor(() => expect(documents()).toEqual(["aragorn", "gimli", "boromir"]));

  // Boromir has a tab: Ctrl+Enter makes no second one.
  fireEvent.keyDown(row("Boromir"), { key: "Enter", ctrlKey: true });
  await waitFor(() => expect(state().active).toBe(T2));
  expect(documents()).toEqual(["aragorn", "gimli", "boromir"]);
});

test("« Ouvrir dans un nouvel onglet » in a document's menu", async () => {
  await openWorld();

  fireEvent.contextMenu(row("Gimli"));
  fireEvent.click(await screen.findByRole("menuitem", { name: /Ouvrir dans un nouvel onglet/ }));

  await waitFor(() => expect(documents()).toEqual(["aragorn", "gimli", "boromir"]));
});

test("Ctrl+click on a search result opens it in a new tab", async () => {
  const hit: SearchHit = {
    id: "gimli",
    kind: "card",
    title: [{ text: "Gimli", matched: false }],
    typeId: null,
    imageAssetId: null,
    match: { kind: "name" },
  };
  world.extra = (command) => (command === "search_documents" ? [hit] : undefined);
  await openWorld();

  fireEvent.change(screen.getByRole("combobox"), { target: { value: "gim" } });
  fireEvent.click(await screen.findByRole("option", { name: /Gimli/ }), { ctrlKey: true });

  await waitFor(() => expect(documents()).toEqual(["aragorn", "gimli", "boromir"]));
});

test("a new document opens in a new tab", async () => {
  const graph = treeDocument("chart", "Graphe sans titre", "graph");
  let created = false;
  world.extra = (command) => {
    if (command === "create_graph") {
      created = true;
      return { id: "chart", title: graph.title };
    }
    if (command === "document_tree" && created) {
      return { folders: [], documents: [...DOCUMENTS, graph] };
    }
    return undefined;
  };
  const router = await renderAt("/world/demo/world");
  await screen.findByText("Commencer avec…");
  // From World's home with no tab active.
  expect(state().active).toBe(null);

  fireEvent.click(screen.getByRole("button", { name: "Graphe" }));

  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world/graph/chart"));
  expect(documents()).toEqual(["aragorn", "boromir", "chart"]);

  // From a document: right of its tab, which stays as it was.
  await act(() =>
    router.navigate({
      to: "/world/$worldId/world/card/$cardId",
      params: { worldId: "demo", cardId: "aragorn" },
    }),
  );
  expect(state().active).toBe(T1);
});
