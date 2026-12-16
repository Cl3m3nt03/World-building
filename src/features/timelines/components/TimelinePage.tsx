import { Link, useMatch, useNavigate, useParams } from "@tanstack/react-router";
import {
  BookOpen,
  CalendarDays,
  CalendarSearch,
  CircleHelp,
  Diamond,
  GitCommitHorizontal,
  Globe,
  IdCard,
  ListFilter,
  Maximize,
  Play,
  Plus,
  RectangleHorizontal,
  Redo2,
  Rows3,
  Settings2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppErrorMessage } from "@/components/AppErrorMessage";
import { DocumentTitleField } from "@/components/DocumentTitleField";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useCardList } from "@/features/cards";
import { useMarkOpened } from "@/features/cards/hooks/useCards";
import { useDocumentTabs, useIsActivePane } from "@/features/document-tabs";
import { useSetWikiVisible, useWikiPages } from "@/features/wiki/hooks/useWiki";
import type { Card, DatePrecision, Timeline, TimelineItem, WorldCalendar } from "@/lib/bindings";
import { documentRoute, wikiTimelineRoute } from "@/lib/documentRoute";
import { livesAt } from "../ages";
import { formatDate, weekday, weekLength } from "../calendar";
import { type CalendarScale, openingDay, shownSpan, type TimelineSearch } from "../calendarGrid";
import { shiftDay, snapDay } from "../edit";
import { useTimelineEditor } from "../hooks/useTimelineEditor";
import { useCardDates, useRenameTimeline, useTimeline } from "../hooks/useTimelines";
import { useCalendar, useCalendarWords } from "../useCalendar";
import { AddCardsDialog } from "./AddCardsDialog";
import { CalendarView } from "./CalendarView";
import { DateField, type DateValue } from "./DateField";
import { ItemEditor } from "./ItemEditor";
import { Minimap, type Shown } from "./Minimap";
import { StoryPlayer } from "./StoryPlayer";
import { TimelineView, type TimelineViewHandle, ZOOM_STEP } from "./TimelineView";
import { TracksDialog } from "./TracksDialog";

function TitleField({ timeline }: { timeline: Timeline }) {
  const { t } = useTranslation();
  const rename = useRenameTimeline(timeline.id);
  return <DocumentTitleField title={timeline.title} label={t("timelines.title")} rename={rename} />;
}

type SearchPatch = { [K in keyof TimelineSearch]?: TimelineSearch[K] | undefined };

/** `patch` applied to `search`: a key set to `undefined` leaves it. */
function patched(search: TimelineSearch, patch: SearchPatch): TimelineSearch {
  const next: Record<string, unknown> = { ...search };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key];
    else next[key] = value;
  }
  return next as TimelineSearch;
}

/**
 * The timeline's view (frieze or calendar, scale, day, the card asked for):
 * in the address while the timeline is the route, as before; it is also
 * remembered for the session (ADR 0021, step 2), so that the timeline keeps
 * it in a pane that is not the route, and finds it again when it is.
 */
function useTimelineAddress(timelineId: string): [TimelineSearch, (patch: SearchPatch) => void] {
  const navigate = useNavigate();
  const match = useMatch({
    from: "/world/$worldId/world/timeline/$timelineId",
    shouldThrow: false,
  });
  const routed = match?.params.timelineId === timelineId;
  const remembered = useDocumentTabs((state) => state.views[timelineId]) as
    | TimelineSearch
    | undefined;
  const rememberView = useDocumentTabs((state) => state.rememberView);
  const routedSearch = routed ? match.search : undefined;
  useEffect(() => {
    if (routedSearch) rememberView(timelineId, routedSearch);
  }, [routedSearch, timelineId, rememberView]);
  if (routedSearch) {
    return [
      routedSearch,
      (patch) =>
        void navigate({
          from: "/world/$worldId/world/timeline/$timelineId",
          search: (previous) => patched(previous, patch),
          replace: true,
        }),
    ];
  }
  const own = remembered ?? {};
  return [own, (patch) => rememberView(timelineId, patched(own, patch))];
}

