import { type RefObject, useLayoutEffect, useState } from "react";

/**
 * How the document tabs fit between the world island and the spaces (ADR
 * 0021, rule 3, as amended by #676), from the widest to the narrowest:
 * - `full`: every tab shows its name, between 12 and 4.5 rem wide. Before
 *   they get there, the world island shrinks to its image;
 * - `icons`: the inactive tabs show their icon (a card's thumbnail), the
 *   active one its name; « Tous les onglets » lists them by name;
 * - `window`: only `visible` whole tabs around the active one, never a cut
 *   one; « Tous les onglets » lists them all;
 * - `menu`: only « Tous les onglets » and « + » are left.
 */
export type StripMode = "full" | "icons" | "window" | "menu";

export type StripLayout = {
  mode: StripMode;
  compactIsland: boolean;
  /** How many tabs show, in `window` mode; all of them otherwise. */
  visible: number;
};

/** Sizes in rem, as the classes of the strip draw them. */
export const STRIP_SIZES = {
  /** A named tab: as wide as its name, at most and at least (`max-w-48`, `min-w-18`). */
  tabMax: 12,
  tabMin: 4.5,
  /** The active tab among icons keeps a readable name (`min-w-28`). */
  activeMin: 7,
  /** A tab with its icon only, and « + ». */
  icon: 2,
  /** « Tous les onglets » with its count. */
  allTabs: 3.25,
  /** The gap between the strip's items. */
  gap: 0.125,
  /** The rail's button, the world island shrunk to its image, the row's gap. */
  railButton: 2.5,
  compactIsland: 2.5,
  columnGap: 0.25,
} as const;

type Measures = {
  /** The width left of the spaces (rail button, island and tabs), in rem. */
  column: number;
  /** The world island's width with its name, in rem. */
  island: number;
  /** The rail's button is before the island (the rail is folded). */
  railButton: boolean;
  tabs: number;
  /** A tab is active (in World): it keeps its name. */
  hasActive: boolean;
};

/** The room « + », « Tous les onglets » (`all`) and the gaps need around `items` tabs. */
function around(items: number, all: boolean): number {
  const s = STRIP_SIZES;
  return s.icon + items * s.gap + (all ? s.allTabs + s.gap : 0);
}

/** The strip's layout for the room the row leaves it. Exported for the tests. */
export function stripLayout({
  column,
  island,
  railButton,
  tabs,
  hasActive,
}: Measures): StripLayout {
  const s = STRIP_SIZES;
  const before = railButton ? s.railButton + s.columnGap : 0;
  const roomBeside = (width: number) => column - before - width - s.columnGap;
  const named = (count: number) => count * s.tabMin + around(count, false);
  // The island gives its room before a single name is lost.
  const compactIsland = tabs > 0 && roomBeside(island) < named(tabs);
  const room = roomBeside(compactIsland ? s.compactIsland : island);
  if (room >= named(tabs)) return { mode: "full", compactIsland, visible: tabs };
  const lead = hasActive ? s.activeMin : s.icon;
  if (room >= lead + (tabs - 1) * s.icon + around(tabs, true)) {
    return { mode: "icons", compactIsland, visible: tabs };
  }
  // Whole tabs only: the lead one, then as many icons as fit.
  const others = Math.floor((room - lead - around(1, true)) / (s.icon + s.gap));
  if (others >= 0) return { mode: "window", compactIsland, visible: Math.min(tabs, others + 1) };
  return { mode: "menu", compactIsland, visible: 0 };
}

/**
 * The tabs a window of `visible` shows: a run around the active one (at
 * `active`, or none: from the first), as centred as the ends allow.
 */
export function windowOf(count: number, visible: number, active: number): [number, number] {
  if (visible >= count) return [0, count];
  if (active < 0) return [0, visible];
  const start = Math.min(Math.max(active - Math.floor((visible - 1) / 2), 0), count - visible);
  return [start, start + visible];
}

/** One rem, in pixels. */
function rem(): number {
  return Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

/**
 * The strip's layout, measured with a `ResizeObserver` on the row's left
 * part and on the world island. The island's width with its name is the one
 * last measured while it showed it.
 */
export function useStripLayout(
  column: RefObject<HTMLElement | null>,
  { railButton, tabs, hasActive }: { railButton: boolean; tabs: number; hasActive: boolean },
): StripLayout {
  const [sizes, setSizes] = useState<{ column: number; island: number } | null>(null);
  useLayoutEffect(() => {
    const element = column.current;
    if (!element) return;
    let islandWidth = 16;
    const measure = () => {
      const unit = rem();
      const island = element.querySelector<HTMLElement>("[data-world-island]");
      if (island && island.dataset.compact !== "true") islandWidth = island.offsetWidth / unit;
      // Not laid out (hidden, or a test's DOM): nothing to fit yet.
      if (element.clientWidth === 0) return;
      const width = element.clientWidth / unit;
      setSizes((current) =>
        current?.column === width && current.island === islandWidth
          ? current
          : { column: width, island: islandWidth },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    const island = element.querySelector("[data-world-island]");
    if (island) observer.observe(island);
    return () => observer.disconnect();
  }, [column]);
  if (!sizes) return { mode: "full", compactIsland: false, visible: tabs };
  return stripLayout({ ...sizes, railButton, tabs, hasActive });
}
