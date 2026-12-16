import { describe, expect, test } from "vitest";
import { insertTab, type TabsState } from "./model";
import {
  MAX_PANES,
  NO_PANES,
  type PanesState,
  reconcile,
  removePane,
  resize,
  roomForAnother,
  showBeside,
} from "./panes";

const tabs = (active: string | null, ...ids: string[]): TabsState => ({
  tabs: ids.map((id) => ({ id, document: `d-${id}` })),
  active,
});
const layout = (focus: number, ...ids: string[]): PanesState => ({
  panes: ids.map((tab) => ({ tab, size: 100 / ids.length })),
  focus,
});
const shown = (state: PanesState) => state.panes.map((pane) => pane.tab);

describe("showing a tab beside the active one", () => {
  test("without a layout, the active tab and it make the first two panes", () => {
    const next = showBeside(NO_PANES, tabs("a", "a", "b"), "b", "right");
    expect(shown(next as PanesState)).toEqual(["a", "b"]);
    expect(next?.focus).toBe(1);
    expect(shown(showBeside(NO_PANES, tabs("a", "a", "b"), "b", "left") as PanesState)).toEqual([
      "b",
      "a",
    ]);
  });

  test("beside another pane than the active one, when dropped there", () => {
    const next = showBeside(layout(0, "a", "b"), tabs("a", "a", "b", "c"), "c", "left", "b");
    expect(shown(next as PanesState)).toEqual(["a", "c", "b"]);
  });

  test("a tab already in a pane moves, its old pane closes", () => {
    const next = showBeside(layout(0, "a", "b", "c"), tabs("a", "a", "b", "c"), "c", "left");
    expect(shown(next as PanesState)).toEqual(["c", "a", "b"]);
  });

  test("refused with no active tab, beside itself, or past three panes", () => {
    expect(showBeside(NO_PANES, tabs(null, "a", "b"), "b", "right")).toBeNull();
    expect(showBeside(NO_PANES, tabs("a", "a"), "a", "right")).toBeNull();
    const three = layout(0, "a", "b", "c");
    expect(three.panes).toHaveLength(MAX_PANES);
    expect(showBeside(three, tabs("a", "a", "b", "c", "d"), "d", "right")).toBeNull();
  });
});

describe("the layout follows the tabs", () => {
  test("a closed tab leaves its pane, the others share its room", () => {
    const next = reconcile(layout(0, "a", "b", "c"), tabs("a", "a", "c"));
    expect(shown(next)).toEqual(["a", "c"]);
    expect(next.panes.map((pane) => pane.size)).toEqual([50, 50]);
    // Under two panes: no side by side.
    expect(reconcile(layout(0, "a", "b"), tabs("a", "a"))).toEqual(NO_PANES);
  });

  test("the active tab, in no pane, takes the focused pane's place", () => {
    const next = reconcile(layout(1, "a", "b"), tabs("c", "a", "b", "c"));
    expect(shown(next)).toEqual(["a", "c"]);
    expect(next.focus).toBe(1);
  });

  test("the active tab in a pane makes it the focused one", () => {
    expect(reconcile(layout(0, "a", "b"), tabs("b", "a", "b")).focus).toBe(1);
  });

  test("with none active (World's home), the layout is kept", () => {
    const state = layout(1, "a", "b");
    expect(reconcile(state, tabs(null, "a", "b"))).toEqual(state);
  });
});

test("« Retirer du côte à côte » closes the pane; under two, no side by side", () => {
  expect(shown(removePane(layout(2, "a", "b", "c"), "b"))).toEqual(["a", "c"]);
  expect(removePane(layout(0, "a", "b"), "a")).toEqual(NO_PANES);
});

test("the handles' sizes are kept, brought back to 100", () => {
  const next = resize(layout(0, "a", "b"), [30, 90]);
  expect(next.panes.map((pane) => Math.round(pane.size))).toEqual([25, 75]);
});

test("a pane more fits when each would keep 22 rem", () => {
  expect(roomForAnother(NO_PANES, 44)).toBe(true);
  expect(roomForAnother(NO_PANES, 43)).toBe(false);
  expect(roomForAnother(layout(0, "a", "b"), 66)).toBe(true);
  expect(roomForAnother(layout(0, "a", "b"), 60)).toBe(false);
  expect(roomForAnother(layout(0, "a", "b", "c"), 200)).toBe(false);
});

test("a tab dropped beside a pane is added right of it, not made active", () => {
  const { state, id } = insertTab(tabs("a", "a", "b"), "d-x", "a", () => "x");
  expect(id).toBe("x");
  expect(state.tabs.map((tab) => tab.id)).toEqual(["a", "x", "b"]);
  expect(state.active).toBe("a");
});
