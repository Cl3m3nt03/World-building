/**
 * The document tabs of the open world (ADR 0021, step 1), as pure
 * operations: the store applies them, the tests check them.
 *
 * A tab holds one document of World (or none: an empty tab, opened with
 * « + », shows World's home). The active tab is the current route; the
 * others only keep their document's id. A document has one tab at most.
 */

/** Most tabs open at once (ADR 0021, Clément's decision 8; the Rust's bound too). */
export const MAX_TABS = 20;

export type DocumentTab = {
  id: string;
  /** Its document's id; `null`: an empty tab. */
  document: string | null;
};

export type TabsState = {
  /** In the order of the strip. */
  tabs: DocumentTab[];
  /** The active tab; `null` when World's home shows with no tab active. */
  active: string | null;
};

export const NO_TABS: TabsState = { tabs: [], active: null };

/** A new tab id (a UUID, as the Rust checks). */
export function newTabId(): string {
  return crypto.randomUUID();
}

/** The result of an opening: the new state, and whether the limit held it back. */
export type Opened = { state: TabsState; full: boolean };

function insertAfterActive(state: TabsState, tab: DocumentTab): TabsState {
  const at = state.tabs.findIndex((item) => item.id === state.active);
  const tabs = [...state.tabs];
  tabs.splice(at < 0 ? tabs.length : at + 1, 0, tab);
  return { tabs, active: tab.id };
}

function replaceDocument(state: TabsState, id: string, document: string): TabsState {
  return {
    tabs: state.tabs.map((tab) => (tab.id === id ? { ...tab, document } : tab)),
    active: id,
  };
}

/**
 * A document opens (the route now shows it):
 * - it already has a tab: that tab becomes active;
 * - else in the active tab, unless `newTab` (Ctrl+click, a new document) or
 *   no tab is active (World's home): then in a new tab, right of the active
 *   one (at the end with none). An empty active tab always takes it: it was
 *   opened for that;
 * - at the limit, a new tab is not made: the document opens in the active
 *   tab (the last one with none active), and `full` says so.
 */
export function openDocument(
  state: TabsState,
  document: string,
  { newTab = false }: { newTab?: boolean } = {},
  makeId: () => string = newTabId,
): Opened {
  const existing = state.tabs.find((tab) => tab.document === document);
  if (existing) return { state: { ...state, active: existing.id }, full: false };
  const active = state.tabs.find((tab) => tab.id === state.active);
  if (active && (!newTab || active.document === null)) {
    return { state: replaceDocument(state, active.id, document), full: false };
  }
  if (state.tabs.length < MAX_TABS) {
    return { state: insertAfterActive(state, { id: makeId(), document }), full: false };
  }
  const target = active ?? state.tabs.at(-1);
  // MAX_TABS > 0: a full strip has a last tab.
  return { state: target ? replaceDocument(state, target.id, document) : state, full: true };
}

/**
 * World's home shows (a second click on « Monde », the last tab closed):
 * an empty active tab stays active, since it is what that tab shows; a tab
 * with a document is no longer active, and none is closed (#583).
 */
export function showHome(state: TabsState): TabsState {
  const active = state.tabs.find((tab) => tab.id === state.active);
  if (!active || active.document === null) return state;
  return { ...state, active: null };
}

/** « + »: an empty tab, right of the active one, made active; none at the limit. */
export function addEmptyTab(state: TabsState, makeId: () => string = newTabId): Opened {
  if (state.tabs.length >= MAX_TABS) return { state, full: true };
  return { state: insertAfterActive(state, { id: makeId(), document: null }), full: false };
}

/**
 * A tab closed: if it was active, its right neighbour becomes active, else
 * its left one; none when it was the last (World's home then shows).
 */
export function closeTab(state: TabsState, id: string): TabsState {
  const at = state.tabs.findIndex((tab) => tab.id === id);
  if (at < 0) return state;
  const tabs = state.tabs.filter((tab) => tab.id !== id);
  if (state.active !== id) return { tabs, active: state.active };
  return { tabs, active: (tabs[at] ?? tabs[at - 1])?.id ?? null };
}

