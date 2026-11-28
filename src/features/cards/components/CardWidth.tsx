import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { CARD_WIDTH, useUiStore } from "@/app/stores/ui";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Arrow keys move each side by this many pixels (Shift: four times more). */
export const WIDTH_STEP = 32;

type Side = "left" | "right";

/**
 * The card's page, centred, with a handle on each side (#587): dragging one
 * widens or narrows the page symmetrically, between `CARD_WIDTH.min` and
 * `.max` (and never wider than the window allows); a double-click gives back
 * the default width. The width is a preference of the PC (`cardWidth`),
 * applied before the first render as `--bz-card-width` (app/theme.ts).
 */
export function CardWidthFrame({ children }: { children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const shown = useShownWidth(frame);
  return (
    <div
      ref={frame}
      className="group/card-width relative mx-auto h-full w-full max-w-[var(--bz-card-width,56rem)]"
    >
      {children}
      <WidthHandle side="left" frame={frame} shown={shown} />
      <WidthHandle side="right" frame={frame} shown={shown} />
    </div>
  );
}

/** The page's width as drawn (the setting, or less in a narrow window). */
function useShownWidth(frame: React.RefObject<HTMLDivElement | null>): number {
  const cardWidth = useUiStore((state) => state.cardWidth);
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const element = frame.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setWidth(Math.round(element.clientWidth)));
    observer.observe(element);
    return () => observer.disconnect();
  }, [frame]);
  return width ?? cardWidth;
}

function clamp(width: number): number {
  return Math.round(Math.min(CARD_WIDTH.max, Math.max(CARD_WIDTH.min, width)));
}

function WidthHandle({
  side,
  frame,
  shown,
}: {
  side: Side;
  frame: React.RefObject<HTMLDivElement | null>;
  shown: number;
}) {
  const { t } = useTranslation();
  const setCardWidth = useUiStore((state) => state.setCardWidth);
  const drag = useRef<{ x: number; width: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  // The width asked by the pointer, shown at most once a frame.
  const pending = useRef<number | null>(null);
  const raf = useRef(0);
  const flush = () => {
    raf.current = 0;
    if (pending.current !== null) setCardWidth(pending.current);
    pending.current = null;
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  // From the width as drawn: a setting wider than the window starts from
  // what is seen.
  const drawn = () => frame.current?.clientWidth || shown;
  // Moving the right side right, or the left side left, widens the page.
  const outward = side === "right" ? 1 : -1;

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    // Kept from selecting text; so the mouse's own focus is lost: given here,
    // the arrows then work on the side just grabbed.
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, width: drawn() };
    setDragging(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const from = drag.current;
    if (!from) return;
    // Both sides move: the page stays centred.
    pending.current = clamp(from.width + 2 * outward * (event.clientX - from.x));
    if (!raf.current) raf.current = requestAnimationFrame(flush);
  };
  const onPointerUp = () => {
    if (!drag.current) return;
    drag.current = null;
    setDragging(false);
    cancelAnimationFrame(raf.current);
    flush();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? WIDTH_STEP * 4 : WIDTH_STEP;
    const moves: Record<string, () => number> = {
      ArrowLeft: () => drawn() - 2 * outward * step,
      ArrowRight: () => drawn() + 2 * outward * step,
      ArrowUp: () => drawn() + 2 * step,
      ArrowDown: () => drawn() - 2 * step,
      Home: () => CARD_WIDTH.min,
      End: () => CARD_WIDTH.max,
      Enter: () => CARD_WIDTH.default,
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    setCardWidth(clamp(move()));
  };

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* biome-ignore lint/a11y/useSemanticElements: an <hr> cannot take the focus and the arrow keys */}
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label={t(side === "left" ? "cards.width.left" : "cards.width.right")}
          aria-valuemin={CARD_WIDTH.min}
          aria-valuemax={CARD_WIDTH.max}
          aria-valuenow={shown}
          aria-valuetext={t("cards.width.value", { width: shown })}
          data-dragging={dragging || undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onLostPointerCapture={onPointerUp}
          onDoubleClick={() => setCardWidth(CARD_WIDTH.default)}
          onKeyDown={onKeyDown}
          className={cn(
            "group/handle absolute inset-y-0 z-10 flex w-3 cursor-ew-resize touch-none items-center justify-center outline-none",
            side === "left" ? "-left-1.5" : "-right-1.5",
          )}
        >
          <span
            aria-hidden
            className="h-12 w-1 rounded-full bg-border-strong opacity-0 transition-[opacity,background-color,height] duration-(--bz-duration-fast) ease-atlas group-hover/card-width:opacity-60 group-hover/handle:h-20 group-hover/handle:bg-primary group-hover/handle:opacity-100 group-focus-visible/handle:h-20 group-focus-visible/handle:bg-ring group-focus-visible/handle:opacity-100 group-data-dragging/handle:h-20 group-data-dragging/handle:bg-primary group-data-dragging/handle:opacity-100"
          />
        </div>
      </TooltipTrigger>
      {!dragging && (
        <TooltipContent side={side === "left" ? "right" : "left"}>
          {t("cards.width.hint")}
        </TooltipContent>
      )}
    </Tooltip>
  );
}
