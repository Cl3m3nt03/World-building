import { useLocation } from "@tanstack/react-router";
import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useToasts } from "@/app/stores/toasts";
import {
  closeTab,
  insertTab,
  type PaneDrag,
  showBeside,
  tabOf,
  tabsState,
  useDocumentTabs,
  useOpenDocument,
} from "@/features/document-tabs";
import { useDocumentTree } from "@/features/sidebar";
import { canOpenPane, paneTargetAt } from "../panes/PaneDropZones";
import { tabRouteOf } from "./useDocumentTabsSession";
import { useTabActions } from "./useTabActions";

/**
 * Keeps the tabs in step with the world's documents (ADR 0021, rule 12):
 * - registers how to show the active tab and to open a document, for a
 *   feature that takes a document away (its trash, `showActiveTab`) or
 *   points back to one (a failed save's « Rouvrir »);
 * - a document that leaves the world's live documents some other way (its
 *   folder put in the trash, say) loses its tab; if it was shown, the tab
 *   that takes its place shows. A document never seen yet (just created,
 *   the list not reloaded) is left alone.
 */
export function useTabsFollowDocuments() {
  const { t } = useTranslation();
  const { showActive, activateTab } = useTabActions();
  const open = useOpenDocument();
  const { data: tree } = useDocumentTree();
  const pathname = useLocation({ select: (location) => location.pathname });
  const known = useRef<ReadonlySet<string> | null>(null);
  const shownPath = useRef(pathname);
  shownPath.current = pathname;

  // A document of the sidebar or a tab dropped on a pane's side (step 2):
  // its tab (a new one, not active yet, for a document without) opens in a
  // pane there, and shows.
  const dropOnPane = useCallback(
    (drag: PaneDrag) => {
      const target = paneTargetAt(drag.x, drag.y);
      if (!target) return false;
      const store = useDocumentTabs.getState();
      const anchor = target.anchor ?? store.active;
      if (!anchor) return false;
      if (!canOpenPane(drag)) {
        useToasts.getState().show({ message: t("panes.noRoom") });
        return true;
      }
      let tab = drag.tab ?? (drag.document ? tabOf(tabsState(), drag.document)?.id : undefined);
      if (!tab && drag.document) {
        const document = drag.document;
        let id: string | null = null;
        store.update((state) => {
          const inserted = insertTab(state, document, anchor);
          id = inserted.id;
          return inserted.state;
        });
        if (id === null) {
          useToasts.getState().show({ message: t("documentTabs.fullAdd") });
          return true;
        }
        tab = id;
      }
      if (!tab || tab === anchor) return false;
      const placed = tab;
      let done = false;
      store.setLayout((layout, tabs) => {
        const next = showBeside(layout, tabs, placed, target.side, anchor);
        done = next !== null;
        return next;
      });
      if (done) activateTab(placed);
      return true;
    },
    [activateTab, t],
  );

  useEffect(() => {
    const store = useDocumentTabs.getState();
    store.setShower(showActive);
    store.setOpener(open);
    store.setPaneDrop(dropOnPane);
    return () => {
      const current = useDocumentTabs.getState();
      if (current.shower === showActive) store.setShower(null);
      if (current.opener === open) store.setOpener(null);
      if (current.paneDrop === dropOnPane) store.setPaneDrop(null);
    };
  }, [showActive, open, dropOnPane]);

  useEffect(() => {
    if (!tree) return;
    const live = new Set(tree.documents.map((document) => document.id));
    const before = known.current;
    known.current = live;
    if (!before) return;
    const gone = tabsState().tabs.filter(
      (tab) => tab.document !== null && before.has(tab.document) && !live.has(tab.document),
    );
    if (gone.length === 0) return;
    const route = tabRouteOf(shownPath.current);
    const shown = route !== null && route !== "home" ? route.document : null;
    const store = useDocumentTabs.getState();
    for (const tab of gone) store.update((state) => closeTab(state, tab.id));
    if (gone.some((tab) => tab.document === shown)) showActive();
  }, [tree, showActive]);
}