/** A tab moved to `index` in the strip (dragged, Ctrl+Shift+arrows); the active one stays. */
export function moveTab(state: TabsState, id: string, index: number): TabsState {
  const from = state.tabs.findIndex((tab) => tab.id === id);
  const to = Math.min(Math.max(index, 0), state.tabs.length - 1);
  if (from < 0 || from === to) return state;
  const tabs = [...state.tabs];
  const [tab] = tabs.splice(from, 1);
  if (tab) tabs.splice(to, 0, tab);
  return { ...state, tabs };
}

/** Every tab but `id` closed (« Fermer les autres onglets »); `id` becomes active. */
export function closeOthers(state: TabsState, id: string): TabsState {
  const tab = state.tabs.find((item) => item.id === id);
  return tab ? { tabs: [tab], active: id } : state;
}

/**
 * The tab `step` places after the active one, in the strip's order and
 * round (Ctrl+Tab: 1, Ctrl+Shift+Tab: -1). With none active, the first (or
 * the last going back).
 */
export function cycleTab(state: TabsState, step: number): string | undefined {
  const count = state.tabs.length;
  if (count === 0) return undefined;
  const at = state.tabs.findIndex((tab) => tab.id === state.active);
  if (at < 0) return state.tabs[step > 0 ? 0 : count - 1]?.id;
  return state.tabs[(((at + step) % count) + count) % count]?.id;
}

/** A closed tab, kept to be reopened (Ctrl+Shift+T): itself and where it was. */
export type ClosedTab = { tab: DocumentTab; index: number };

/** Most closed tabs kept during the session (ADR 0021, rule 7). */
export const MAX_CLOSED = 10;

/**
 * A closed tab reopened at its place, made active. Its document opened
 * again meanwhile: that tab is activated. At the limit: nothing (`full`).
 */
export function reopenTab(state: TabsState, closed: ClosedTab): Opened {
  const document = closed.tab.document;
  const existing = document === null ? undefined : tabOf(state, document);
  if (existing) return { state: { ...state, active: existing.id }, full: false };
  if (state.tabs.length >= MAX_TABS) return { state, full: true };
  const tabs = [...state.tabs];
  // A tab with the same id (reopened already): a new place for it, not a twin.
  const tab = tabs.some((item) => item.id === closed.tab.id)
    ? { ...closed.tab, id: newTabId() }
    : closed.tab;
  tabs.splice(Math.min(closed.index, tabs.length), 0, tab);
  return { state: { tabs, active: tab.id }, full: false };
}

/**
 * A tab for `document` right of `after`, without making it active (dropped
 * beside a pane); none at the limit (`id` is `null`).
 */
export function insertTab(
  state: TabsState,
  document: string,
  after: string,
  makeId: () => string = newTabId,
): { state: TabsState; id: string | null } {
  if (state.tabs.length >= MAX_TABS) return { state, id: null };
  const id = makeId();
  const at = state.tabs.findIndex((tab) => tab.id === after);
  const tabs = [...state.tabs];
  tabs.splice(at < 0 ? tabs.length : at + 1, 0, { id, document });
  return { state: { ...state, tabs }, id };
}

/** A tab made active (a click on it). */
export function activate(state: TabsState, id: string): TabsState {
  return state.tabs.some((tab) => tab.id === id) ? { ...state, active: id } : state;
}

/** The tab of a document, if it has one. */
export function tabOf(state: TabsState, document: string): DocumentTab | undefined {
  return state.tabs.find((tab) => tab.document === document);
}

/** The active tab, if any. */
export function activeTab(state: TabsState): DocumentTab | undefined {
  return state.tabs.find((tab) => tab.id === state.active);
}

/**
 * The tabs as read from the world: kept as they are, but never more than
 * the limit, nor an active tab that is not among them.
 */
export function readTabs(saved: TabsState): TabsState {
  const tabs = saved.tabs.slice(0, MAX_TABS);
  const active = tabs.some((tab) => tab.id === saved.active) ? saved.active : null;
  return { tabs, active };
}
