import { type RefObject, useLayoutEffect, useState } from "react";

/**
 * How the tab strip fits the left column of the top bar (ADR 0021, rule 3),
 * from the widest to the narrowest:
 * - `full`: every tab shows its name, between 12 and 7 rem wide;
 * - `icons`: the inactive tabs show their icon only, the active one its name;
 * - `scroll`: the strip scrolls, and « Tous les onglets » lists them all;
 * - `menu`: only « Tous les onglets » and « + » are left.
 * Before the strip scrolls, the world island shrinks to its image when it
 * would leave less than two tabs' room.
 */
export type StripMode = "full" | "icons" | "scroll" | "menu";

export type StripLayout = { mode: StripMode; compactIsland: boolean };

/** Sizes in rem, as the classes of the strip draw them. */
export const STRIP_SIZES = {
  /** A tab's widest and narrowest with its name (`w-48`, `min-w-28`). */
  tabMax: 12,
  tabMin: 7,
  /** A tab with its icon only, « + », and « Tous les onglets » with its count. */
  icon: 2,
  allTabs: 3.25,
  /** The strip's padding, both sides, and the gap between its items. */
  padding: 0.5,
  gap: 0.125,
  /** The rail button, the world island shrunk to its image, the column's gap. */
  railButton: 2.5,
  compactIsland: 2.5,
  columnGap: 0.25,
} as const;

type Measures = {
  /** The left column's width, in rem. */
  column: number;
  /** The world island's width with its name, in rem. */
  island: number;
  /** The rail's button is before the island (the rail is folded). */
  railButton: boolean;
  tabs: number;
  /** A tab is active (in World): it keeps its name. */
  hasActive: boolean;
};

/** The room a strip of `items` needs, around them: padding, « + » and the gaps. */
function around(items: number): number {
  const s = STRIP_SIZES;
  return s.padding + s.icon + items * s.gap;
}

/** The strip's layout for the room the column leaves it. Exported for the tests. */
export function stripLayout({
  column,
  island,
  railButton,
  tabs,
  hasActive,
}: Measures): StripLayout {
  const s = STRIP_SIZES;
  const before = railButton ? s.railButton + s.columnGap : 0;
  const full = (count: number) => count * s.tabMin + around(count);
  const roomBeside = (width: number) => column - before - width - s.columnGap;
  // The island keeps its name while two tabs (or all, if fewer) still fit.
  const compactIsland = tabs > 0 && roomBeside(island) < full(Math.min(tabs, 2));
  const room = roomBeside(compactIsland ? s.compactIsland : island);
  if (room >= full(tabs)) return { mode: "full", compactIsland };
  const named = hasActive ? 1 : 0;
  const icons = named * s.tabMin + (tabs - named) * s.icon + around(tabs);
  if (room >= icons) return { mode: "icons", compactIsland };
  const scroll = s.tabMin + s.allTabs + around(2);
  if (room >= scroll) return { mode: "scroll", compactIsland };
  return { mode: "menu", compactIsland };
}

/** One rem, in pixels. */
function rem(): number {
  return Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

/**
 * The strip's layout, measured with a `ResizeObserver` on the left column
 * and on the world island, like the pill of the spaces. The island's width
 * with its name is the one last measured while it showed it.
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
  if (!sizes) return { mode: "full", compactIsland: false };
  return stripLayout({ ...sizes, railButton, tabs, hasActive });
}
