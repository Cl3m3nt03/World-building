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
  PaneActiveContext,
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
 * One pane: a slim bar of its own (its document's name, « Retirer du côte à
 * côte »), then its tab's document, or World's home for an empty tab. A press
 * or the focus in it makes it the active pane: its bar takes the strong ink
 * and an accent line, the pane an accent outline. Only its editor acts on
 * the keys it listens to on `window` (`PaneActiveContext`).
 */
function Pane({ tab, active, onActivate, onRemove }: PaneProps) {
  const { t } = useTranslation();
  const { documents } = useTabActions();
  const document = tab.document ? documents.get(tab.document) : undefined;
  const title = document?.title ?? t("documentTabs.empty");
  return (
    <section
      aria-label={t("panes.pane", { title })}
      aria-current={active || undefined}
      data-pane={tab.id}
      data-active={active || undefined}
      onPointerDownCapture={() => {
        if (!active) onActivate();
      }}
      onFocusCapture={() => {
        if (!active) onActivate();
      }}
      className={cn(
        "group/pane relative flex h-full min-w-0 flex-col overflow-hidden rounded-lg",
        "outline-2 -outline-offset-2 transition-[outline-color] duration-(--bz-duration-fast) ease-atlas",
        active ? "outline-primary/45" : "outline-transparent",
      )}
    >
      <div
        className={cn(
          "on-backdrop relative flex h-7 shrink-0 items-center gap-1.5 pr-1 pl-3 text-xs",
          "after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary after:transition-opacity after:duration-(--bz-duration-fast)",
          active
            ? "font-medium text-foreground after:opacity-100"
            : "text-muted-foreground after:opacity-0",
        )}
      >
        <span className="min-w-0 flex-1 truncate">{title}</span>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t("panes.remove", { title })}
              onClick={onRemove}
              className="shrink-0 rounded-sm text-muted-foreground hover:text-foreground"
            >
              <PanelRightClose />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t("panes.removeShort")}</TooltipContent>
        </Tooltip>
      </div>
      <div className="min-h-0 flex-1">
        <PaneActiveContext value={active}>
          {tab.document === null ? (
            <StartWith />
          ) : document ? (
            <PaneDocument kind={document.kind} id={document.id} />
          ) : null}
        </PaneActiveContext>
      </div>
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