/** A timeline, opened in the World tab (M11). */
export function TimelinePage({ timelineId }: { timelineId: string }) {
  const timeline = useTimeline(timelineId);
  const cards = useCardList(false);
  useMarkOpened(timelineId);
  const error = timeline.error ?? cards.error;
  if (error) {
    return (
      <div className="p-6">
        <AppErrorMessage error={error} />
      </div>
    );
  }
  if (!timeline.data || !cards.data) return null;
  // Remounted for another timeline: the view frames that timeline.
  return <TimelineScreen key={timeline.data.id} timeline={timeline.data} cards={cards.data} />;
}

function TimelineScreen({ timeline, cards }: { timeline: Timeline; cards: Card[] }) {
  const { t } = useTranslation();
  const { calendar } = useCalendar();
  const words = useCalendarWords();
  const view = useRef<TimelineViewHandle>(null);
  const editor = useTimelineEditor(timeline.id);
  const cardsById = useMemo(() => new Map(cards.map((card) => [card.id, card])), [cards]);
  const navigate = useNavigate();
  const { worldId } = useParams({ from: "/world/$worldId" });
  // Frise or Calendrier (ADR 0022): the address keeps the view, the scale
  // and the day, so the calendar reopens where it was; in a pane beside
  // another document (ADR 0021), the timeline keeps them itself.
  const [search, setSearch] = useTimelineAddress(timeline.id);
  // « Cité dans » asks for a card: its first item is shown, centred and selected.
  const focusCard = search.card;
  const focusId = focusCard
    ? (timeline.items.find((item) => item.cardId === focusCard)?.id ?? null)
    : null;
  const [selectedId, setSelectedId] = useState<string | null>(focusId);
  // Items placed out of sight (« Ajouter des cartes ») are brought into view.
  const [revealId, setRevealId] = useState<string | null>(null);
  useEffect(() => {
    if (focusId) {
      setSelectedId(focusId);
      setRevealId(null);
    }
  }, [focusId]);
  const [tracksOpen, setTracksOpen] = useState(false);
  const [addingCards, setAddingCards] = useState<{ trackId: string; date: DateValue } | null>(null);
  const selected = timeline.items.find((item) => item.id === selectedId) ?? null;

  const display = search.view === "calendar" ? "calendar" : "timeline";
  const scale: CalendarScale = search.scale ?? "month";
  const [openDay] = useState(() =>
    openingDay(timeline.items, selected, timeline.bounds.from?.days ?? null),
  );
  const at = search.at ?? openDay;
  // Back from the calendar, the timeline opens centred on its day.
  const [backAt, setBackAt] = useState<number | null>(null);
  const showDisplay = (next: "timeline" | "calendar") => {
    if (next === display) return;
    if (next === "calendar") {
      const center = view.current?.center();
      setSearch({ view: "calendar", at: center === undefined ? at : Math.round(center) });
    } else {
      setBackAt(at);
      // « Cité dans » asked for a card's item: the day of the calendar wins now.
      setSearch({ view: undefined, card: undefined });
    }
  };

  // Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z) for the timeline; fields keep their own.
  const history = useRef(editor);
  const isActivePane = useIsActivePane();
  history.current = editor;
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      // Only the active pane's editor acts on the keys (ADR 0021).
      if (!isActivePane()) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        void history.current.undo();
      } else if (key === "y" || (key === "z" && event.shiftKey)) {
        event.preventDefault();
        void history.current.redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isActivePane]);

  /** A new item on `trackId` at `day`, selected to be named. */
  const create = (
    trackId: string,
    day: number,
    precision: DatePrecision,
    kind: "event" | "period",
  ) => {
    const track = timeline.tracks.find((each) => each.id === trackId);
    const item = {
      id: crypto.randomUUID(),
      trackId,
      cardId: null,
      title: t(kind === "event" ? "timelines.newEvent" : "timelines.newPeriod"),
      color: track?.color ?? "amber",
      description: "",
      start: day,
      end: kind === "event" ? null : shiftDay(calendar, day, precision, 2),
      precision,
    };
    void editor.apply({ kind: "save", item });
    setSelectedId(item.id);
  };
  // Where « Ajouter » puts things: the centre of the timeline at its unit,
  // or the calendar's day.
  const here = (): { day: number; unit: DatePrecision } | null => {
    if (display === "calendar") return { day: at, unit: "day" };
    const handle = view.current;
    if (!handle) return null;
    const unit = handle.unit();
    return { day: snapDay(calendar, handle.center(), unit), unit };
  };
  const createHere = (kind: "event" | "period") => {
    const place = here();
    const trackId = selected?.trackId ?? timeline.tracks[0]?.id;
    if (!place || !trackId) return;
    create(trackId, place.day, place.unit, kind);
  };
  const addCards = () => {
    const place = here();
    const trackId = selected?.trackId ?? timeline.tracks[0]?.id;
    if (!place || !trackId) return;
    setAddingCards({ trackId, date: { days: place.day, precision: place.unit } });
  };
  // « Dates des fiches » (ADR 0022): off at first, asked for the period shown.
  const [cardDatesOn, setCardDatesOn] = useState(false);
  const cardDates = useCardDates(
    display === "calendar" && cardDatesOn ? shownSpan(calendar, scale, at) : null,
  );
  // The track a calendar's new item goes to at first: the last one used.
  const [lastTrackId, setLastTrackId] = useState<string | undefined>(undefined);
  const remove = (id: string) => {
    void editor.apply({ kind: "delete", id });
    if (id === selectedId) setSelectedId(null);
  };

  // The tag filter: items without any chosen tag are faded.
  const [tags, setTags] = useState<ReadonlySet<string>>(new Set());
  const allTags = useMemo(
    () =>
      [...new Set(timeline.items.flatMap((item) => item.tags ?? []))].sort((a, b) =>
        a.localeCompare(b),
      ),
    [timeline.items],
  );
  const dimmedIds = useMemo(
    () =>
      tags.size === 0
        ? undefined
        : new Set(
            timeline.items
              .filter((item) => !(item.tags ?? []).some((tag) => tags.has(tag)))
              .map((item) => item.id),
          ),
    [timeline.items, tags],
  );
  const [mode, setMode] = useState<"axis" | "tracks">("axis");
  // The item card floats on the side away from the selected item.
  const [itemSide, setItemSide] = useState<"left" | "right">("right");
  // « Lecture »: the items told in time order (those the tag filter keeps), and where it is.
  const told = useMemo(
    () =>
      [...timeline.items]
        .filter((item) => !dimmedIds?.has(item.id))
        .sort((a, b) => a.start - b.start),
    [timeline.items, dimmedIds],
  );
  const [story, setStory] = useState<number | null>(null);
  const tell = (index: number) => {
    const item = told[index];
    if (!item) return;
    setStory(index);
    setSelectedId(item.id);
    view.current?.centerAt((item.start + (item.end ?? item.start)) / 2);
  };
  // Cause and effect of an item: its arrows, and the items it could lead to.
  const nameOf = (item: TimelineItem) =>
    item.title.trim() || (item.cardId ? cardsById.get(item.cardId)?.title : "") || "";
  const datesOf = (item: TimelineItem) => {
    const start = formatDate(calendar, item.start, item.precision, words);
    return item.end === null
      ? start
      : `${start} – ${formatDate(calendar, item.end, item.precision, words)}`;
  };
  const causes = (item: TimelineItem) => {
    const links = timeline.links ?? [];
    const byId = new Map(timeline.items.map((each) => [each.id, each]));
    const side = (pick: "from" | "to", other: "from" | "to") =>
      links
        .filter((link) => link[pick] === item.id)
        .flatMap((link) => {
          const target = byId.get(link[other]);
          return target ? [{ linkId: link.id, id: target.id, name: nameOf(target) }] : [];
        });
    const leadsTo = side("from", "to");
    const taken = new Set(leadsTo.map((link) => link.id));
    return {
      leadsTo,
      comesFrom: side("to", "from"),
      candidates: [...timeline.items]
        .filter((each) => each.id !== item.id && !taken.has(each.id))
        .sort((a, b) => a.start - b.start)
        // With its dates: two items may share a name (a reign and a life).
        .map((each) => ({
          id: each.id,
          name: `${nameOf(each)} (${datesOf(each)})`,
        })),
    };
  };
  // What the view shows, for the minimap.
  const [shown, setShown] = useState<Shown | null>(null);
  const wikiPages = useWikiPages();
  const setWikiVisible = useSetWikiVisible();
  const inWiki = wikiPages.data?.some((page) => page.id === timeline.id) ?? false;

  return (
    <article
      aria-label={timeline.title}
      className="glass relative flex h-full min-w-0 flex-col gap-2 overflow-hidden rounded-lg p-2"
    >
      <header className="flex flex-wrap items-center gap-2 px-1">
        <TitleField timeline={timeline} />
        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={inWiki}
            className="aria-pressed:bg-secondary"
            onClick={() => setWikiVisible.mutate({ id: timeline.id, visible: !inWiki })}
          >
            <Globe />
            {t("sidebar.document.wiki")}
          </Button>
          {inWiki && (
            <Button asChild variant="ghost" size="sm">
              <Link {...wikiTimelineRoute(worldId, timeline.id)}>
                <BookOpen />
                {t("wiki.openInWiki")}
              </Link>
            </Button>
          )}
          <ToggleGroup
            type="single"
            value={display}
            onValueChange={(next) => {
              if (next === "timeline" || next === "calendar") showDisplay(next);
            }}
            aria-label={t("timelines.display.label")}
            className="rounded-full border border-border p-0.5"
          >
            <ToggleGroupItem value="timeline" className="rounded-full px-3">
              <GitCommitHorizontal />
              {t("timelines.display.timeline")}
            </ToggleGroupItem>
            <ToggleGroupItem value="calendar" className="rounded-full px-3">
              <CalendarDays />
              {t("timelines.display.calendar")}
            </ToggleGroupItem>
          </ToggleGroup>
          <GoToDate
            calendar={calendar}
            view={view}
            calendarAt={display === "calendar" ? at : null}
            onCalendarGo={(day) => setSearch({ at: day })}
          />
        </div>
      </header>
      {editor.error ? <AppErrorMessage error={editor.error} /> : null}
      <div className="relative flex min-h-0 flex-1">
        {display === "calendar" ? (
          <CalendarView
            timeline={timeline}
            calendar={calendar}
            cardsById={cardsById}
            scale={scale}
            at={at}
            onAtChange={(day) => setSearch({ at: day })}
            onScaleChange={(next) => setSearch({ scale: next })}
            selectedId={selectedId}
            onSelect={(id) => {
              setSelectedId(id);
              // The item's card floats on the side away from its weekday.
              const item = timeline.items.find((each) => each.id === id);
              if (item) {
                const column = weekday(calendar, item.start);
                setItemSide(column < weekLength(calendar) / 2 ? "left" : "right");
              }
            }}
            dimmedIds={dimmedIds}
            trackId={lastTrackId}
            onCreate={(draft) => {
              const track = timeline.tracks.find((each) => each.id === draft.trackId);
              if (!track) return;
              setLastTrackId(track.id);
              void editor.apply({
                kind: "save",
                item: {
                  id: crypto.randomUUID(),
                  trackId: track.id,
                  cardId: null,
                  title: draft.title,
                  color: track.color,
                  description: "",
                  start: draft.start,
                  end: draft.end,
                  precision: "day",
                },
              });
            }}
            onChange={(item) => void editor.apply({ kind: "save", item })}
            cardDates={cardDatesOn ? cardDates.data : undefined}
            onOpenCard={(cardId) => void navigate(documentRoute(worldId, "card", cardId))}
          />
        ) : (
          <TimelineView
            ref={view}
            timeline={timeline}
            calendar={calendar}
            cardsById={cardsById}
            label={t("timelines.viewLabel", { name: timeline.title })}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onChange={(item) => void editor.apply({ kind: "save", item })}
            onCreate={(trackId, day, precision) => create(trackId, day, precision, "event")}
            onDelete={remove}
            onOpen={(item) => {
              if (item.cardId) void navigate(documentRoute(worldId, "card", item.cardId));
            }}
            focusId={revealId ?? focusId}
            mode={mode}
            dimmedIds={dimmedIds}
            onSelectedSide={setItemSide}
            onShownChange={setShown}
            onCardDrop={(cardId, day, precision, trackId, itemId) => {
              // Dropped on an item: the item now stands for the card.
              const target = itemId ? timeline.items.find((each) => each.id === itemId) : undefined;
              if (target) {
                void editor.apply({ kind: "save", item: { ...target, cardId } });
                setSelectedId(target.id);
                return;
              }
              // Without a track under it (axis view): the selected item's, or the first.
              const track =
                timeline.tracks.find((each) => each.id === trackId) ??
                timeline.tracks.find((each) => each.id === selected?.trackId) ??
                timeline.tracks[0];
              if (!track) return;
              const item = {
                id: crypto.randomUUID(),
                trackId: track.id,
                cardId,
                title: "",
                color: track.color,
                description: "",
                start: day,
                end: null,
                precision,
              };
              void editor.apply({ kind: "save", item });
              setSelectedId(item.id);
            }}
            openAt={backAt}
          />
        )}

        {selected ? (
          <ItemEditor
            key={selected.id}
            item={selected}
            timeline={timeline}
            calendar={calendar}
            card={selected.cardId ? cardsById.get(selected.cardId) : undefined}
            onSave={(item) => void editor.apply({ kind: "save", item })}
            onSaveText={(patch) => editor.update(selected.id, patch)}
            onDelete={remove}
            onClose={() => setSelectedId(null)}
            side={itemSide === "right" ? "left" : "right"}
            low={display === "calendar"}
            lives={livesAt(calendar, timeline.items, selected.start, selected.id).map((life) => {
              const lived = life.item.cardId ? cardsById.get(life.item.cardId) : undefined;
              return {
                id: life.item.id,
                name: life.item.title.trim() || lived?.title || "",
                imageAssetId: life.item.imageAssetId ?? lived?.imageAssetId ?? null,
                age: life.age,
              };
            })}
            onSelectItem={setSelectedId}
            {...causes(selected)}
            onLink={(to) =>
              void editor.apply({
                kind: "link",
                link: { id: crypto.randomUUID(), from: selected.id, to },
              })
            }
            onUnlink={(linkId) => void editor.apply({ kind: "unlink", id: linkId })}
          />
        ) : null}

        {/* The whole timeline, above the tools. */}
        {shown && display === "timeline" ? (
          <div className="absolute right-16 bottom-16 left-14 z-20">
            <Minimap
              timeline={timeline}
              calendar={calendar}
              shown={shown}
              onCenter={(day) => view.current?.centerAt(day)}
            />
          </div>
        ) : null}

        {/* The tools, floating at the bottom; the player while a story plays. */}
        {story !== null && told[story] ? (
          <StoryPlayer
            count={told.length}
            index={story}
            onIndex={tell}
            onExit={() => setStory(null)}
          />
        ) : (
          <div
            role="toolbar"
            aria-label={t("timelines.toolbar")}
            className="glass-float float-in absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full p-1 shadow-lg"
          >
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" className="rounded-full">
                  <Plus />
                  {t("timelines.add")}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start">
                <DropdownMenuItem onSelect={() => createHere("event")}>
                  <Diamond />
                  {t("timelines.addEvent")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => createHere("period")}>
                  <RectangleHorizontal />
                  {t("timelines.addPeriod")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={addCards}>
                  <IdCard />
                  {t("timelines.addCards.open")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <TagFilter all={allTags} chosen={tags} onChange={setTags} />
            {display === "calendar" ? (
              <Button
                variant={cardDatesOn ? "secondary" : "ghost"}
                size="icon-sm"
                className="rounded-full"
                aria-pressed={cardDatesOn}
                aria-label={t("timelines.calendar.cardDates")}
                title={t("timelines.calendar.cardDates")}
                onClick={() => setCardDatesOn((on) => !on)}
              >
                <IdCard />
              </Button>
            ) : null}
            {display === "timeline" ? (
              <Button
                variant="ghost"
                size="icon-sm"
                className="rounded-full"
                aria-label={t("timelines.story.start")}
                title={t("timelines.story.start")}
                disabled={told.length === 0}
                onClick={() =>
                  tell(
                    Math.max(
                      0,
                      told.findIndex((item) => item.id === selectedId),
                    ),
                  )
                }
              >
                <Play />
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              aria-label={t("timelines.settings.open")}
              title={t("timelines.settings.open")}
              onClick={() => setTracksOpen(true)}
            >
              <Settings2 />
            </Button>
            <span aria-hidden className="mx-0.5 h-5 w-px bg-border" />
            <Button
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              aria-label={t("timelines.undo")}
              title={t("timelines.undo")}
              disabled={!editor.canUndo}
              onClick={() => void editor.undo()}
            >
              <Undo2 />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              aria-label={t("timelines.redo")}
              title={t("timelines.redo")}
              disabled={!editor.canRedo}
              onClick={() => void editor.redo()}
            >
              <Redo2 />
            </Button>
            {display === "timeline" ? (
              <>
                <span aria-hidden className="mx-0.5 h-5 w-px bg-border" />
                <ToggleGroup
                  type="single"
                  value={mode}
                  onValueChange={(next) => {
                    if (next === "axis" || next === "tracks") setMode(next);
                  }}
                  aria-label={t("timelines.mode.label")}
                  className="gap-0.5"
                >
                  <ToggleGroupItem
                    value="axis"
                    aria-label={t("timelines.mode.axis")}
                    title={t("timelines.mode.axis")}
                    className="rounded-full"
                  >
                    <GitCommitHorizontal />
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="tracks"
                    aria-label={t("timelines.mode.tracks")}
                    title={t("timelines.mode.tracks")}
                    className="rounded-full"
                  >
                    <Rows3 />
                  </ToggleGroupItem>
                </ToggleGroup>
              </>
            ) : null}
          </div>
        )}

        {/* Zoom, at the bottom right. */}
        {display === "timeline" ? (
          <div className="glass-float absolute right-3 bottom-3 z-20 flex flex-col gap-0.5 rounded-xl p-1 shadow-lg">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("timelines.zoomIn")}
              title={t("timelines.zoomIn")}
              onClick={() => view.current?.zoom(ZOOM_STEP)}
            >
              <ZoomIn />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("timelines.zoomOut")}
              title={t("timelines.zoomOut")}
              onClick={() => view.current?.zoom(1 / ZOOM_STEP)}
            >
              <ZoomOut />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("timelines.fitAll")}
              title={t("timelines.fitAll")}
              onClick={() => view.current?.fitAll()}
            >
              <Maximize />
            </Button>
          </div>
        ) : null}

        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="glass-float absolute bottom-3 left-3 z-20 rounded-full shadow-lg"
              aria-label={t("timelines.help")}
              title={t("timelines.help")}
            >
              <CircleHelp />
            </Button>
          </PopoverTrigger>
          <PopoverContent side="top" align="start" className="w-80 text-sm">
            {t(display === "calendar" ? "timelines.calendar.hint" : "timelines.navigationHint")}
          </PopoverContent>
        </Popover>
      </div>
      {addingCards ? (
        <AddCardsDialog
          onClose={() => setAddingCards(null)}
          timeline={timeline}
          calendar={calendar}
          cards={cards}
          trackId={addingCards.trackId}
          date={addingCards.date}
          onPlace={(items) => {
            void editor.apply({
              kind: "batch",
              ops: items.map((item) => ({ kind: "save", item })),
            });
            if (items[0]) {
              setSelectedId(items[0].id);
              setRevealId(items[0].id);
            }
          }}
        />
      ) : null}
      <TracksDialog
        open={tracksOpen}
        onOpenChange={setTracksOpen}
        timeline={timeline}
        calendar={calendar}
        editor={editor}
      />
    </article>
  );
}

