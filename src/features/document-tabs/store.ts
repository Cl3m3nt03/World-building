import { create } from "zustand";
import type { DocumentKind } from "@/lib/bindings";
import { type ClosedTab, MAX_CLOSED, NO_TABS, type TabsState } from "./model";
import { NO_PANES, type Pane, type PanesState, reconcile } from "./panes";

/** What is dragged towards the panes: a document of the sidebar, or a tab. */
export type PaneDrag = { document?: string; tab?: string; x: number; y: number };

/** The tab of a document put in the trash, kept for its « Annuler » (#604). */
export type TrashedTab = ClosedTab & {
  /** It was active, and this tab took its place (`null`: World's home did). */
  successor: string | null | undefined;
};

/**
 * How long a request for a new tab waits for its navigation, in
 * milliseconds: past it, the request was for a navigation that never came
 * (a link of the wiki, a refused route) and is forgotten.
 */
export const NEW_TAB_REQUEST_MS = 3000;

type DocumentTabsStore = TabsState & {
  /** The side-by-side layout (step 2): its panes, the focused one. */
  layout: PanesState;
  /** Changes the layout; the tabs stay as they are. */
  setLayout: (change: (layout: PanesState, tabs: TabsState) => PanesState | null) => void;
  /**
   * What a document keeps of its view in the address (a timeline's frieze or
   * calendar, scale and day), by document, for the session: the active pane
   * keeps it in the URL as before; shown elsewhere, or shown again, the
   * document finds it here.
   */
  views: Record<string, Record<string, unknown>>;
  rememberView: (document: string, view: Record<string, unknown>) => void;
  /**
   * A document (from the sidebar) or a tab dragged over World's document
   * area, and where the pointer is: its pane zones light up (step 2).
   */
  paneDrag: PaneDrag | null;
  setPaneDrag: (drag: PaneDrag | null) => void;
  /**
   * Drops it beside a pane, if the pointer is on a pane's side; whether it
   * was (then the drag's own drop does nothing). Registered by the shell.
   */
  paneDrop: ((drag: PaneDrag) => boolean) | null;
  setPaneDrop: (drop: ((drag: PaneDrag) => boolean) | null) => void;
  /** The document area's width, in rem (ui only): whether one more pane fits. */
  areaWidth: number;
  setAreaWidth: (width: number) => void;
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
  /** The tabs of documents put in the trash during the session, by document. */
  trashed: Record<string, TrashedTab>;
  keepTrashed: (document: string, trashed: TrashedTab) => void;
  /** Takes back what was kept for a document's tab, if anything. */
  takeTrashed: (document: string) => TrashedTab | undefined;
  /**
   * Shows the active tab (or World's home): the shell registers it, for the
   * features that leave a document (its trash) without knowing the tabs.
   */
  shower: (() => void) | null;
  setShower: (shower: (() => void) | null) => void;
  /** Opens a document of World in the active tab: the shell registers it too. */
  opener: ((kind: DocumentKind, id: string) => void) | null;
  setOpener: (opener: ((kind: DocumentKind, id: string) => void) | null) => void;
  /** The tabs read from a world (ADR 0021: reopened as they were left). */
  hydrate: (worldId: string, saved: TabsState & { panes?: Pane[] }) => void;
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
  layout: NO_PANES,
  setLayout: (change) =>
    set((state) => {
      const tabs = { tabs: state.tabs, active: state.active };
      const next = change(state.layout, tabs);
      return next ? { layout: reconcile(next, tabs) } : {};
    }),
  views: {},
  rememberView: (document, view) =>
    set((state) =>
      state.views[document] === view ? {} : { views: { ...state.views, [document]: view } },
    ),
  paneDrag: null,
  setPaneDrag: (paneDrag) =>
    set((state) =>
      state.paneDrag === paneDrag ||
      (state.paneDrag &&
        paneDrag &&
        state.paneDrag.x === paneDrag.x &&
        state.paneDrag.y === paneDrag.y &&
        state.paneDrag.document === paneDrag.document &&
        state.paneDrag.tab === paneDrag.tab)
        ? {}
        : { paneDrag },
    ),
  paneDrop: null,
  setPaneDrop: (paneDrop) => set({ paneDrop }),
  areaWidth: 0,
  setAreaWidth: (areaWidth) => set({ areaWidth }),
  worldId: null,
  nextInNewTab: null,
  closed: [],
  trashed: {},
  keepTrashed: (document, trashed) =>
    set((state) => ({ trashed: { ...state.trashed, [document]: trashed } })),
  takeTrashed: (document) => {
    const kept = get().trashed[document];
    if (kept) {
      set((state) => {
        const { [document]: _, ...rest } = state.trashed;
        return { trashed: rest };
      });
    }
    return kept;
  },
  shower: null,
  setShower: (shower) => set({ shower }),
  opener: null,
  setOpener: (opener) => set({ opener }),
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
    set({
      worldId,
      tabs: saved.tabs,
      active: saved.active,
      layout: reconcile({ panes: saved.panes ?? [], focus: 0 }, saved),
      nextInNewTab: null,
      closed: [],
      trashed: {},
      views: {},
    }),
  update: (change) =>
    set((state) => {
      const next = change({ tabs: state.tabs, active: state.active });
      // The panes follow the tabs: a closed tab leaves its pane, the active
      // tab is always in one while the layout shows.
      return { tabs: next.tabs, active: next.active, layout: reconcile(state.layout, next) };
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
