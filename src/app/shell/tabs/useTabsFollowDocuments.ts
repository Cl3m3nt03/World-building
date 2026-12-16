import { useLocation } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { closeTab, tabsState, useDocumentTabs, useOpenDocument } from "@/features/document-tabs";
import { useDocumentTree } from "@/features/sidebar";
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
  const { showActive } = useTabActions();
  const open = useOpenDocument();
  const { data: tree } = useDocumentTree();
  const pathname = useLocation({ select: (location) => location.pathname });
  const known = useRef<ReadonlySet<string> | null>(null);
  const shownPath = useRef(pathname);
  shownPath.current = pathname;

  useEffect(() => {
    const store = useDocumentTabs.getState();
    store.setShower(showActive);
    store.setOpener(open);
    return () => {
      const current = useDocumentTabs.getState();
      if (current.shower === showActive) store.setShower(null);
      if (current.opener === open) store.setOpener(null);
    };
  }, [showActive, open]);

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
