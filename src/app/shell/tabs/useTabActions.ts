import { useNavigate, useParams } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useToasts } from "@/app/stores/toasts";
import {
  activate,
  activeTab,
  addEmptyTab,
  closeTab,
  type DocumentTab,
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
    (tab: DocumentTab | undefined) => {
      if (!worldId) return;
      // A document not known yet (the list is loading) falls back to the home.
      const document = tab?.document ? documents.get(tab.document) : undefined;
      void navigate(
        document
          ? documentRoute(worldId, document.kind, document.id)
          : { to: "/world/$worldId/world", params: { worldId } },
      );
    },
    [worldId, documents, navigate],
  );

  /** A click on a tab: it becomes active, in World. */
  const activateTab = useCallback(
    (id: string) => {
      const store = useDocumentTabs.getState();
      store.update((state) => activate(state, id));
      show(activeTab(tabsState()));
    },
    [show],
  );

  /**
   * Closes a tab. Closing the active one in World shows its neighbour (or
   * World's home after the last); elsewhere, the space stays as it is.
   */
  const close = useCallback(
    (id: string, { inWorld }: { inWorld: boolean }) => {
      const before = tabsState();
      useDocumentTabs.getState().update((state) => closeTab(state, id));
      if (inWorld && before.active === id) show(activeTab(tabsState()));
    },
    [show],
  );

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

  return { activateTab, close, add, showActive, documents };
}