/** The tag filter: the timeline's tags; with some chosen, the other items fade. */
function TagFilter({
  all,
  chosen,
  onChange,
}: {
  all: string[];
  chosen: ReadonlySet<string>;
  onChange: (tags: ReadonlySet<string>) => void;
}) {
  const { t } = useTranslation();
  const toggle = (tag: string) => {
    const next = new Set(chosen);
    if (next.has(tag)) next.delete(tag);
    else next.add(tag);
    onChange(next);
  };
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant={chosen.size > 0 ? "secondary" : "ghost"}
          size="icon-sm"
          className="relative rounded-full"
          aria-label={
            chosen.size > 0
              ? t("timelines.filter.active", { count: chosen.size })
              : t("timelines.filter.label")
          }
          title={t("timelines.filter.label")}
        >
          <ListFilter />
          {chosen.size > 0 ? (
            <span
              aria-hidden
              className="absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground"
            >
              {chosen.size}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent side="top" className="w-64">
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">{t("timelines.filter.title")}</legend>
          {all.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("timelines.filter.none")}</p>
          ) : (
            all.map((tag) => (
              <label
                key={tag}
                className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-accent"
              >
                <input
                  type="checkbox"
                  checked={chosen.has(tag)}
                  onChange={() => toggle(tag)}
                  className="accent-primary"
                />
                {tag}
              </label>
            ))
          )}
          {chosen.size > 0 ? (
            <Button
              variant="ghost"
              size="xs"
              className="mt-1 self-start"
              onClick={() => onChange(new Set())}
            >
              {t("timelines.filter.clear")}
            </Button>
          ) : null}
        </fieldset>
      </PopoverContent>
    </Popover>
  );
}

/** « Aller à une date »: a date of the world's calendar, then the view centres on it. */
function GoToDate({
  calendar,
  view,
  calendarAt,
  onCalendarGo,
}: {
  calendar: WorldCalendar;
  view: React.RefObject<TimelineViewHandle | null>;
  /** In the calendar: its day (the timeline's centre otherwise). */
  calendarAt: number | null;
  onCalendarGo: (day: number) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState<DateValue>({ days: 0, precision: "year" });
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        // Opens on the year in the middle of the view.
        if (next) {
          const day = calendarAt ?? Math.round(view.current?.center() ?? 0);
          setDate({ days: day, precision: "year" });
        }
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="secondary" size="sm">
          <CalendarSearch />
          {t("timelines.goTo")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto">
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (calendarAt !== null) onCalendarGo(date.days);
            else view.current?.goTo(date.days, date.precision);
            setOpen(false);
          }}
        >
          <DateField
            legend={t("timelines.goToDate")}
            calendar={calendar}
            value={date}
            onChange={setDate}
          />
          <Button type="submit" size="sm" className="self-end">
            {t("timelines.goToAction")}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
