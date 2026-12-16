import { useNavigate, useParams } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useToasts } from "@/app/stores/toasts";
import {
  activate,
  activeTab,
  addEmptyTab,
  closeOthers as closeOthersOf,
  closeTab,
  cycleTab,
  type DocumentTab,
  moveTab,
  reopenTab,
  tabsState,
  useDocumentTabs,
} from "@/features/document-tabs";
import { useDocumentTree } from "@/features/sidebar";
import type { TreeDocument } from "@/lib/bindings";
import { documentRoute } from "@/lib/documentRoute";

/** The live documents of the world by id: a tab's name, icon and kind (never copied). */
export function useDocumentIndex(): ReadonlyMap<string, TreeDocument> {
  const { data } = useDocumentTree();
  return useMemo(
    () => new Map((data?.documents ?? []).map((document) => [document.id, document])),
    [data],
  );
}

/**
 * What the strip does with a tab, as navigations: the active tab is the
 * route (ADR 0021), so showing a tab is going to its document, or to
 * World's home for an empty tab.
 */
export function useTabActions() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { worldId } = useParams({ strict: false });
  const documents = useDocumentIndex();

  /** Shows a tab: its document, or World's home. */
  const show = useCallback(
    (tab: DocumentTab | undefined, { replace = false }: { replace?: boolean } = {}) => {
      if (!worldId) return;
      // A document not known yet (the list is loading) falls back to the home.
      const document = tab?.document ? documents.get(tab.document) : undefined;
      if (!document) {
        void navigate({ to: "/world/$worldId/world", params: { worldId }, replace });
        return;
      }
      // Its view kept for the session (a timeline's calendar), back in the address.
      const view = useDocumentTabs.getState().views[document.id];
      void navigate({
        ...documentRoute(worldId, document.kind, document.id),
        ...(view && { search: view as never }),
        replace,
      });
    },
    [worldId, documents, navigate],
  );

  /** A click on a tab: it becomes active, in World. */
  const activateTab = useCallback(
    (id: string, options?: { replace?: boolean }) => {
      const store = useDocumentTabs.getState();
      store.update((state) => activate(state, id));
      show(activeTab(tabsState()), options);
    },
    [show],
  );

  /**
   * Closes a tab. Closing the active one in World shows its neighbour (or
   * World's home after the last); elsewhere, the space stays as it is.
   */
  const close = useCallback(
    (id: string, { inWorld }: { inWorld: boolean }) => {
      const store = useDocumentTabs.getState();
      const before = tabsState();
      const index = before.tabs.findIndex((tab) => tab.id === id);
      const tab = before.tabs[index];
      if (!tab) return;
      store.rememberClosed({ tab, index });
      store.update((state) => closeTab(state, id));
      if (inWorld && before.active === id) show(activeTab(tabsState()));
    },
    [show],
  );

  /** « Fermer les autres onglets »: only `id` stays, shown; the others can be reopened. */
  const closeOthers = useCallback(
    (id: string) => {
      const store = useDocumentTabs.getState();
      const before = tabsState();
      before.tabs.forEach((tab, index) => {
        if (tab.id !== id) store.rememberClosed({ tab, index });
      });
      store.update((state) => closeOthersOf(state, id));
      show(activeTab(tabsState()));
    },
    [show],
  );

  /** Ctrl+Shift+T: the latest closed tab again, at its place; ten per session. */
  const reopen = useCallback(() => {
    const store = useDocumentTabs.getState();
    const closed = store.takeClosed();
    if (!closed) {
      useToasts.getState().show({ message: t("documentTabs.nothingToReopen") });
      return;
    }
    let full = false;
    store.update((state) => {
      const opened = reopenTab(state, closed);
      full = opened.full;
      return opened.state;
    });
    if (full) {
      store.rememberClosed(closed);
      useToasts.getState().show({ message: t("documentTabs.fullAdd") });
      return;
    }
    show(activeTab(tabsState()));
  }, [show, t]);

  /** Ctrl+Tab (1) and Ctrl+Shift+Tab (-1): the next or previous tab, round. */
  const cycle = useCallback(
    (step: number) => {
      const id = cycleTab(tabsState(), step);
      if (id) activateTab(id);
    },
    [activateTab],
  );

  /** Moves a tab to `index` (drag, Ctrl+Shift+arrows); nothing is shown anew. */
  const move = useCallback((id: string, index: number) => {
    useDocumentTabs.getState().update((state) => moveTab(state, id, index));
  }, []);

  /** « + »: an empty tab, made active, shows World's home; none past the limit. */
  const add = useCallback(() => {
    let full = false;
    useDocumentTabs.getState().update((state) => {
      const added = addEmptyTab(state);
      full = added.full;
      return added.state;
    });
    if (full) {
      useToasts.getState().show({ message: t("documentTabs.fullAdd") });
      return;
    }
    show(activeTab(tabsState()));
  }, [show, t]);

  /** Back to World from another space: its active tab, or its home. */
  const showActive = useCallback(() => show(activeTab(tabsState())), [show]);

  return { activateTab, close, closeOthers, reopen, cycle, move, add, showActive, documents };
}
