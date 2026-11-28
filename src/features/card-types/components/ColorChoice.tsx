import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { isHexColor } from "@/features/world-theme/accent";
import { cn } from "@/lib/utils";
import { colorLabel, isCustomColor, TYPE_COLORS, typeColor } from "../colors";
import { ChoiceTiles } from "./ChoiceTiles";

type ColorChoiceProps = {
  /** Accessible name of the palette (« Couleur »). */
  label: string;
  /** A color of the palette, or a free colour `#rrggbb`. */
  value: string;
  /** A swatch picked, or the free colour settled (the picker closed or left). */
  onChange: (color: string) => void;
  /** The free colour while it is dragged, at most once a frame. */
  onPreview?: (color: string) => void;
  className?: string;
  /** Size and shape of each tile. */
  tileClassName?: string;
  /** Size of the colour dot in a tile. */
  dotClassName?: string;
};

/**
 * The nine colors of the palette, then « Custom colour » (#587): a hue wheel
 * that opens the system colour picker (the native `<input type="color">`,
 * a full spectrum with RGB and hex fields). While it is dragged, the colour
 * shows at most once a frame (#593's lesson) and is saved once, when the
 * picker closes or loses the focus. A free colour is drawn in a variant
 * readable in each mode (`typeColor`).
 */
export function ColorChoice({
  label,
  value,
  onChange,
  onPreview,
  className,
  tileClassName,
  dotClassName = "size-4",
}: ColorChoiceProps) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  // The colour dragged and not saved yet, and the frame that shows it.
  const latest = useRef<string | null>(null);
  const frame = useRef(0);
  const [draft, setDraft] = useState<string | null>(null);
  // Where the picker starts from when a swatch is chosen: its colour as shown.
  const [seed, setSeed] = useState<string | null>(null);
  const shown = draft ?? value;
  const custom = isCustomColor(shown);

  // The saved colour came back (or changed elsewhere): no draft to show.
  // biome-ignore lint/correctness/useExhaustiveDependencies: on a new value only
  useEffect(() => {
    if (latest.current === null) setDraft(null);
  }, [value]);

  const show = () => {
    frame.current = 0;
    const color = latest.current;
    if (color === null) return;
    setDraft(color);
    onPreview?.(color);
  };
  const preview = (color: string) => {
    if (!isHexColor(color)) return;
    latest.current = color.toLowerCase();
    if (!frame.current) frame.current = requestAnimationFrame(show);
  };
  const commit = () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    const color = latest.current;
    latest.current = null;
    if (color === null) return;
    if (color === value) setDraft(null);
    else {
      setDraft(color);
      onChange(color);
    }
  };
  const commitRef = useRef(commit);
  commitRef.current = commit;
  // The native `change` fires when the picker closes; React's `onChange` is `input`.
  useEffect(() => {
    const element = input.current;
    const onClose = () => commitRef.current();
    element?.addEventListener("change", onClose);
    return () => {
      element?.removeEventListener("change", onClose);
      // Closed with the picker still open: the colour is not lost.
      commitRef.current();
    };
  }, []);

  const startFrom = () => {
    if (isCustomColor(shown) || !input.current) return;
    const color = getComputedStyle(input.current).getPropertyValue(`--bz-type-${shown}`).trim();
    setSeed(isHexColor(color) ? color.toLowerCase() : null);
  };

  const customLabel = custom
    ? t("cardTypes.color.customValue", { color: shown })
    : t("cardTypes.color.custom");

  return (
    <div className={cn("flex flex-wrap items-center gap-1", className)}>
      <ChoiceTiles
        label={label}
        value={custom ? "" : shown}
        onChange={(color) => {
          latest.current = null;
          setDraft(null);
          onChange(color);
        }}
        className="contents"
        {...(tileClassName !== undefined && { tileClassName })}
        choices={TYPE_COLORS.map((color) => ({
          value: color,
          label: t(colorLabel(color)),
          content: (
            <span
              aria-hidden
              className={cn("rounded-full", dotClassName)}
              style={{ background: typeColor(color) }}
            />
          ),
        }))}
      />
      <span
        title={customLabel}
        data-state={custom ? "checked" : "unchecked"}
        className={cn(
          "relative flex items-center justify-center rounded-lg border border-border bg-transparent transition outline-none hover:bg-accent has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 data-[state=checked]:border-primary",
          tileClassName,
        )}
      >
        <span
          aria-hidden
          className={cn("flex items-center justify-center rounded-full", dotClassName)}
          style={{ background: "var(--bz-spectrum)" }}
        >
          {custom && (
            <span
              className="size-[62%] rounded-full shadow-[0_0_0_1.5px_var(--bz-bg)]"
              style={{ background: typeColor(shown) }}
            />
          )}
        </span>
        <input
          ref={input}
          type="color"
          aria-label={customLabel}
          value={custom ? shown : (seed ?? "#000000")}
          onPointerDown={startFrom}
          onFocus={startFrom}
          onChange={(event) => preview(event.target.value)}
          onBlur={commit}
          className="absolute inset-0 size-full cursor-pointer rounded-full opacity-0"
        />
      </span>
    </div>
  );
}
