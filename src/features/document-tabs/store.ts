import { create } from "zustand";
import { NO_TABS, type TabsState } from "./model";

type DocumentTabsStore = TabsState & {
  /** The world these tabs belong to; `null` until a world's tabs are read. */
  worldId: string | null;
  /**
   * The document to open in a new tab (Ctrl+click, middle click, a new
   * document): set just before navigating to it, read once by the route.
   */
  nextInNewTab: string | null;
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
  hydrate: (worldId, saved) =>
    set({ worldId, tabs: saved.tabs, active: saved.active, nextInNewTab: null }),
  update: (change) =>
    set((state) => {
      const next = change({ tabs: state.tabs, active: state.active });
      return { tabs: next.tabs, active: next.active };
    }),
  requestNewTab: (document) => set({ nextInNewTab: document }),
  takeNewTab: (document) => {
    const next = get().nextInNewTab;
    if (next !== null) set({ nextInNewTab: null });
    return next === document;
  },
}));

/** The tabs alone, as the model sees them. */
export function tabsState(): TabsState {
  const { tabs, active } = useDocumentTabs.getState();
  return { tabs, active };
}
