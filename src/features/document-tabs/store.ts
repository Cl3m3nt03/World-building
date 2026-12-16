import { create } from "zustand";
import { type ClosedTab, MAX_CLOSED, NO_TABS, type TabsState } from "./model";

/**
 * How long a request for a new tab waits for its navigation, in
 * milliseconds: past it, the request was for a navigation that never came
 * (a link of the wiki, a refused route) and is forgotten.
 */
export const NEW_TAB_REQUEST_MS = 3000;

type DocumentTabsStore = TabsState & {
  /** The world these tabs belong to; `null` until a world's tabs are read. */
  worldId: string | null;
  /**
   * The document to open in a new tab (Ctrl+click, middle click, a new
   * document): set just before navigating to it, read once by the route.
   */
  nextInNewTab: { document: string; at: number } | null;
  /** The tabs closed during the session, the latest last (Ctrl+Shift+T). */
  closed: ClosedTab[];
  /** Keeps a closed tab to be reopened; an empty tab is not kept. */
  rememberClosed: (closed: ClosedTab) => void;
  /** Takes the latest closed tab back from the list. */
  takeClosed: () => ClosedTab | undefined;
  /** The tabs read from a world (ADR 0021: reopened as they were left). */
  hydrate: (worldId: string, saved: TabsState) => void;
  /** Applies an operation of `model.ts`. */
  update: (change: (state: TabsState) => TabsState) => void;
  /** `document`, opened next, goes to a new tab. */
  requestNewTab: (document: string) => void;
  /**
   * Whether `document`, opened now, goes to a new tab. The request is
   * forgotten either way: it was for this navigation only.
   */
  takeNewTab: (document: string) => boolean;
};

/**
 * The document tabs of the open world (ADR 0021). Interface state, saved in
 * the world by the Rust (`document_tabs`), never in `localStorage`.
 */
export const useDocumentTabs = create<DocumentTabsStore>()((set, get) => ({
  ...NO_TABS,
  worldId: null,
  nextInNewTab: null,
  closed: [],
  rememberClosed: (closed) => {
    if (closed.tab.document === null) return;
    set((state) => ({ closed: [...state.closed, closed].slice(-MAX_CLOSED) }));
  },
  takeClosed: () => {
    const last = get().closed.at(-1);
    if (last) set((state) => ({ closed: state.closed.slice(0, -1) }));
    return last;
  },
  // Another world, or the same opened again: a new session, nothing to reopen.
  hydrate: (worldId, saved) =>
    set({ worldId, tabs: saved.tabs, active: saved.active, nextInNewTab: null, closed: [] }),
  update: (change) =>
    set((state) => {
      const next = change({ tabs: state.tabs, active: state.active });
      return { tabs: next.tabs, active: next.active };
    }),
  requestNewTab: (document) => set({ nextInNewTab: { document, at: Date.now() } }),
  takeNewTab: (document) => {
    const next = get().nextInNewTab;
    if (next === null) return false;
    set({ nextInNewTab: null });
    return next.document === document && Date.now() - next.at <= NEW_TAB_REQUEST_MS;
  },
}));

/** The tabs alone, as the model sees them. */
export function tabsState(): TabsState {
  const { tabs, active } = useDocumentTabs.getState();
  return { tabs, active };
}
