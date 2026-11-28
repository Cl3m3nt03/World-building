import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { TimelineBounds, TimelineItem, WorldCalendar } from "@/lib/bindings";
import { toDays, yearLength } from "../calendar";
import { extent } from "../scale";
import { DateField, type DateValue } from "./DateField";

/** A first and a last date where none is set yet: the items' years, else a century from 0. */
export function suggestedBounds(
  calendar: WorldCalendar,
  items: readonly TimelineItem[],
): { from: DateValue; to: DateValue } {
  const span = extent(calendar, items);
  const year = (day: number) => Math.floor(day / yearLength(calendar));
  const from = span ? year(span.from) : 0;
  const to = span ? year(span.to) : 100;
  return {
    from: { days: toDays(calendar, { year: from }), precision: "year" },
    to: { days: toDays(calendar, { year: Math.max(from, to) }), precision: "year" },
  };
}

/** Whether the last date comes before the first (the Rust refuses it too). */
export function boundsBackwards(bounds: TimelineBounds): boolean {
  return bounds.from !== null && bounds.to !== null && bounds.to.days < bounds.from.days;
}

type Props = {
  calendar: WorldCalendar;
  value: TimelineBounds;
  onChange: (bounds: TimelineBounds) => void;
  /** What a date switched on starts at. */
  suggested: { from: DateValue; to: DateValue };
};

/**
 * A timeline's first and last dates (#623), each optional: a switch, then
 * the date field of the world's calendar (that of the « Date » property).
 */
export function BoundsFields({ calendar, value, onChange, suggested }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const backwards = boundsBackwards(value);
  const side = (edge: "from" | "to") => {
    const date = value[edge];
    const label = t(edge === "from" ? "timelines.bounds.from" : "timelines.bounds.to");
    return (
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <Switch
            id={`${id}-${edge}`}
            checked={date !== null}
            onCheckedChange={(on) => onChange({ ...value, [edge]: on ? suggested[edge] : null })}
          />
          <Label htmlFor={`${id}-${edge}`}>{label}</Label>
        </div>
        {date !== null && (
          <DateField
            legend={label}
            calendar={calendar}
            value={date}
            onChange={(next) => onChange({ ...value, [edge]: next })}
          />
        )}
      </div>
    );
  };
  return (
    <div className="flex flex-col gap-3">
      {side("from")}
      {side("to")}
      {backwards && (
        <p role="alert" className="text-sm text-destructive">
          {t("timelines.bounds.backwards")}
        </p>
      )}
    </div>
  );
}
