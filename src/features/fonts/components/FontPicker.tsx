import { Check, ChevronDown, Plus, Search } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppErrorMessage } from "@/components/AppErrorMessage";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { WorldFont } from "@/lib/bindings";
import { fold } from "@/lib/text";
import { cn } from "@/lib/utils";
import { loadWorldFont } from "../fontFaces";
import { customFontStack, parseFont, worldFontRef } from "../fontRef";
import { fontRights } from "../fontRights";
import { useFont, useImportFonts, useWorldFonts } from "../hooks/useWorldFonts";
import { pickFontFiles } from "../pickFontFiles";
import { FontBadge, RightsBadge } from "./FontBadge";

/** A font the place offers besides the world's: shipped with the app, or generic. */
export type ShippedFont = {
  /** What the place saves. */
  value: string;
  name: string;
  /** Its CSS `font-family`. */
  family: string;
};

type Option = ShippedFont & { group: "shipped" | "world"; font?: WorldFont };

/** Rows jumped by Page Up and Page Down. */
const PAGE = 8;

/**
 * The font picker (ADR 0020), the same wherever a font is chosen: a button
 * with the current font, which opens a searchable list grouped by origin,
 * each name in its own font, with a larger preview. The search field keeps
 * the focus; the list follows it (combobox pattern).
 */
export function FontPicker({
  label,
  value,
  onChange,
  shipped,
  fallback,
  className,
}: {
  label: string;
  /** The font in use, by the reference saved. */
  value: string;
  onChange: (value: string) => void;
  shipped: readonly ShippedFont[];
  /** The CSS `font-family` of the place's default, behind any other font. */
  fallback: string;
  className?: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const labelId = useId();
  const valueId = useId();
  const problemId = useId();
  const problem = useFont(value);
  const source = parseFont(value);
  const own = shipped.find((font) => font.value === value);
  const name = own?.name ?? (source.origin === "shipped" ? source.key : source.family);
  const family = own?.family ?? customFontStack(value, fallback) ?? fallback;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <span id={labelId} className="text-sm leading-none font-medium">
        {label}
      </span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          aria-labelledby={`${labelId} ${valueId}`}
          aria-describedby={problem ? problemId : undefined}
          className="flex h-8 w-full min-w-0 items-center justify-between gap-1.5 rounded-md border border-input bg-(--bz-field) pr-2 pl-2.5 text-sm shadow-(--bz-field-inset) transition-[border-color,box-shadow] duration-(--bz-duration-fast) ease-atlas outline-none hover:border-[color-mix(in_oklab,var(--primary)_45%,var(--input))] focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/30"
        >
          <span id={valueId} className="truncate leading-8" style={{ fontFamily: family }}>
            {name}
          </span>
          <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent
          align="start"
          collisionPadding={8}
          // The list gives way when neither side has room for all of it.
          className="flex max-h-(--radix-popover-content-available-height) w-84 flex-col p-0"
          aria-label={label}
        >
          <FontList
            label={label}
            value={value}
            shipped={shipped}
            fallback={fallback}
            onPick={(next) => {
              setOpen(false);
              if (next !== value) onChange(next);
            }}
          />
        </PopoverContent>
      </Popover>
      {problem && (
        <p id={problemId} className="text-xs text-muted-foreground">
          {t(`fonts.problem.${problem}`, { name })}
        </p>
      )}
    </div>
  );
}

