import { useParams } from "@tanstack/react-router";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppErrorMessage } from "@/components/AppErrorMessage";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { TimelineBounds } from "@/lib/bindings";
import { NO_BOUNDS, useCreateTimeline } from "../hooks/useTimelines";
import { useCalendar } from "../useCalendar";
import { BoundsFields, boundsBackwards, suggestedBounds } from "./BoundsFields";

/**
 * « Nouvelle frise » (#623): its name, then a first and a last date if
 * wanted (in the world's calendar); « Créer la frise » makes it and opens it.
 */
export function CreateTimelineDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const { worldId } = useParams({ strict: false });
  const { calendar } = useCalendar();
  const create = useCreateTimeline();
  const [title, setTitle] = useState("");
  const [bounds, setBounds] = useState<TimelineBounds>(NO_BOUNDS);
  // Each opening starts afresh.
  useEffect(() => {
    if (open) {
      setTitle("");
      setBounds(NO_BOUNDS);
    }
  }, [open]);
  const backwards = boundsBackwards(bounds);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) create.reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("timelines.create.title")}</DialogTitle>
          <DialogDescription>{t("timelines.create.description")}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!worldId || backwards) return;
            create.mutate({ worldId, title, bounds }, { onSuccess: () => onOpenChange(false) });
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-title`}>{t("timelines.title")}</Label>
            <Input
              id={`${id}-title`}
              value={title}
              placeholder={t("timelines.untitled")}
              maxLength={120}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">{t("timelines.bounds.title")}</legend>
            <p className="text-xs text-muted-foreground">{t("timelines.bounds.hint")}</p>
            <BoundsFields
              calendar={calendar}
              value={bounds}
              onChange={setBounds}
              suggested={suggestedBounds(calendar, [])}
            />
          </fieldset>
          {create.error ? <AppErrorMessage error={create.error} /> : null}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                {t("timelines.create.cancel")}
              </Button>
            </DialogClose>
            <Button type="submit" disabled={backwards || create.isPending || !worldId}>
              {t("timelines.create.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
