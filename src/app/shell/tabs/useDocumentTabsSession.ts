import { useQuery } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useToasts } from "@/app/stores/toasts";
import {
  documentTabsQuery,
  openDocument,
  readTabs,
  showHome,
  useDocumentTabs,
} from "@/features/document-tabs";
import { useCurrentWorld } from "@/features/world";
import { commands, type DocumentKind } from "@/lib/bindings";
import { usePendingSave } from "@/lib/pendingSaves";

/** Pause after the last change before saving, in milliseconds (as the sidebar). */
const SAVE_DELAY_MS = 400;

const DOCUMENT_KINDS: readonly string[] = [
  "card",
  "map",
  "graph",
  "tree",
  "canvas",
  "timeline",
] satisfies DocumentKind[];

/** What a route is for the tabs: a document of World, World's home, or neither. */
export type TabRoute = { document: string } | "home" | null;

/** "/world/<id>/world/<kind>/<document>" → the document; "/world/<id>/world" → home. */
export function tabRouteOf(pathname: string): TabRoute {
  const [, root, , space, kind, document] = pathname.split("/");
  if (root !== "world" || space !== "world") return null;
  if (!kind) return "home";
  return DOCUMENT_KINDS.includes(kind) && document ? { document } : null;
}

/**
 * The open world's document tabs, kept in step with the URL (ADR 0021): read
 * from the world when it opens, then every document the route shows takes
 * its tab, and World's home leaves no document tab active. A deep link opens
 * its document in a tab of its own rather than in the restored active one.
 * Every change is saved in the world 400 ms later, and before the world or
 * the window closes. Mounted once, by the world's layout.
 */
export function useDocumentTabsSession(worldId: string) {
  const { t } = useTranslation();
  const saved = useQuery(documentTabsQuery).data;
  const { data: world } = useCurrentWorld();
  const pathname = useLocation({ select: (location) => location.pathname });
  /** The saved tabs read, and for which world. */
  const read = useRef<{ saved: unknown; worldId: string } | null>(null);
  /** The first route after reading the tabs: a deep link, in a tab of its own. */
  const first = useRef(false);
  const synced = useRef<string | null>(null);
  const hydrating = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef(false);

  const sync = useCallback(
    (path: string) => {
      const store = useDocumentTabs.getState();
      if (store.worldId !== worldId || synced.current === path) return;
      synced.current = path;
      const route = tabRouteOf(path);
      if (route === null) return;
      if (route === "home") {
        first.current = false;
        store.update(showHome);
        return;
      }
      const newTab = store.takeNewTab(route.document) || first.current;
      first.current = false;
      let full = false;
      store.update((state) => {
        const opened = openDocument(state, route.document, { newTab });
        full = opened.full;
        return opened.state;
      });
      if (full) useToasts.getState().show({ message: t("documentTabs.full") });
    },
    [worldId, t],
  );

  // The tabs of the world now open, read once per opening (the cached state
  // is dropped when a world closes or another opens).
  useLayoutEffect(() => {
    if (!saved || world?.id !== worldId) return;
    if (read.current?.saved === saved && read.current.worldId === worldId) return;
    read.current = { saved, worldId };
    clearTimeout(timer.current);
    pending.current = false;
    hydrating.current = true;
    useDocumentTabs.getState().hydrate(worldId, {
      ...readTabs(saved),
      panes: (saved.panes ?? []).map((pane) => ({ tab: pane.tab, size: pane.size ?? 0 })),
    });
    hydrating.current = false;
    first.current = true;
    synced.current = null;
    sync(pathname);
  }, [saved, world?.id, worldId, pathname, sync]);

  useEffect(() => {
    sync(pathname);
  }, [pathname, sync]);

  const save = useCallback(() => {
    clearTimeout(timer.current);
    if (!pending.current) return undefined;
    pending.current = false;
    const { worldId: owner, tabs, active, layout } = useDocumentTabs.getState();
    // A failure only loses the tabs; nothing to show for it. The panes go
    // only with a side by side (step 2 of ADR 0021).
    const state =
      layout.panes.length >= 2 ? { tabs, active, panes: layout.panes } : { tabs, active };
    return owner === worldId ? commands.setDocumentTabs(state) : undefined;
  }, [worldId]);
  usePendingSave(save);
  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(
    () =>
      useDocumentTabs.subscribe((state, previous) => {
        if (hydrating.current || state.worldId !== worldId) return;
        if (
          state.tabs === previous.tabs &&
          state.active === previous.active &&
          state.layout.panes === previous.layout.panes
        ) {
          return;
        }
        pending.current = true;
        clearTimeout(timer.current);
        timer.current = setTimeout(save, SAVE_DELAY_MS);
      }),
    [worldId, save],
  );
}
