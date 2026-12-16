import { cn } from "cn";
import { useTranslation } from "react-i18next";
import { roomForAnother, useDocumentTabs } from "@/features/document-tabs";

/** A side of a pane a drop would open a pane on. */
export type PaneTarget = {
  /** The tab of the pane dropped beside; `null`: the single document shown. */
  anchor: string | null;
  side: "left" | "right";
  /** The zone, in the window. */
  zone: { left: number; top: number; width: number; height: number };
};

/**
 * The pane side under the pointer (ADR 0021, step 2): a band of a quarter of
 * each pane's width on its left and right, or of the document area when one
 * document is shown. Only over the document area: never over the sidebar.
 */
export function paneTargetAt(x: number, y: number): PaneTarget | null {
  const panes = [...document.querySelectorAll<HTMLElement>("[data-pane]")];
  const area = document.querySelector<HTMLElement>("[data-document-area]");
  const regions =
    panes.length > 0
      ? panes.map((pane) => ({
          anchor: pane.dataset.pane ?? null,
          rect: pane.getBoundingClientRect(),
        }))
      : area
        ? [{ anchor: null, rect: area.getBoundingClientRect() }]
        : [];
  for (const { anchor, rect } of regions) {
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) continue;
    const band = rect.width / 4;
    const side = x < rect.left + band ? "left" : x > rect.right - band ? "right" : null;
    if (!side) return null;
    return {
      anchor,
      side,
      zone: {
        left: side === "left" ? rect.left : rect.right - band,
        top: rect.top,
        width: band,
        height: rect.height,
      },
    };
  }
  return null;
}

/** Whether a pane more may open for what is dragged (a tab already in a pane only moves). */
export function canOpenPane(drag: { tab?: string }): boolean {
  const { layout, areaWidth } = useDocumentTabs.getState();
  if (drag.tab && layout.panes.some((pane) => pane.tab === drag.tab)) return true;
  return roomForAnother(layout, areaWidth);
}

/**
 * While a document of the sidebar or a tab is dragged over World's document
 * area: the side of the pane under the pointer lights up, where a drop opens
 * a pane beside it. A side that cannot take one (three panes, or no room
 * for another at 22 rem) does not light up.
 */
export function PaneDropZones() {
  const { t } = useTranslation();
  const drag = useDocumentTabs((state) => state.paneDrag);
  if (!drag) return null;
  const target = paneTargetAt(drag.x, drag.y);
  if (!target || !canOpenPane(drag)) return null;
  const { zone } = target;
  return (
    <div
      aria-hidden
      data-pane-drop={target.side}
      className={cn(
        "pointer-events-none fixed z-40 flex items-start justify-center rounded-lg pt-16",
        "bg-primary/12 ring-2 ring-primary/55 ring-inset backdrop-blur-[1px]",
        "animate-in fade-in-0 duration-(--bz-duration-fast)",
      )}
      style={{ left: zone.left, top: zone.top, width: zone.width, height: zone.height }}
    >
      <span className="glass-float rounded-md px-2 py-1 text-xs font-medium text-foreground">
        {t(target.side === "left" ? "documentTabs.menu.showLeft" : "documentTabs.menu.showRight")}
      </span>
    </div>
  );
}
