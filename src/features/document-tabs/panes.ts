/**
 * The side-by-side layout of World (ADR 0021, step 2, model P2): the
 * document area shows 1 to 3 panes, from left to right; each shows one tab.
 * A tab is in one pane at most, so a document is never shown twice. The
 * active tab is in a pane whenever the layout shows; the pane it is in is
 * the active pane. Fewer than two panes: no side by side.
 */
import type { TabsState } from "./model";

/** Most panes side by side (the Rust's bound too). */
export const MAX_PANES = 3;
/** The narrowest a pane may be, in rem. */
export const PANE_MIN_REM = 22;

export type Pane = {
  /** The tab it shows. */
  tab: string;
  /** Its width, in percent of the document area. */
  size: number;
};

export type PanesState = {
  panes: Pane[];
  /** The pane of the last active tab: a tab shown with none active goes there. */
  focus: number;
};

export const NO_PANES: PanesState = { panes: [], focus: 0 };

/** Sizes brought back to 100 in all, each pane its share when none has one. */
export function normalize(panes: Pane[]): Pane[] {
  const total = panes.reduce((sum, pane) => sum + Math.max(pane.size, 0), 0);
  return panes.map((pane) => ({
    ...pane,
    size: total > 0 ? (Math.max(pane.size, 0) * 100) / total : 100 / panes.length,
  }));
}

/** The same sizes for every pane. */
function evenly(panes: Pane[]): Pane[] {
  return panes.map((pane) => ({ ...pane, size: 100 / panes.length }));
}

/**
 * The layout after the tabs changed: a pane whose tab is gone goes, and its
 * neighbours share its room (under two, no side by side); the active tab,
 * if it is in no pane, takes the place of the focused pane's tab.
 */
export function reconcile({ panes, focus }: PanesState, tabs: TabsState): PanesState {
  const ids = new Set(tabs.tabs.map((tab) => tab.id));
  let kept = panes.filter((pane) => ids.has(pane.tab));
  if (kept.length < 2) return NO_PANES;
  if (kept.length !== panes.length) kept = normalize(kept);
  let at = Math.min(focus, kept.length - 1);
  if (tabs.active !== null) {
    const shown = kept.findIndex((pane) => pane.tab === tabs.active);
    if (shown >= 0) at = shown;
    else
      kept = kept.map((pane, index) =>
        index === at ? { ...pane, tab: tabs.active as string } : pane,
      );
  }
  return { panes: kept, focus: at };
}

/**
 * « Afficher à droite / à gauche »: `tab` in a new pane beside the active
 * one, which it then is; already in a pane, it moves there (its old pane
 * closes). Without a layout, the active tab and `tab` make the first two
 * panes. Refused (`null`) with no active tab to stand beside, beside
 * itself, or with three panes already.
 */
export function showBeside(
  state: PanesState,
  tabs: TabsState,
  tab: string,
  side: "left" | "right",
  /** The pane's tab to stand beside: the active one unless dropped on another. */
  anchor: string | null = tabs.active,
): PanesState | null {
  const active = anchor;
  if (active === null || active === tab) return null;
  const current: Pane[] = state.panes.length >= 2 ? state.panes : [{ tab: active, size: 100 }];
  const others = current.filter((pane) => pane.tab !== tab);
  if (others.length >= MAX_PANES) return null;
  const at = others.findIndex((pane) => pane.tab === active);
  const index = side === "right" ? at + 1 : at;
  const panes = [...others];
  panes.splice(index, 0, { tab, size: 0 });
  return { panes: evenly(panes), focus: index };
}

/** « Retirer du côte à côte »: the pane closes, its tab stays a tab. */
export function removePane(state: PanesState, tab: string): PanesState {
  const panes = state.panes.filter((pane) => pane.tab !== tab);
  if (panes.length < 2) return NO_PANES;
  return { panes: normalize(panes), focus: Math.min(state.focus, panes.length - 1) };
}

/** The sizes the handles left, in the panes' order. */
export function resize(state: PanesState, sizes: number[]): PanesState {
  if (sizes.length !== state.panes.length) return state;
  return {
    ...state,
    panes: normalize(state.panes.map((pane, index) => ({ ...pane, size: sizes[index] ?? 0 }))),
  };
}

/** Whether one more pane fits a document area `width` rem wide. */
export function roomForAnother(state: PanesState, width: number): boolean {
  const count = Math.max(state.panes.length, 1) + 1;
  return count <= MAX_PANES && width / count >= PANE_MIN_REM;
}
