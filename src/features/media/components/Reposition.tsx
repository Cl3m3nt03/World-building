import { Check, Move, X } from "lucide-react";
import {
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import type { ImageFocus } from "@/lib/bindings";
import { cn } from "@/lib/utils";
import { CENTRE, dragFocus, FOCUS_STEP, nudgeFocus, overflows, sameFocus } from "../focus";

export type Reposition = {
  /** The focal point to draw: the one being chosen, or the saved one. */
  shown: ImageFocus;
  editing: boolean;
  /** Enters the reposition mode (from its button). */
  start: () => void;
  /** Within the mode. */
  draft: ImageFocus;
  setDraft: (focus: ImageFocus) => void;
  done: () => void;
  cancel: () => void;
};

/**
 * The state of « Choisir la partie visible » for one image (#587): the
 * saved focal point, the one being chosen, and the way out. Done saves once
 * (nothing when unchanged), Cancel puts the saved point back; the focus
 * goes back to the button that started it. Until the saved point comes back
 * from Rust, the chosen one stays drawn (no jump back).
 */
export function useReposition(
  focus: ImageFocus | null | undefined,
  onSave: (focus: ImageFocus) => void,
): Reposition {
  const saved = focus ?? CENTRE;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ImageFocus>(saved);
  const [sent, setSent] = useState<ImageFocus | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  // The saved point came back, or changed elsewhere: nothing sent is pending.
  // biome-ignore lint/correctness/useExhaustiveDependencies: on a new saved point only
  useEffect(() => setSent(null), [saved.x, saved.y]);

  const leave = () => {
    setEditing(false);
    const back = opener.current;
    opener.current = null;
    // After the layer is gone.
    requestAnimationFrame(() => back?.isConnected && back.focus());
  };
  return {
    shown: editing ? draft : (sent ?? saved),
    editing,
    start: () => {
      opener.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setDraft(sent ?? saved);
      setEditing(true);
    },
    draft,
    setDraft,
    done: () => {
      if (!sameFocus(draft, sent ?? saved)) {
        setSent(draft);
        onSave(draft);
      }
      leave();
    },
    cancel: leave,
  };
}

/**
 * Over an image cropped with `object-fit: cover` (its frame is this layer's
 * parent): drag the image to choose what shows, or use the arrow keys (Shift
 * for bigger steps); Enter or « Terminé » keeps it, Escape or « Annuler »
 * puts the saved one back. The image follows at most once a frame.
 */
export function RepositionLayer({
  state,
  image,
  className,
}: {
  state: Reposition;
  /** The cropped image, for its natural size. */
  image: RefObject<HTMLImageElement | null>;
  className?: string;
}) {
  const { t } = useTranslation();
  const layer = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const drag = useRef<{ x: number; y: number; from: ImageFocus } | null>(null);
  const [grabbing, setGrabbing] = useState(false);
  const pending = useRef<ImageFocus | null>(null);
  const frame = useRef(0);

  useEffect(() => {
    if (state.editing) layer.current?.focus();
  }, [state.editing]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  if (!state.editing) return null;

  const show = () => {
    frame.current = 0;
    if (pending.current) state.setDraft(pending.current);
    pending.current = null;
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.target !== event.currentTarget) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, from: state.draft };
    setGrabbing(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const from = drag.current;
    const img = image.current;
    if (!from || !img) return;
    const box = event.currentTarget.getBoundingClientRect();
    pending.current = dragFocus(
      from.from,
      event.clientX - from.x,
      event.clientY - from.y,
      { width: img.naturalWidth, height: img.naturalHeight },
      { width: box.width, height: box.height },
    );
    if (!frame.current) frame.current = requestAnimationFrame(show);
  };
  const onPointerUp = () => {
    if (!drag.current) return;
    drag.current = null;
    setGrabbing(false);
    cancelAnimationFrame(frame.current);
    show();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    const step = event.shiftKey ? FOCUS_STEP * 4 : FOCUS_STEP;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      // Only along an axis where the image goes beyond its frame: elsewhere
      // nothing would show the change.
      const img = image.current;
      const box = event.currentTarget.getBoundingClientRect();
      const [x, y] = img
        ? overflows(
            { width: img.naturalWidth, height: img.naturalHeight },
            { width: box.width, height: box.height },
          )
        : [true, true];
      state.setDraft(nudgeFocus(state.draft, x ? move[0] : 0, y ? move[1] : 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      state.done();
    } else if (event.key === "Escape") {
      // Not the dialog or the page around: only the mode closes.
      event.preventDefault();
      event.stopPropagation();
      state.cancel();
    }
  };

  return (
    <div
      ref={layer}
      role="application"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a 2-D position has no native element; the layer takes the arrows, Enter and Escape itself
      tabIndex={0}
      aria-label={t("media.reposition.label")}
      aria-describedby={`${hintId} ${hintId}-keys`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onLostPointerCapture={onPointerUp}
      onKeyDown={onKeyDown}
      className={cn(
        "absolute inset-0 z-20 touch-none rounded-[inherit] outline-none ring-2 ring-primary ring-inset focus-visible:ring-3",
        grabbing ? "cursor-grabbing" : "cursor-grab",
        className,
      )}
    >
      <div className="pointer-events-none absolute inset-x-0 top-2 flex justify-center px-2">
        <p
          id={hintId}
          className="glass-float flex items-center gap-1.5 rounded-full px-3 py-1 text-center text-xs text-foreground"
        >
          <Move aria-hidden className="size-3.5 shrink-0" />
          {t("media.reposition.hint")}
        </p>
      </div>
      <p id={`${hintId}-keys`} className="sr-only">
        {t("media.reposition.keys")}
      </p>
      <p className="sr-only" aria-live="polite">
        {t("media.reposition.position", { x: state.draft.x, y: state.draft.y })}
      </p>
      {/* On glass: readable over any image, in the app as in the wiki. */}
      <div className="glass-float absolute right-2 bottom-2 flex max-w-[calc(100%-1rem)] flex-wrap justify-end gap-1 rounded-lg p-1">
        <Button type="button" size="sm" variant="ghost" onClick={state.cancel}>
          <X />
          {t("media.reposition.cancel")}
        </Button>
        <Button type="button" size="sm" onClick={state.done}>
          <Check />
          {t("media.reposition.done")}
        </Button>
      </div>
    </div>
  );
}
