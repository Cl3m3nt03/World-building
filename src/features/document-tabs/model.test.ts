import { describe, expect, test } from "vitest";
import {
  activate,
  addEmptyTab,
  closeTab,
  MAX_TABS,
  NO_TABS,
  openDocument,
  readTabs,
  showHome,
  type TabsState,
} from "./model";

/** Ids t1, t2… in the order they are made. */
function ids() {
  let next = 0;
  return () => `t${++next}`;
}

const tabs = (...documents: (string | null)[]): TabsState["tabs"] =>
  documents.map((document, index) => ({ id: `s${index + 1}`, document }));

describe("opening a document", () => {
  test("with no tab, it opens in a new one, made active", () => {
    const { state, full } = openDocument(NO_TABS, "a", {}, ids());
    expect(state).toEqual({ tabs: [{ id: "t1", document: "a" }], active: "t1" });
    expect(full).toBe(false);
  });

  test("a click opens it in the active tab", () => {
    const state = { tabs: tabs("a", "b"), active: "s1" };
    expect(openDocument(state, "c", {}, ids()).state).toEqual({
      tabs: [
        { id: "s1", document: "c" },
        { id: "s2", document: "b" },
      ],
      active: "s1",
    });
  });

  test("an empty active tab takes the document", () => {
    const state = { tabs: tabs("a", null), active: "s2" };
    expect(openDocument(state, "c", {}, ids()).state.tabs[1]).toEqual({ id: "s2", document: "c" });
  });

  test("a new tab goes right of the active one", () => {
    const state = { tabs: tabs("a", "b", "c"), active: "s2" };
    const { state: next } = openDocument(state, "d", { newTab: true }, ids());
    expect(next.tabs.map((tab) => tab.document)).toEqual(["a", "b", "d", "c"]);
    expect(next.active).toBe("t1");
  });

  test("an empty active tab takes the document even for a new tab", () => {
    const state = { tabs: tabs("a", null), active: "s2" };
    expect(openDocument(state, "c", { newTab: true }, ids()).state).toEqual({
      tabs: [
        { id: "s1", document: "a" },
        { id: "s2", document: "c" },
      ],
      active: "s2",
    });
  });

  test("with no tab active (World's home), it opens in a new tab at the end", () => {
    const state = { tabs: tabs("a", "b"), active: null };
    const { state: next } = openDocument(state, "c", {}, ids());
    expect(next.tabs.map((tab) => tab.document)).toEqual(["a", "b", "c"]);
    expect(next.active).toBe("t1");
  });

  test("a document already in a tab activates that tab, even for a new tab", () => {
    const state = { tabs: tabs("a", "b"), active: "s1" };
    expect(openDocument(state, "b", {}, ids()).state).toEqual({ ...state, active: "s2" });
    expect(openDocument(state, "b", { newTab: true }, ids()).state).toEqual({
      ...state,
      active: "s2",
    });
  });

  test("at the limit, a new tab opens the document in the active tab, and says so", () => {
    const full = tabs(...Array.from({ length: MAX_TABS }, (_, index) => `d${index}`));
    const { state, full: held } = openDocument(
      { tabs: full, active: "s3" },
      "x",
      { newTab: true },
      ids(),
    );
    expect(held).toBe(true);
    expect(state.tabs).toHaveLength(MAX_TABS);
    expect(state.tabs[2]).toEqual({ id: "s3", document: "x" });
    expect(state.active).toBe("s3");

    // None active: the last tab takes it.
    const { state: last } = openDocument({ tabs: full, active: null }, "y", {}, ids());
    expect(last.tabs.at(-1)).toEqual({ id: `s${MAX_TABS}`, document: "y" });
    expect(last.active).toBe(`s${MAX_TABS}`);
  });
});

describe("World's home", () => {
  test("no document tab stays active, and none is closed", () => {
    const state = { tabs: tabs("a", "b"), active: "s2" };
    expect(showHome(state)).toEqual({ tabs: state.tabs, active: null });
  });

  test("an empty active tab stays active: the home is what it shows", () => {
    const state = { tabs: tabs("a", null), active: "s2" };
    expect(showHome(state)).toBe(state);
  });
});

describe("« + »", () => {
  test("adds an empty tab right of the active one, made active", () => {
    const { state } = addEmptyTab({ tabs: tabs("a", "b"), active: "s1" }, ids());
    expect(state.tabs.map((tab) => tab.document)).toEqual(["a", null, "b"]);
    expect(state.active).toBe("t1");
  });

  test("adds none at the limit", () => {
    const state = { tabs: tabs(...Array.from({ length: MAX_TABS }, () => null)), active: null };
    expect(addEmptyTab(state, ids())).toEqual({ state, full: true });
  });
});

describe("closing a tab", () => {
  test("the active one gives way to its right neighbour, else its left one", () => {
    const state = { tabs: tabs("a", "b", "c"), active: "s2" };
    expect(closeTab(state, "s2")).toEqual({ tabs: [state.tabs[0], state.tabs[2]], active: "s3" });
    expect(closeTab({ ...state, active: "s3" }, "s3").active).toBe("s2");
  });

  test("the last one leaves none active", () => {
    expect(closeTab({ tabs: tabs("a"), active: "s1" }, "s1")).toEqual(NO_TABS);
  });

  test("another one leaves the active tab as it is", () => {
    const state = { tabs: tabs("a", "b"), active: "s2" };
    expect(closeTab(state, "s1")).toEqual({ tabs: [state.tabs[1]], active: "s2" });
    expect(closeTab(state, "nope")).toBe(state);
  });
});

test("activating a tab that does not exist changes nothing", () => {
  const state = { tabs: tabs("a"), active: null };
  expect(activate(state, "s1").active).toBe("s1");
  expect(activate(state, "nope")).toBe(state);
});

test("tabs read from the world keep the limit and a known active tab", () => {
  const many = tabs(...Array.from({ length: MAX_TABS + 2 }, () => null));
  expect(readTabs({ tabs: many, active: `s${MAX_TABS + 1}` })).toEqual({
    tabs: many.slice(0, MAX_TABS),
    active: null,
  });
});
