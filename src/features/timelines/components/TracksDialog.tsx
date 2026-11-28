import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppErrorMessage } from "@/components/AppErrorMessage";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ChoiceTiles, colorLabel, TYPE_COLORS, typeColor } from "@/features/card-types";
import type { Timeline, TimelineBounds, TimelineTrack, WorldCalendar } from "@/lib/bindings";
import type { TimelineEditor } from "../hooks/useTimelineEditor";
import { useSetTimelineBounds } from "../hooks/useTimelines";
import { MAX_NAME, MAX_TRACKS } from "../limits";
import { boundDays, itemEnd } from "../scale";
import { BoundsFields, boundsBackwards, suggestedBounds } from "./BoundsFields";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  timeline: Timeline;
  calendar: WorldCalendar;
  editor: TimelineEditor;
};

/**
 * The settings of a timeline: its first and last dates (#623), then its
 * tracks (11.4), renamed, coloured, moved up or down, added and deleted (a
 * track holding items asks first; a timeline keeps one track).
 */
export function TracksDialog({ open, onOpenChange, timeline, calendar, editor }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const [name, setName] = useState("");
  const add = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    // A new track takes the next colour of the palette.
    const color = TYPE_COLORS[timeline.tracks.length % TYPE_COLORS.length] ?? "slate";
    void editor.addTrack(trimmed, color);
    setName("");
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("timelines.settings.title")}</DialogTitle>
          <DialogDescription>{t("timelines.settings.description")}</DialogDescription>
        </DialogHeader>
        <div className="flex max-h-[65vh] flex-col gap-5 overflow-y-auto pr-1">
          {open ? <BoundsSection timeline={timeline} calendar={calendar} /> : null}
          <section aria-labelledby={`${id}-tracks`} className="flex flex-col gap-2">
            <h3 id={`${id}-tracks`} className="text-sm font-medium">
              {t("timelines.tracks.title")}
            </h3>
            <p className="text-xs text-muted-foreground">{t("timelines.tracks.description")}</p>
            {editor.error ? <AppErrorMessage error={editor.error} /> : null}
            <ol className="flex flex-col gap-2">
              {timeline.tracks.map((track, index) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  index={index}
                  count={timeline.tracks.length}
                  items={timeline.items.filter((item) => item.trackId === track.id).length}
                  editor={editor}
                />
              ))}
            </ol>
            <form
              className="flex items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                add();
              }}
            >
              <div className="flex flex-1 flex-col gap-1">
                <label htmlFor={`${id}-new`} className="text-xs text-muted-foreground">
                  {t("timelines.tracks.newName")}
                </label>
                <Input
                  id={`${id}-new`}
                  value={name}
                  maxLength={MAX_NAME}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
              <Button
                type="submit"
                variant="secondary"
                disabled={!name.trim() || timeline.tracks.length >= MAX_TRACKS}
              >
                <Plus />
                {t("timelines.tracks.add")}
              </Button>
            </form>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const sameBounds = (a: TimelineBounds, b: TimelineBounds) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * « Dates de la frise »: its first and last dates, saved by their button
 * (a date being typed passes through values it does not mean). Items
 * outside them are counted: they stay, and the view still reaches them.
 */
