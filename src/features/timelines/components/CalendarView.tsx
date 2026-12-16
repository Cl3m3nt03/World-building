import { CalendarDays, CalendarRange, ChevronLeft, ChevronRight, Grid3x3 } from "lucide-react";
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { typeColor } from "@/features/card-types";
import type { Card, Timeline, TimelineItem, WorldCalendar } from "@/lib/bindings";
import { cn } from "@/lib/utils";
import { formatDate, fromDays, monthName, weekday, weekdayName, weekLength } from "../calendar";
import {
  type CalendarScale,
  dayCounts,
  itemSpan,
  monthRows,
  monthSpan,
  moveFocus,
  rowSegments,
  type Segment,
  shortName,
  shownSpan,
  sortItems,
  stepPeriod,
  weekStartOf,
  yearSpan,
} from "../calendarGrid";
import { useCalendarWords, useWeekWords } from "../useCalendar";

/** Lines of items a week of the month view shows before « + N ». */
const MONTH_LANES = 3;

type Props = {
  timeline: Timeline;
  calendar: WorldCalendar;
  cardsById: ReadonlyMap<string, Card>;
  scale: CalendarScale;
  /** The focused day: it sets the month, week or year shown. */
  at: number;
  onAtChange: (day: number) => void;
  onScaleChange: (scale: CalendarScale) => void;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Items left out by the tag filter: shown faded. */
  dimmedIds?: ReadonlySet<string> | undefined;
};

/**
 * A timeline drawn on the world's calendar (ADR 0022): a month (the
 * default), a week or a year, with the same items as the timeline.
 * Items dated to the year or the month are in bands, never on a day.
 */