function FontList({
  label,
  value,
  shipped,
  fallback,
  onPick,
}: {
  label: string;
  value: string;
  shipped: readonly ShippedFont[];
  fallback: string;
  onPick: (value: string) => void;
}) {
  const { t } = useTranslation();
  const { data: worldFonts, error } = useWorldFonts();
  const importFonts = useImportFonts();
  const [query, setQuery] = useState("");
  const listId = useId();
  const list = useRef<HTMLDivElement>(null);

  // Each name is written in its own font.
  useEffect(() => {
    for (const font of worldFonts ?? []) void loadWorldFont(font);
  }, [worldFonts]);

  const needle = fold(query.trim());
  const options: Option[] = [
    ...shipped.map((font) => ({ ...font, group: "shipped" as const })),
    ...(worldFonts ?? []).map((font) => {
      const ref = worldFontRef(font.family);
      return {
        value: ref,
        name: font.family,
        family: customFontStack(ref, fallback) ?? fallback,
        group: "world" as const,
        font,
      };
    }),
  ].filter((option) => fold(option.name).includes(needle));

  // Opens on the font in use; a search starts again from the top.
  const [active, setActive] = useState<string | null>(value);
  const found = options.findIndex((option) => option.value === active);
  const index = Math.max(found, 0);
  const current = options[index];
  const optionId = (i: number) => `${listId}-${i}`;

  // Returns nothing: scrollIntoView answers a promise in recent WebView2
  // versions, which an effect must not hand to React as its cleanup.
  const show = (id: string) => {
    list.current?.querySelector(`[id="${id}"]`)?.scrollIntoView?.({ block: "nearest" });
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the list opens
  useEffect(() => show(optionId(index)), []);

  const move = (to: number) => {
    const next = Math.min(Math.max(to, 0), options.length - 1);
    setActive(options[next]?.value ?? null);
    show(optionId(next));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") move(index + 1);
    else if (event.key === "ArrowUp") move(index - 1);
    else if (event.key === "PageDown") move(index + PAGE);
    else if (event.key === "PageUp") move(index - PAGE);
    else if (event.key === "Home") move(0);
    else if (event.key === "End") move(options.length - 1);
    else if (event.key === "Enter") {
      if (current) onPick(current.value);
    } else return;
    event.preventDefault();
  };

  const addFont = async () => {
    const paths = await pickFontFiles(t("fonts.importPickerTitle"), t("fonts.fileFilter"));
    if (paths.length === 0) return;
    const { imported, failed } = await importFonts.mutateAsync(paths);
    const added = imported[0];
    // The picker was opened to choose: the font just added is chosen.
    if (added && failed.length === 0) onPick(worldFontRef(added.family));
  };

  const group = (name: Option["group"], title: string, empty?: ReactNode) => {
    const rows = options
      .map((option, i) => ({ option, i }))
      .filter(({ option }) => option.group === name);
    if (rows.length === 0 && (!empty || needle)) return null;
    const titleId = `${listId}-${name}`;
    return (
      // biome-ignore lint/a11y/useSemanticElements: a group of options of a listbox, not of fields
      <div role="group" aria-labelledby={titleId} className="flex shrink-0 flex-col pb-1">
        <p id={titleId} className="rubric px-2 pt-1.5 pb-1">
          {title}
        </p>
        {rows.length === 0 && empty}
        {rows.map(({ option, i }) => (
          // biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard goes through the search field (aria-activedescendant)
          <div
            key={option.value}
            id={optionId(i)}
            role="option"
            tabIndex={-1}
            aria-selected={option.value === value}
            onMouseMove={() => setActive(option.value)}
            onClick={() => onPick(option.value)}
            className={cn(
              "flex h-9 shrink-0 cursor-default items-center gap-2 overflow-hidden rounded-md px-2",
              i === index && "bg-muted",
            )}
          >
            <Check
              aria-hidden
              className={cn("size-4 shrink-0 text-primary", option.value !== value && "invisible")}
            />
            <span
              className="min-w-0 flex-1 truncate text-base leading-9"
              style={{ fontFamily: option.family }}
            >
              {option.name}
            </span>
            {option.font && <RightsBadge font={option.font} />}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-col">
      <div className="relative shrink-0 p-2 pb-1">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-4.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <input
          role="combobox"
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={current ? optionId(index) : undefined}
          aria-label={t("fonts.search")}
          // biome-ignore lint/a11y/noAutofocus: the picker opens to be typed into
          autoFocus
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(null);
          }}
          onKeyDown={onKeyDown}
          placeholder={t("fonts.search")}
          className="h-8 w-full rounded-md border border-input bg-(--bz-field) pr-2 pl-8 text-sm shadow-(--bz-field-inset) outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/30"
        />
      </div>
      <div
        ref={list}
        id={listId}
        role="listbox"
        aria-label={label}
        className="flex max-h-64 min-h-20 flex-col overflow-y-auto px-1.5"
      >
        {group("shipped", t("fonts.group.shipped"))}
        {group(
          "world",
          t("fonts.group.world"),
          <p className="px-2 pb-1.5 text-xs text-muted-foreground">{t("fonts.noneYet")}</p>,
        )}
      </div>
      {options.length === 0 && (
        <p role="status" className="px-3 py-3 text-center text-sm text-muted-foreground">
          {t("fonts.noMatch", { query })}
        </p>
      )}
      {current && (
        <div className="flex shrink-0 flex-col gap-1 border-t border-border px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-xs text-muted-foreground">
              {t("fonts.previewOf", { name: current.name })}
            </p>
            {current.group === "world" && <FontBadge>{t("fonts.followsWorld")}</FontBadge>}
          </div>
          <div aria-hidden className="overflow-hidden" style={{ fontFamily: current.family }}>
            <p className="truncate text-xl leading-8 font-bold">{t("fonts.sampleTitle")}</p>
            <p className="line-clamp-2 text-sm leading-5">{t("fonts.sampleText")}</p>
          </div>
          {current.font && fontRights(current.font) !== "all" && (
            <p className="text-xs text-muted-foreground">
              {t(`fonts.rightsDetail.${fontRights(current.font)}`)}
            </p>
          )}
        </div>
      )}
      <div className="flex shrink-0 flex-col gap-1.5 border-t border-border p-1.5">
        <button
          type="button"
          onClick={() => void addFont()}
          disabled={importFonts.isPending}
          className="inline-flex h-7 w-fit items-center gap-1.5 rounded-md px-2 text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
        >
          <Plus aria-hidden className="size-4" />
          {t("fonts.addToWorld")}
        </button>
        {importFonts.data?.failed.map(({ name, error }) => (
          <AppErrorMessage key={name} error={error} />
        ))}
        {error && <AppErrorMessage error={error} />}
      </div>
    </div>
  );
}
