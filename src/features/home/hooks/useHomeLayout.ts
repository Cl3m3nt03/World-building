import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useRef } from "react";
import { commands, type HomeLayout } from "@/lib/bindings";
import { unwrap } from "@/lib/ipc";
import { usePendingSave } from "@/lib/pendingSaves";
import { DEFAULT_LAYOUT, normalize } from "../layout/model";

/**
 * Query key of the open world's Home layout (ADR 0023). `null` in the cache:
 * never changed, the default layout. Dropped with the rest when the world
 * changes.
 */
export const homeLayoutKey = () => ["homeLayout"] as const;

/** The saved layout, loaded before the Home shows (its route's loader). */
export const homeLayoutQuery = {
  queryKey: homeLayoutKey(),
  queryFn: () => unwrap(commands.getHomeLayout()),
};

/** Pause after the last change before saving, in milliseconds. */
const SAVE_DELAY_MS = 400;

/**
 * The Home's layout, saved per world. `update` changes it at once and saves
 * it a moment later (a dragged border makes one save); `reset` goes back to
 * the default layout. A pending save is sent before the world or the window
 * closes.
 */
export function useHomeLayout() {
  const queryClient = useQueryClient();
  const query = useQuery(homeLayoutQuery);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef(false);

  const save = useCallback(() => {
    clearTimeout(timer.current);
    if (!pending.current) return undefined;
    pending.current = false;
    const current = queryClient.getQueryData<HomeLayout | null>(homeLayoutKey()) ?? null;
    // A failure only loses the layout; nothing to show for it.
    return commands.setHomeLayout(current);
  }, [queryClient]);
  usePendingSave(save);

  const schedule = useCallback(() => {
    pending.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(save, SAVE_DELAY_MS);
  }, [save]);

  /** The layout as shown: the saved one, tidied, or the default one. */
  const current = useCallback(
    () => normalize(queryClient.getQueryData<HomeLayout | null>(homeLayoutKey()) ?? DEFAULT_LAYOUT),
    [queryClient],
  );

  const update = useCallback(
    (change: (layout: HomeLayout) => HomeLayout) => {
      // A function of the latest layout, even before a re-render.
      queryClient.setQueryData<HomeLayout | null>(homeLayoutKey(), normalize(change(current())));
      schedule();
    },
    [queryClient, current, schedule],
  );

  /** Back to the default layout, or to `layout` (undoing a reset). */
  const replace = useCallback(
    (layout: HomeLayout | null) => {
      queryClient.setQueryData<HomeLayout | null>(
        homeLayoutKey(),
        layout === null ? null : normalize(layout),
      );
      schedule();
    },
    [queryClient, schedule],
  );

  const layout = useMemo(() => normalize(query.data ?? DEFAULT_LAYOUT), [query.data]);
  return {
    layout,
    /** The layout was changed from the default one (and saved so). */
    customized: query.data !== null && query.data !== undefined,
    /** The saved layout, `null` for the default one (to undo a reset). */
    saved: () => queryClient.getQueryData<HomeLayout | null>(homeLayoutKey()) ?? null,
    update,
    replace,
  };
}