export function CalendarView({
  timeline,
  calendar,
  cardsById,
  scale,
  at,
  onAtChange,
  onScaleChange,
  selectedId,
  onSelect,
  dimmedIds,
}: Props) {
  const { t } = useTranslation();
  const words = useCalendarWords();
  const week = useWeekWords();
  const span = shownSpan(calendar, scale, at);
  const sorted = sortItems(calendar, timeline.items, span);
  const nameOf = (item: TimelineItem) =>
    item.title.trim() || (item.cardId ? cardsById.get(item.cardId)?.title : "") || "";
  const datesOf = (item: TimelineItem) => {
    const start = formatDate(calendar, item.start, item.precision, words);
    return item.end === null
      ? start
      : `${start} – ${formatDate(calendar, item.end, item.precision, words)}`;
  };

  // The grid takes the focus back on its new day after a key moved it.
  const grid = useRef<HTMLDivElement>(null);
  const wantsFocus = useRef(false);
  useEffect(() => {
    if (!wantsFocus.current) return;
    wantsFocus.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-day="${at}"]`)?.focus();
  });
  // The items of a day, listed in a popover (« + N », or Enter on a day).
  const [listed, setListed] = useState<number | null>(null);

  // « 12 Brume 300 AdA, Forgeron, 2 éléments : Bataille, Couronnement ».
  const dayLabel = (day: number, count: number, titles: string[]) => {
    const label = t("timelines.calendar.cell", {
      count,
      date: formatDate(calendar, day, "day", words),
      weekday: weekdayName(calendar, weekday(calendar, day), week),
    });
    return titles.length > 0
      ? t("timelines.calendar.cellTitles", { label, titles: titles.join(", ") })
      : label;
  };
  const dayItems = (day: number) =>
    sorted.days.filter((item) => {
      const covered = itemSpan(calendar, item);
      return covered.from <= day && day <= covered.to;
    });

  const onCellKey = (event: KeyboardEvent, day: number) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (scale === "year") {
        wantsFocus.current = true;
        onScaleChange("month");
        onAtChange(day);
      } else if (dayItems(day).length > 0) {
        setListed(day);
      }
      return;
    }
    const next = moveFocus(calendar, day, event.key);
    if (next === null) return;
    event.preventDefault();
    wantsFocus.current = true;
    onAtChange(next);
  };

  const periodName =
    scale === "year"
      ? formatDate(calendar, at, "year", words)
      : scale === "month"
        ? formatDate(calendar, at, "month", words)
        : t("timelines.calendar.weekTitle", {
            from: formatDate(calendar, span.from, "day", words),
            to: formatDate(calendar, span.to, "day", words),
          });

  const chip = (item: TimelineItem, className?: string) => (
    <ItemChip
      key={item.id}
      item={item}
      name={nameOf(item)}
      label={`${nameOf(item)}, ${datesOf(item)}`}
      selected={item.id === selectedId}
      dimmed={dimmedIds?.has(item.id) ?? false}
      onSelect={() => onSelect(item.id)}
      className={className}
    />
  );

  // The days are one roving tab stop: the focused day, `at`.
  const cellProps = (day: number) => ({
    "data-day": day,
    onFocus: () => {
      if (day !== at) onAtChange(day);
    },
  });

  return (
    <section
      aria-label={t("timelines.calendar.label", { name: timeline.title })}
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-2"
    >
      <div className="flex flex-wrap items-center gap-2 px-1">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t(`timelines.calendar.previous.${scale}`)}
          title={t(`timelines.calendar.previous.${scale}`)}
          onClick={() => onAtChange(stepPeriod(calendar, scale, at, -1))}
        >
          <ChevronLeft />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t(`timelines.calendar.next.${scale}`)}
          title={t(`timelines.calendar.next.${scale}`)}
          onClick={() => onAtChange(stepPeriod(calendar, scale, at, 1))}
        >
          <ChevronRight />
        </Button>
        <h2 aria-live="polite" className="font-heading text-base font-semibold">
          {periodName}
        </h2>
        <ToggleGroup
          type="single"
          value={scale}
          onValueChange={(next) => {
            if (next === "month" || next === "week" || next === "year") onScaleChange(next);
          }}
          aria-label={t("timelines.calendar.scale.label")}
          className="ml-auto rounded-full border border-border p-0.5"
        >
          <ToggleGroupItem value="month" className="rounded-full px-3">
            <CalendarDays />
            {t("timelines.calendar.scale.month")}
          </ToggleGroupItem>
          <ToggleGroupItem value="week" className="rounded-full px-3">
            <CalendarRange />
            {t("timelines.calendar.scale.week")}
          </ToggleGroupItem>
          <ToggleGroupItem value="year" className="rounded-full px-3">
            <Grid3x3 />
            {t("timelines.calendar.scale.year")}
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      {sorted.years.length > 0 ? (
        <Band label={t("timelines.calendar.wholeYear")}>
          {sorted.years.map((item) => chip(item))}
        </Band>
      ) : null}
      {scale !== "year" && sorted.months.length > 0 ? (
        <Band label={t("timelines.calendar.wholeMonth")}>
          {sorted.months.map((item) => chip(item))}
        </Band>
      ) : null}

      <Popover
        open={listed !== null}
        onOpenChange={(open) => {
          if (!open) setListed(null);
        }}
      >
        <div ref={grid} className="min-h-0 flex-1 overflow-auto pb-16">
          {scale === "year" ? (
            <YearView
              calendar={calendar}
              at={at}
              items={timeline.items}
              monthItems={sorted.months}
              chip={chip}
              cellProps={cellProps}
              onCellKey={onCellKey}
              dayLabel={(day, count) => dayLabel(day, count, [])}
              onOpenMonth={(day) => {
                onScaleChange("month");
                onAtChange(day);
              }}
            />
          ) : (
            // A grid of days drawn as a CSS grid: its periods span several cells.
            // biome-ignore lint/a11y/useSemanticElements: a table cannot hold bars across its cells
            <div
              role="grid"
              aria-label={t("timelines.calendar.gridLabel", {
                name: timeline.title,
                period: periodName,
              })}
              className="flex min-h-full flex-col rounded-lg border border-border"
            >
              {/* biome-ignore lint/a11y/useSemanticElements: see the grid */}
              {/* biome-ignore lint/a11y/useFocusableInteractive: the days take the focus, not their rows */}
              <div role="row" className="grid border-b border-border" style={columns(calendar)}>
                {Array.from({ length: weekLength(calendar) }, (_, index) => {
                  const name = weekdayName(calendar, index, week);
                  return (
                    // biome-ignore lint/a11y/useSemanticElements: see the grid
                    // biome-ignore lint/a11y/useFocusableInteractive: a header is read, not focused
                    <div
                      // biome-ignore lint/suspicious/noArrayIndexKey: weekdays are known by their place
                      key={index}
                      role="columnheader"
                      aria-label={name}
                      title={name}
                      className="truncate px-2 py-1 text-xs font-medium text-muted-foreground"
                    >
                      {scale === "week" ? name : shortName(name)}
                    </div>
                  );
                })}
              </div>
              {(scale === "month"
                ? monthRows(calendar, fromDays(calendar, at).year, fromDays(calendar, at).month)
                : [weekDays(calendar, at)]
              ).map((cells) => (
                <WeekRow
                  key={cells.find((day) => day !== null) ?? 0}
                  calendar={calendar}
                  cells={cells}
                  segments={rowSegments(calendar, sorted.days, cells)}
                  lanes={scale === "month" ? MONTH_LANES : Number.POSITIVE_INFINITY}
                  tall={scale === "week"}
                  at={at}
                  listed={listed}
                  showMonth={scale === "week"}
                  nameOf={nameOf}
                  datesOf={datesOf}
                  selectedId={selectedId}
                  dimmedIds={dimmedIds}
                  onSelect={onSelect}
                  onMore={setListed}
                  cellProps={cellProps}
                  onCellKey={onCellKey}
                  dayLabel={(day) => {
                    const items = dayItems(day);
                    return dayLabel(day, items.length, items.map(nameOf));
                  }}
                />
              ))}
            </div>
          )}
        </div>
        {listed !== null ? (
          <PopoverContent
            align="start"
            className="w-72"
            onCloseAutoFocus={(event) => {
              // Back on the day, not on the page.
              event.preventDefault();
              grid.current?.querySelector<HTMLElement>(`[data-day="${at}"]`)?.focus();
            }}
          >
            <p className="mb-2 text-sm font-medium">
              {t("timelines.calendar.dayItems", {
                date: formatDate(calendar, listed, "day", words),
              })}
            </p>
            <ul className="flex flex-col gap-1">
              {dayItems(listed).map((item) => (
                <li key={item.id}>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-auto w-full justify-start py-1.5 text-left"
                    style={{ "--item": typeColor(item.color) } as CSSProperties}
                    onClick={() => {
                      onSelect(item.id);
                      setListed(null);
                    }}
                  >
                    <span aria-hidden className="size-2 shrink-0 rounded-full bg-[var(--item)]" />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate">{nameOf(item)}</span>
                      <span className="truncate text-xs font-normal text-muted-foreground">
                        {datesOf(item)}
                      </span>
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          </PopoverContent>
        ) : null}
      </Popover>
    </section>
  );
}

/** The grid's columns: one per weekday. */
function columns(calendar: WorldCalendar): CSSProperties {
  return { gridTemplateColumns: `repeat(${weekLength(calendar)}, minmax(0, 1fr))` };
}

/** The days of the week holding `at`. */
function weekDays(calendar: WorldCalendar, at: number): number[] {
  const from = weekStartOf(calendar, at);
  return Array.from({ length: weekLength(calendar) }, (_, index) => from + index);
}

/** « Toute l'année » or « Tout le mois »: the items of a less precise date. */
function Band({ label, children }: { label: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a labelled list of items, not a form group
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5 px-1">
      <span className="w-28 shrink-0 text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

/** An item as a small labelled chip, in a band or a list. */
function ItemChip({
  item,
  name,
  label,
  selected,
  dimmed,
  onSelect,
  className,
}: {
  item: TimelineItem;
  name: string;
  label: string;
  selected: boolean;
  dimmed: boolean;
  onSelect: () => void;
  className?: string | undefined;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      title={label}
      onClick={onSelect}
      style={{ "--item": typeColor(item.color) } as CSSProperties}
      className={cn(
        "flex max-w-60 items-center gap-1.5 rounded-full border border-[color-mix(in_oklab,var(--item)_55%,transparent)] bg-[color-mix(in_oklab,var(--item)_18%,transparent)] px-2 py-0.5 text-xs font-medium outline-none",
        "hover:bg-[color-mix(in_oklab,var(--item)_30%,transparent)] focus-visible:ring-2 focus-visible:ring-ring",
        selected && "ring-2 ring-ring",
        dimmed && "opacity-30",
        className,
      )}
    >
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-[var(--item)]" />
      <span className="truncate">{name}</span>
    </button>
  );
}

type CellProps = (day: number) => {
  "data-day": number;
  onFocus: () => void;
};
type CellKey = (event: KeyboardEvent, day: number) => void;

/**
 * A week of the grid: its cells, then the items of the day on lines above
 * them (a period is one bar across its days, cut at the row's ends).
 */
function WeekRow({
  calendar,
  cells,
  segments,
  lanes,
  tall,
  at,
  listed,
  showMonth,
  nameOf,
  datesOf,
  selectedId,
  dimmedIds,
  onSelect,
  onMore,
  cellProps,
  onCellKey,
  dayLabel,
}: {
  calendar: WorldCalendar;
  cells: (number | null)[];
  segments: Segment[];
  lanes: number;
  tall: boolean;
  at: number;
  listed: number | null;
  showMonth: boolean;
  nameOf: (item: TimelineItem) => string;
  datesOf: (item: TimelineItem) => string;
  selectedId: string | null;
  dimmedIds: ReadonlySet<string> | undefined;
  onSelect: (id: string) => void;
  onMore: (day: number) => void;
  cellProps: CellProps;
  onCellKey: CellKey;
  dayLabel: (day: number) => string;
}) {
  const { t } = useTranslation();
  const words = useCalendarWords();
  const used = segments.reduce((most, segment) => Math.max(most, segment.lane + 1), 0);
  const shown = Math.min(used, lanes);
  const hidden = (column: number) =>
    segments.filter(
      (segment) => segment.lane >= lanes && segment.first <= column && column <= segment.last,
    ).length;
  const lineHeight = tall ? "1.75rem" : "1.375rem";
  const style: CSSProperties = {
    ...columns(calendar),
    gridTemplateRows: `${tall ? "2.25rem" : "1.75rem"} repeat(${Math.max(shown, tall ? 4 : MONTH_LANES)}, ${lineHeight}) ${tall ? "1fr" : "1.25rem"}`,
  };
  const lastColumn = cells.length - 1;
  return (
    // biome-ignore lint/a11y/useSemanticElements: see the grid
    // biome-ignore lint/a11y/useFocusableInteractive: the days take the focus, not their rows
    <div
      role="row"
      className={cn(
        "relative grid border-b border-border last:border-b-0",
        tall ? "min-h-full flex-1" : "min-h-28 flex-1",
      )}
      style={style}
    >
      {cells.map((day, column) => {
        const place = { gridColumn: column + 1, gridRow: "1 / -1" };
        if (day === null) {
          return (
            // biome-ignore lint/a11y/useSemanticElements: see the grid
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: empty cells are known by their place
              key={`empty-${column}`}
              role="gridcell"
              tabIndex={-1}
              aria-disabled
              className={cn("bg-muted/40", column < lastColumn && "border-r border-border")}
              style={place}
            />
          );
        }
        const date = fromDays(calendar, day);
        const cell = (
          // biome-ignore lint/a11y/useSemanticElements: see the grid
          <div
            key={day}
            role="gridcell"
            aria-label={dayLabel(day)}
            aria-selected={day === at}
            tabIndex={day === at ? 0 : -1}
            className={cn(
              "flex cursor-default flex-col px-1.5 py-1 outline-none",
              column < lastColumn && "border-r border-border",
              "focus-visible:relative focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
              day === at && "bg-accent/50",
            )}
            style={place}
            {...cellProps(day)}
            onKeyDown={(event) => onCellKey(event, day)}
            onClick={(event) => event.currentTarget.focus()}
          >
            <span aria-hidden className="text-xs font-medium tabular-nums text-muted-foreground">
              {showMonth && (date.day === 1 || day === cells[0])
                ? words
                    .day(
                      date.day,
                      monthName(calendar, date.month, words),
                      "",
                      Boolean(calendar.months[date.month - 1]?.name.trim()),
                    )
                    .trim()
                : date.day}
            </span>
          </div>
        );
        return day === listed ? (
          <PopoverAnchor key={day} asChild>
            {cell}
          </PopoverAnchor>
        ) : (
          cell
        );
      })}
      {segments
        .filter((segment) => segment.lane < lanes)
        .map((segment) => (
          <SegmentChip
            key={segment.item.id}
            segment={segment}
            name={nameOf(segment.item)}
            label={`${nameOf(segment.item)}, ${datesOf(segment.item)}`}
            selected={segment.item.id === selectedId}
            dimmed={dimmedIds?.has(segment.item.id) ?? false}
            onSelect={() => onSelect(segment.item.id)}
          />
        ))}
      {cells.map((day, column) => {
        const count = hidden(column);
        if (day === null || count === 0) return null;
        return (
          <button
            key={`more-${day}`}
            type="button"
            tabIndex={-1}
            aria-label={t("timelines.calendar.moreLabel", {
              count,
              date: formatDate(calendar, day, "day", words),
            })}
            onClick={() => onMore(day)}
            className="z-10 mx-1 self-center justify-self-start rounded px-1 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
            style={{ gridColumn: column + 1, gridRow: -2 }}
          >
            {t("timelines.calendar.more", { count })}
          </button>
        );
      })}
    </div>
  );
}

/** A day-dated item on its line: a dot and its name, or a period's bar. */
function SegmentChip({
  segment,
  name,
  label,
  selected,
  dimmed,
  onSelect,
}: {
  segment: Segment;
  name: string;
  label: string;
  selected: boolean;
  dimmed: boolean;
  onSelect: () => void;
}) {
  const { item, first, last, lane, starts, ends } = segment;
  const period = item.end !== null && item.end > item.start;
  return (
    <button
      type="button"
      tabIndex={-1}
      title={label}
      aria-label={label}
      onClick={onSelect}
      style={
        {
          "--item": typeColor(item.color),
          gridColumn: `${first + 1} / ${last + 2}`,
          gridRow: lane + 2,
        } as CSSProperties
      }
      className={cn(
        "z-10 my-px flex min-w-0 items-center gap-1 overflow-hidden px-1.5 text-left text-xs font-medium whitespace-nowrap outline-none",
        period
          ? cn(
              "border-y border-[color-mix(in_oklab,var(--item)_55%,transparent)] bg-[color-mix(in_oklab,var(--item)_24%,transparent)] hover:bg-[color-mix(in_oklab,var(--item)_34%,transparent)]",
              starts ? "ml-1 rounded-l-md border-l-[3px] border-l-[var(--item)]" : "",
              ends ? "mr-1 rounded-r-md border-r" : "",
            )
          : "mx-1 rounded-md hover:bg-accent/70",
        selected && "ring-2 ring-ring",
        dimmed && "opacity-30",
      )}
    >
      {period ? null : (
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-[var(--item)]" />
      )}
      <span className="truncate">{name}</span>
    </button>
  );
}

/**
 * The year: each month as a small grid, its days with items marked. Items
 * dated to a month are under its name; a day opens the month on it.
 */
function YearView({
  calendar,
  at,
  items,
  monthItems,
  chip,
  cellProps,
  onCellKey,
  dayLabel,
  onOpenMonth,
}: {
  calendar: WorldCalendar;
  at: number;
  items: readonly TimelineItem[];
  monthItems: TimelineItem[];
  chip: (item: TimelineItem, className?: string) => ReactNode;
  cellProps: CellProps;
  onCellKey: CellKey;
  dayLabel: (day: number, count: number) => string;
  onOpenMonth: (day: number) => void;
}) {
  const { t } = useTranslation();
  const words = useCalendarWords();
  const week = useWeekWords();
  const { year } = fromDays(calendar, at);
  const counts = dayCounts(calendar, items, yearSpan(calendar, year));
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4 p-1">
      {calendar.months.map((_, index) => {
        const month = index + 1;
        const span = monthSpan(calendar, year, month);
        const name = monthName(calendar, month, words);
        const own = monthItems.filter((item) => {
          const covered = itemSpan(calendar, item);
          return covered.from <= span.to && covered.to >= span.from;
        });
        return (
          <section key={month} aria-label={name} className="flex flex-col gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="self-start font-heading font-semibold"
              aria-label={t("timelines.calendar.openMonth", { month: name })}
              onClick={() => onOpenMonth(span.from)}
            >
              {name}
            </Button>
            {own.length > 0 ? (
              <div className="flex flex-wrap gap-1">{own.map((item) => chip(item))}</div>
            ) : null}
            <table
              aria-label={formatDate(calendar, span.from, "month", words)}
              className="w-full table-fixed border-collapse"
            >
              <thead>
                <tr>
                  {Array.from({ length: weekLength(calendar) }, (_, column) => {
                    const day = weekdayName(calendar, column, week);
                    return (
                      <th
                        // biome-ignore lint/suspicious/noArrayIndexKey: weekdays are known by their place
                        key={column}
                        scope="col"
                        aria-label={day}
                        title={day}
                        className="truncate text-center text-[10px] font-normal text-muted-foreground"
                      >
                        {Array.from(day)[0]}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {monthRows(calendar, year, month).map((cells) => (
                  <tr key={cells.find((day) => day !== null) ?? 0}>
                    {cells.map((day, column) => {
                      if (day === null) {
                        return (
                          // biome-ignore lint/suspicious/noArrayIndexKey: empty cells are known by their place
                          <td key={`empty-${column}`} aria-disabled />
                        );
                      }
                      const count = counts.get(day) ?? 0;
                      return (
                        <td
                          key={day}
                          aria-label={dayLabel(day, count)}
                          tabIndex={day === at ? 0 : -1}
                          className={cn(
                            "relative h-7 cursor-pointer rounded text-center text-xs tabular-nums outline-none",
                            "hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
                            count > 0 ? "font-semibold text-foreground" : "text-muted-foreground",
                            day === at && "bg-accent/60",
                          )}
                          {...cellProps(day)}
                          onKeyDown={(event) => onCellKey(event, day)}
                          onClick={() => onOpenMonth(day)}
                        >
                          {fromDays(calendar, day).day}
                          {count > 0 ? (
                            <span
                              aria-hidden
                              className="absolute bottom-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-primary"
                            />
                          ) : null}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
  );
}