function BoundsSection({ timeline, calendar }: { timeline: Timeline; calendar: WorldCalendar }) {
  const { t } = useTranslation();
  const id = useId();
  const save = useSetTimelineBounds(timeline.id);
  const saved = timeline.bounds ?? { from: null, to: null };
  const [draft, setDraft] = useState<TimelineBounds>(saved);
  const days = boundDays(calendar, draft);
  const outside = timeline.items.filter(
    (item) =>
      (days.from !== null && item.start < days.from) ||
      (days.to !== null && itemEnd(calendar, item) > days.to),
  ).length;
  const backwards = boundsBackwards(draft);
  return (
    <section aria-labelledby={`${id}-bounds`} className="flex flex-col gap-2">
      <h3 id={`${id}-bounds`} className="text-sm font-medium">
        {t("timelines.bounds.title")}
      </h3>
      <p className="text-xs text-muted-foreground">{t("timelines.bounds.hint")}</p>
      <BoundsFields
        calendar={calendar}
        value={draft}
        onChange={setDraft}
        suggested={suggestedBounds(calendar, timeline.items)}
      />
      {outside > 0 && !backwards ? (
        <p className="text-xs text-muted-foreground">
          {t("timelines.bounds.outside", { count: outside })}
        </p>
      ) : null}
      {save.error ? <AppErrorMessage error={save.error} /> : null}
      <Button
        type="button"
        size="sm"
        className="self-end"
        disabled={backwards || save.isPending || sameBounds(draft, saved)}
        onClick={() => save.mutate(draft)}
      >
        {t("timelines.bounds.save")}
      </Button>
    </section>
  );
}

function TrackRow({
  track,
  index,
  count,
  items,
  editor,
}: {
  track: TimelineTrack;
  index: number;
  count: number;
  items: number;
  editor: TimelineEditor;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [name, setName] = useState(track.name);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => setName(track.name), [track.name]);
  const rename = () => {
    const trimmed = name.trim();
    if (trimmed && trimmed !== track.name) {
      void editor.apply({ kind: "track", id: track.id, name: trimmed, color: track.color });
    } else {
      setName(track.name);
    }
  };
  // Closing the dialog (Escape, a click outside) takes the field away
  // without a blur: the name typed is saved then (#609).
  const latest = useRef({ name, track, apply: editor.apply });
  latest.current = { name, track, apply: editor.apply };
  useLayoutEffect(
    () => () => {
      const { name: typed, track: current, apply } = latest.current;
      const trimmed = typed.trim();
      if (trimmed && trimmed !== current.name) {
        void apply({ kind: "track", id: current.id, name: trimmed, color: current.color });
      }
    },
    [],
  );
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border p-2">
      <div className="flex items-center gap-1">
        <span
          aria-hidden
          className="size-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: typeColor(track.color) }}
        />
        <label htmlFor={`${id}-name`} className="sr-only">
          {t("timelines.tracks.name", { number: index + 1 })}
        </label>
        <Input
          id={`${id}-name`}
          value={name}
          maxLength={MAX_NAME}
          onChange={(event) => setName(event.target.value)}
          onBlur={rename}
          onKeyDown={(event) => {
            if (event.key === "Enter") rename();
          }}
          className="h-8 flex-1"
        />
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={index === 0}
          aria-label={t("timelines.tracks.up", { name: track.name })}
          onClick={() => editor.apply({ kind: "moveTrack", id: track.id, index: index - 1 })}
        >
          <ArrowUp />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={index === count - 1}
          aria-label={t("timelines.tracks.down", { name: track.name })}
          onClick={() => editor.apply({ kind: "moveTrack", id: track.id, index: index + 1 })}
        >
          <ArrowDown />
        </Button>
        {confirming ? (
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              setConfirming(false);
              void editor.deleteTrack(track.id);
            }}
          >
            {t("timelines.tracks.confirmDelete", { count: items })}
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={count <= 1}
            aria-label={t("timelines.tracks.delete", { name: track.name })}
            onClick={() => (items > 0 ? setConfirming(true) : void editor.deleteTrack(track.id))}
          >
            <Trash2 />
          </Button>
        )}
      </div>
      <ChoiceTiles
        label={t("timelines.tracks.color", { name: track.name })}
        value={track.color}
        onChange={(color) => editor.apply({ kind: "track", id: track.id, name: track.name, color })}
        className="grid grid-cols-9 gap-1"
        tileClassName="size-5 rounded-full"
        choices={TYPE_COLORS.map((color) => ({
          value: color,
          label: t(colorLabel(color)),
          content: (
            <span
              aria-hidden
              className="size-full rounded-full"
              style={{ backgroundColor: typeColor(color) }}
            />
          ),
        }))}
      />
    </li>
  );
}
