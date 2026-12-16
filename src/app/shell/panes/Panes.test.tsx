// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PaneActiveContext, useDocumentTabs, useIsActivePane } from "@/features/document-tabs";
import { renderAt, setUpWorld, state, T1, T2, tab, tearDownWorld, world } from "../tabs/testWorld";

const T3 = "00000000-0000-4000-8000-000000000003";

beforeEach(() => {
  setUpWorld();
  world.saved = {
    tabs: [
      { id: T1, document: "aragorn" },
      { id: T2, document: "boromir" },
      { id: T3, document: "gimli" },
    ],
    active: T1,
  };
});
afterEach(tearDownWorld);

const panes = () => [...document.querySelectorAll<HTMLElement>("[data-pane]")];
const paneTabs = () => panes().map((pane) => pane.dataset.pane);

async function openSideBySide() {
  const router = await renderAt("/world/demo/world/card/aragorn");
  await screen.findByLabelText("Nom de la fiche");
  // jsdom lays nothing out: a document area of 100 rem.
  useDocumentTabs.setState({ areaWidth: 100 });
  fireEvent.contextMenu(tab("Boromir"));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Afficher à droite" }));
  await waitFor(() => expect(paneTabs()).toEqual([T1, T2]));
  return router;
}

test("« Afficher à droite » shows a tab in a pane beside the active one, which it becomes", async () => {
  const router = await openSideBySide();

  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/world/demo/world/card/boromir"),
  );
  expect(panes()[1]?.dataset.active).toBe("true");
  // Each pane shows its own card.
  await waitFor(() =>
    expect(
      screen.getAllByLabelText("Nom de la fiche").map((field) => (field as HTMLInputElement).value),
    ).toEqual(["Aragorn", "Boromir"]),
  );
  // Saved with the tabs.
  await waitFor(() =>
    expect(world.writes.at(-1)?.panes?.map((pane) => pane.tab)).toEqual([T1, T2]),
  );
});

test("a press in another pane makes it active: the route follows, no history entry", async () => {
  const router = await openSideBySide();
  const length = router.history.length;

  fireEvent.pointerDown(panes()[0] as HTMLElement);

  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/world/demo/world/card/aragorn"),
  );
  expect(router.history.length).toBe(length);
  expect(state().active).toBe(T1);
});

test("a tab in no pane shows in the active pane; closing a pane's tab closes the pane", async () => {
  const router = await openSideBySide();

  fireEvent.click(tab("Gimli"));
  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world/card/gimli"));
  expect(paneTabs()).toEqual([T1, T3]);

  await act(() => fireEvent.keyDown(window, { key: "w", ctrlKey: true }));
  await waitFor(() => expect(panes()).toHaveLength(0));
  expect(state().tabs.map((item) => item.id)).toEqual([T1, T2]);
});

test("« Retirer du côte à côte » closes the pane, the tab stays", async () => {
  await openSideBySide();

  fireEvent.click(screen.getByRole("button", { name: "Retirer « Boromir » du côte à côte" }));

  await waitFor(() => expect(panes()).toHaveLength(0));
  expect(state().tabs).toHaveLength(3);
  expect(state().active).toBe(T1);
});

test("a document of the sidebar dropped on a pane's side opens in a pane there", async () => {
  const router = await renderAt("/world/demo/world/card/aragorn");
  await screen.findByLabelText("Nom de la fiche");
  const area = document.querySelector<HTMLElement>("[data-document-area]");
  expect(area).toBeTruthy();
  vi.spyOn(area as HTMLElement, "getBoundingClientRect").mockReturnValue(
    new DOMRect(300, 60, 800, 700),
  );
  useDocumentTabs.setState({ areaWidth: 50 });

  // Over its right quarter: the zone lights up.
  act(() => useDocumentTabs.getState().setPaneDrag({ document: "gimli", x: 1050, y: 300 }));
  expect(document.querySelector("[data-pane-drop]")?.getAttribute("data-pane-drop")).toBe("right");
  // In the middle: nothing.
  act(() => useDocumentTabs.getState().setPaneDrag({ document: "gimli", x: 700, y: 300 }));
  expect(document.querySelector("[data-pane-drop]")).toBeNull();

  let dropped = false;
  act(() => {
    dropped =
      useDocumentTabs.getState().paneDrop?.({ document: "gimli", x: 1050, y: 300 }) ?? false;
    useDocumentTabs.getState().setPaneDrag(null);
  });
  expect(dropped).toBe(true);
  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world/card/gimli"));
  await waitFor(() => expect(paneTabs()).toEqual([T1, T3]));
});

test("only the active pane's editor acts on the keys it listens to on the window", () => {
  const heard: string[] = [];
  function Editor({ name }: { name: string }) {
    const isActivePane = useIsActivePane();
    useEffect(() => {
      const onKey = () => {
        if (isActivePane()) heard.push(name);
      };
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }, [isActivePane, name]);
    return null;
  }
  render(
    <>
      <PaneActiveContext value>
        <Editor name="active" />
      </PaneActiveContext>
      <PaneActiveContext value={false}>
        <Editor name="other" />
      </PaneActiveContext>
      {/* Outside a side by side: the one document is always active. */}
      <Editor name="alone" />
    </>,
  );
  fireEvent.keyDown(window, { key: "Delete" });
  expect(heard.sort()).toEqual(["active", "alone"]);
});
