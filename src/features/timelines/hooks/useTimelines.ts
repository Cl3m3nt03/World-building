import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { documentKeys } from "@/features/cards/hooks/keys";
import { openInNewTab } from "@/features/document-tabs";
import { propertyKeys } from "@/features/properties/hooks/useProperties";
import { commands, type TimelineBounds } from "@/lib/bindings";
import { unwrap } from "@/lib/ipc";

/** Query keys of the timelines (see the conventions in src/lib/query.ts). */
export const timelineKeys = {
  all: () => ["timelines"] as const,
  detail: (id: string) => [...timelineKeys.all(), "detail", id] as const,
};

/** A timeline, by id (shared with the route's loader). */
export const timelineQuery = (id: string) => ({
  queryKey: timelineKeys.detail(id),
  queryFn: () => unwrap(commands.getTimeline(id)),
});

export function useTimeline(id: string) {
  return useQuery(timelineQuery(id));
}

/**
 * The cards' « Date » properties covering a day of a period (ADR 0022):
 * the calendar's « Dates des fiches » layer, asked for only while it is on.
 */
export function useCardDates(span: { from: number; to: number } | null) {
  return useQuery({
    queryKey: propertyKeys.cardDates(span?.from ?? 0, span?.to ?? 0),
    queryFn: () => unwrap(commands.cardDatesBetween(span?.from ?? 0, span?.to ?? 0)),
    enabled: span !== null,
  });
}

/** No first nor last date: the view frames the items. */
export const NO_BOUNDS: TimelineBounds = { from: null, to: null };

/** Creates a timeline (one track, its bounds if any) and opens it. */
export function useCreateTimeline() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: ({
      title,
      bounds = NO_BOUNDS,
    }: {
      /** The world the timeline opens in, once created. */
      worldId: string;
      /** Empty: « Nouvelle frise ». */
      title?: string;
      bounds?: TimelineBounds;
    }) =>
      unwrap(
        commands.createTimeline(
          title?.trim() || t("timelines.untitled"),
          t("timelines.firstTrack"),
          bounds,
        ),
      ),
    onSuccess: async (timeline, { worldId }) => {
      queryClient.setQueryData(timelineKeys.detail(timeline.id), timeline);
      await queryClient.invalidateQueries({ queryKey: documentKeys.all() });
      // A new document opens in a new tab (ADR 0021).
      openInNewTab(timeline.id);
      await navigate({
        to: "/world/$worldId/world/timeline/$timelineId",
        params: { worldId, timelineId: timeline.id },
      });
    },
  });
}

export function useRenameTimeline(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (title: string) => unwrap(commands.renameDocument(id, title)),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: timelineKeys.detail(id) }),
        queryClient.invalidateQueries({ queryKey: documentKeys.all() }),
      ]),
  });
}

/** Sets or clears the first and last dates of a timeline (#623). */
export function useSetTimelineBounds(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (bounds: TimelineBounds) => unwrap(commands.setTimelineBounds(id, bounds)),
    onSuccess: (timeline) => queryClient.setQueryData(timelineKeys.detail(id), timeline),
  });
}
