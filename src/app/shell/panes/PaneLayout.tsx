import { useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { PanelRightClose } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { DOCUMENT_VIEWS } from "@/app/documentViews";
import { Button } from "@/components/ui/button";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  type DocumentTab,
  PANE_MIN_REM,
  removePane,
  resize,
  useDocumentTabs,
} from "@/features/document-tabs";
import type { DocumentKind } from "@/lib/bindings";
import { useTabActions } from "../tabs/useTabActions";
import { StartWith } from "../Workspace";

/**
 * A document shown in a pane that may not be the route: loaded with its
 * view's `load` (what its route waits for), the previous one kept on screen
 * until the next is ready, as the router does.
 */
function PaneDocument({ kind, id }: { kind: DocumentKind; id: string }) {
  const queryClient = useQueryClient();
  const [shown, setShown] = useState<{ kind: DocumentKind; id: string } | null>(null);
  useEffect(() => {
    let current = true;
    void DOCUMENT_VIEWS[kind].load(queryClient, id).then(() => {
      if (current) setShown({ kind, id });
    });
    return () => {
      current = false;
    };
  }, [kind, id, queryClient]);
  if (!shown) return null;
  const { Page } = DOCUMENT_VIEWS[shown.kind];
  return <Page key={`${shown.kind}:${shown.id}`} id={shown.id} />;
}

type PaneProps = {
  tab: DocumentTab;
  active: boolean;
  onActivate: () => void;
  onRemove: () => void;
};

/**
 * One pane: its tab's document, or World's home for an empty tab. A press or
 * the focus in it makes it the active pane; the active one has a discreet
 * outline. « Retirer du côte à côte » shows on hover and focus.
 */
function Pane({ tab, active, onActivate, onRemove }: PaneProps) {
  const { t } = useTranslation();
  const { documents } = useTabActions();
  const document = tab.document ? documents.get(tab.document) : undefined;
  const title = document?.title ?? t("documentTabs.empty");
  return (
    <section
      aria-label={t("panes.pane", { title })}
      data-pane={tab.id}
      data-active={active || undefined}
      onPointerDownCapture={() => {
        if (!active) onActivate();
      }}
      onFocusCapture={() => {
        if (!active) onActivate();
      }}
      className={cn(
        "group/pane relative h-full min-w-0 rounded-lg",
        "outline-offset-2 transition-[outline-color] duration-(--bz-duration-fast) ease-atlas",
        active ? "outline-2 outline-ring/40" : "outline-2 outline-transparent",
      )}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="secondary"
            size="icon-sm"
            aria-label={t("panes.remove", { title })}
            onClick={onRemove}
            className="glass absolute top-2 right-2 z-20 opacity-0 transition-opacity duration-(--bz-duration-fast) group-focus-within/pane:opacity-100 group-hover/pane:opacity-100"
          >
            <PanelRightClose />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t("panes.removeShort")}</TooltipContent>
      </Tooltip>
      {tab.document === null ? (
        <StartWith />
      ) : document ? (
        <PaneDocument kind={document.kind} id={document.id} />
      ) : null}
    </section>
  );
}

/**
 * World's document area side by side (ADR 0021, step 2): 1 to 3 panes from
 * left to right, between handles (the sidebar's `react-resizable-panels`),
 * 22 rem wide at least. Each pane mounts its tab's document view, its tab as
 * the key: making another pane active changes the route but remounts
 * nothing; only adding, removing or changing a pane's document does.
 */
export function PaneLayout() {
  const { t } = useTranslation();
  const layout = useDocumentTabs((state) => state.layout);
  const tabs = useDocumentTabs((state) => state.tabs);
  const active = useDocumentTabs((state) => state.active);
  const setLayout = useDocumentTabs((state) => state.setLayout);
  const { activateTab } = useTabActions();
  return (
    <ResizablePanelGroup
      orientation="horizontal"
      className="gap-1"
      onLayoutChanged={(sizes) =>
        setLayout((current) =>
          resize(
            current,
            current.panes.map((pane) => sizes[pane.tab] ?? 0),
          ),
        )
      }
    >
      {layout.panes.map((pane, index) => {
        const tab = tabs.find((item) => item.id === pane.tab);
        if (!tab) return null;
        return (
          <Fragment key={pane.tab}>
            {index > 0 && (
              <ResizableHandle
                aria-label={t("panes.resize")}
                className="w-1 rounded-full bg-transparent hover:bg-border-strong focus-visible:bg-primary"
              />
            )}
            <ResizablePanel
              id={pane.tab}
              defaultSize={`${pane.size}%`}
              minSize={`${PANE_MIN_REM}rem`}
            >
              <Pane
                tab={tab}
                active={tab.id === active}
                // The route follows the active pane, without a history entry.
                onActivate={() => activateTab(tab.id, { replace: true })}
                onRemove={() => {
                  // The active pane closed: its left neighbour, else its right
                  // one, becomes active first, so that it keeps its place.
                  if (tab.id === active) {
                    const neighbour = layout.panes[index - 1] ?? layout.panes[index + 1];
                    if (neighbour) activateTab(neighbour.tab, { replace: true });
                  }
                  setLayout((current) => removePane(current, tab.id));
                }}
              />
            </ResizablePanel>
          </Fragment>
        );
      })}
    </ResizablePanelGroup>
  );
}
