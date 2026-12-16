import { useNavigate, useParams } from "@tanstack/react-router";
import { type MouseEvent, useCallback } from "react";
import type { DocumentKind } from "@/lib/bindings";
import type { DocumentLink } from "@/lib/documentLinks";
import { documentRoute } from "@/lib/documentRoute";
import { useDocumentTabs } from "./store";

/** A click that asks for a new tab: with Ctrl (⌘ on a Mac keyboard), or the middle button. */
export function wantsNewTab(event: { ctrlKey: boolean; metaKey: boolean; button: number }) {
  return event.ctrlKey || event.metaKey || event.button === 1;
}

/**
 * The next opening of `document` goes to a new tab (ADR 0021): Ctrl+click,
 * middle click, « Ouvrir dans un nouvel onglet », a new document. Called
 * just before navigating to it; a document that already has a tab only
 * activates it.
 */
export function openInNewTab(document: string): void {
  useDocumentTabs.getState().requestNewTab(document);
}

/** Opens a document of World, in the active tab or, with `newTab`, in a new one. */
export function useOpenDocument() {
  const navigate = useNavigate();
  const { worldId } = useParams({ strict: false });
  return useCallback(
    (kind: DocumentKind, id: string, { newTab = false }: { newTab?: boolean } = {}) => {
      if (!worldId) return;
      if (newTab) openInNewTab(id);
      void navigate(documentRoute(worldId, kind, id));
    },
    [navigate, worldId],
  );
}

/** Whether a link leads to a document's page in World (not in the wiki or Quill). */
function inWorld(link: { to: string }): link is DocumentLink {
  return link.to.startsWith("/world/$worldId/world/");
}

/**
 * The handlers that give a link to a document Ctrl+click and middle click:
 * the document opens in a new tab instead of what the browser would do with
 * them (a new window). A plain click is the link's own. Only for links into
 * World; any other link is left as it is.
 */
export function useNewTabLink() {
  const navigate = useNavigate();
  return useCallback(
    (link: { to: string } | null, document: string) => {
      if (!link || !inWorld(link)) return {};
      const open = (event: MouseEvent) => {
        event.preventDefault();
        openInNewTab(document);
        void navigate(link);
      };
      return {
        onClick: (event: MouseEvent) => {
          if (wantsNewTab(event)) open(event);
        },
        onAuxClick: (event: MouseEvent) => {
          if (event.button === 1) open(event);
        },
        // No autoscroll on a middle press.
        onMouseDown: (event: MouseEvent) => {
          if (event.button === 1) event.preventDefault();
        },
      };
    },
    [navigate],
  );
}
