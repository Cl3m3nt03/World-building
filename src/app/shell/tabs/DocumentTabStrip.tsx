import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Compass, Layers, Plus, X } from "lucide-react";
import { type KeyboardEvent, type MouseEvent, type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useCardTypes } from "@/features/card-types";
import { cardQuery } from "@/features/cards";
import { type DocumentTab, useDocumentTabs } from "@/features/document-tabs";
import { AssetImage } from "@/features/media";
import { documentVisual } from "@/features/sidebar";
import type { TreeDocument } from "@/lib/bindings";
import { type StripLayout, windowOf } from "./stripLayout";
import { useTabActions } from "./useTabActions";

type Visual = {
  title: string;
  icon: ReactNode;
  /** A card's image, framed on its focal point: the tab's face among icons. */
  thumbnail: ReactNode | null;
};

/** A tab's name, icon and thumbnail, from its document (never copied into the tab). */
function useTabVisual(documents: ReadonlyMap<string, TreeDocument>) {
  const { t } = useTranslation();
  const { data: types } = useCardTypes();
  return (tab: DocumentTab): Visual => {
    if (tab.document === null) {
      return {
        title: t("documentTabs.empty"),
        icon: <Compass aria-hidden className="size-4 shrink-0" />,
        thumbnail: null,
      };
    }
    const document = documents.get(tab.document);
    if (!document) {
      return {
        title: t("documentTabs.loading"),
        icon: <span aria-hidden className="size-4 shrink-0 rounded-sm bg-muted" />,
        thumbnail: null,
      };
    }
    const { Icon, color } = documentVisual(
      document.kind,
      types?.find((type) => type.id === document.typeId),
    );
    return {
      title: document.title,
      icon: <Icon aria-hidden className="size-4 shrink-0" style={color ? { color } : undefined} />,
      thumbnail:
        document.kind === "card" && document.imageAssetId ? (
          <CardThumbnail cardId={document.id} assetId={document.imageAssetId} />
        ) : null,
    };
  };
}

/**
 * A card's image as a tab's face, framed on the card's focal point (read with
 * the card, which its page loads anyway; centred until then).
 */
function CardThumbnail({ cardId, assetId }: { cardId: string; assetId: string }) {
  const { data: card } = useQuery(cardQuery(cardId));
  const focus = card?.imageFocus ?? { x: 50, y: 50 };
  return (
    <AssetImage
      assetId={assetId}
      alt=""
      draggable={false}
      className="size-5 shrink-0 rounded-sm object-cover ring-1 ring-border"
      style={{ objectPosition: `${focus.x}% ${focus.y}%` }}
    />
  );
}

type StripProps = {
  /** The strip's layout for its room (`useStripLayout`). */
  layout: StripLayout;
  /** World is the space shown: only then is a tab marked active. */
  inWorld: boolean;
};

/**
 * The document tabs of World (ADR 0021, amended by #676): flat on the bar,
 * between the world island and the spaces, without a panel of their own. The
 * active tab has the stronger ink and an accent underline. An ARIA tab list
 * with its own label (one tab stop, arrows to move, Enter or Space to show,
 * Delete to close). It knows nothing of where it is mounted: its room comes
 * in `layout`. Outside World no tab is marked active, and a click leads back
 * to World on that document.
 */
export function DocumentTabStrip({ layout, inWorld }: StripProps) {
  const { t } = useTranslation();
  const tabs = useDocumentTabs((state) => state.tabs);
  const storedActive = useDocumentTabs((state) => state.active);
  const active = inWorld ? storedActive : null;
  const { activateTab, close, add, documents } = useTabActions();
  const visual = useTabVisual(documents);
  const list = useRef<HTMLDivElement>(null);
  const { mode } = layout;
  // In a window, only whole tabs around the active one (or the one with the focus).
  const [focusId, setFocusId] = useState<string | null>(null);
  const activeIndex = tabs.findIndex((tab) => tab.id === active);
  const [from, to] =
    mode === "window" ? windowOf(tabs.length, layout.visible, activeIndex) : [0, tabs.length];
  const shown = mode === "menu" ? [] : tabs.slice(from, to);
  // The tab that takes the focus when tabbing into the list (roving focus).
  const stop =
    shown.find((tab) => tab.id === focusId)?.id ??
    shown.find((tab) => tab.id === active)?.id ??
    shown[0]?.id;

  const focusTab = (id: string | undefined) => {
    if (!id) return;
    setFocusId(id);
    list.current?.querySelector<HTMLElement>(`[data-tab-id="${id}"]`)?.focus();
  };

  const closeTab = (id: string) => {
    const at = shown.findIndex((tab) => tab.id === id);
    const hadFocus = list.current?.contains(document.activeElement) ?? false;
    close(id, { inWorld });
    // The focus stays in the strip, on the tab that took the closed one's place.
    if (hadFocus) {
      const next = shown[at + 1] ?? shown[at - 1];
      requestAnimationFrame(() => focusTab(next?.id));
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>, tab: DocumentTab) => {
    const at = shown.findIndex((item) => item.id === tab.id);
    const move: Record<string, number | undefined> = {
      ArrowRight: (at + 1) % shown.length,
      ArrowLeft: (at - 1 + shown.length) % shown.length,
      Home: 0,
      End: shown.length - 1,
    };
    const target = move[event.key];
    if (target !== undefined && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      focusTab(shown[target]?.id);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      activateTab(tab.id);
    } else if (event.key === "Delete") {
      event.preventDefault();
      closeTab(tab.id);
    }
  };

  const listed = mode !== "full";

  return (
    <div
      data-tab-strip
      data-mode={mode}
      // Straight on the backdrop: its muted ink is the one kept readable there.
      className="on-backdrop flex h-10 min-w-0 flex-1 items-center gap-0.5"
    >
      {shown.length > 0 && (
        <div
          ref={list}
          role="tablist"
          aria-label={t("documentTabs.label")}
          aria-orientation="horizontal"
          className="flex min-w-0 items-center gap-0.5"
        >
          {shown.map((tab) => {
            const { title, icon, thumbnail } = visual(tab);
            const isActive = tab.id === active;
            const named = mode === "full" || isActive;
            const item = (
              <div
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                aria-label={title}
                aria-keyshortcuts="Delete"
                tabIndex={tab.id === stop ? 0 : -1}
                data-tab-id={tab.id}
                data-active={isActive || undefined}
                onClick={() => activateTab(tab.id)}
                onKeyDown={(event) => onKeyDown(event, tab)}
                onFocus={() => setFocusId(tab.id)}
                className={cn(
                  "group/tab relative flex h-8 cursor-default items-center gap-1.5 rounded-md text-sm outline-none select-none",
                  "transition-colors duration-(--bz-duration-fast) ease-atlas hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50",
                  // The active one: the stronger ink and an accent underline.
                  "after:pointer-events-none after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary after:opacity-0 after:transition-opacity after:duration-(--bz-duration-fast) data-active:after:opacity-100",
                  named ? "w-full min-w-0 px-2" : "w-8 shrink-0 justify-center",
                  isActive ? "font-medium text-foreground" : "text-muted-foreground",
                )}
              >
                {named ? icon : (thumbnail ?? icon)}
                {named && (
                  // Under the cross, the name fades out rather than being cut by it.
                  <span className="min-w-0 flex-1 truncate group-focus-visible/tab:[mask-image:linear-gradient(to_left,transparent_1.5rem,currentColor_2.5rem)] group-hover/tab:[mask-image:linear-gradient(to_left,transparent_1.5rem,currentColor_2.5rem)]">
                    {title}
                  </span>
                )}
                {named && (
                  <button
                    type="button"
                    aria-hidden
                    tabIndex={-1}
                    onClick={(event: MouseEvent) => {
                      event.stopPropagation();
                      closeTab(tab.id);
                    }}
                    className={cn(
                      "absolute right-1.5 grid size-5 place-items-center rounded-sm text-muted-foreground",
                      "opacity-0 transition-opacity duration-(--bz-duration-fast) ease-atlas hover:bg-muted hover:text-foreground",
                      "group-hover/tab:opacity-100 group-focus-visible/tab:opacity-100",
                    )}
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
            );
            return named ? (
              <div
                key={tab.id}
                role="presentation"
                className={cn(
                  "flex max-w-48 shrink",
                  isActive && mode !== "full" ? "min-w-28" : "min-w-18",
                )}
              >
                {item}
              </div>
            ) : (
              <Tooltip key={tab.id}>
                <TooltipTrigger asChild>{item}</TooltipTrigger>
                <TooltipContent>{title}</TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      )}
      {listed && tabs.length > 0 && (
        <AllTabs
          tabs={tabs}
          active={active}
          visual={visual}
          onShow={activateTab}
          onClose={closeTab}
        />
      )}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("documentTabs.add")}
            onClick={add}
            className="size-8 shrink-0 rounded-md text-muted-foreground hover:text-foreground"
          >
            <Plus />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t("documentTabs.add")}</TooltipContent>
      </Tooltip>
    </div>
  );
}

type AllTabsProps = {
  tabs: DocumentTab[];
  active: string | null;
  visual: (tab: DocumentTab) => Visual;
  onShow: (id: string) => void;
  onClose: (id: string) => void;
};

/** « Tous les onglets »: every tab by name, the active one checked, each with its cross. */
function AllTabs({ tabs, active, visual, onShow, onClose }: AllTabsProps) {
  const { t } = useTranslation();
  const label = t("documentTabs.all", { count: tabs.length });
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              aria-label={label}
              className="h-8 shrink-0 gap-1 rounded-md px-2 text-muted-foreground hover:text-foreground"
            >
              <Layers />
              <span className="tabular-nums">{tabs.length}</span>
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel className="rubric">{t("documentTabs.label")}</DropdownMenuLabel>
        {tabs.map((tab) => {
          const { title, icon, thumbnail } = visual(tab);
          return (
            <DropdownMenuCheckboxItem
              key={tab.id}
              checked={tab.id === active}
              aria-keyshortcuts="Delete"
              onSelect={() => onShow(tab.id)}
              onKeyDown={(event) => {
                if (event.key !== "Delete") return;
                event.preventDefault();
                onClose(tab.id);
              }}
              className="group/item pr-14"
            >
              {thumbnail ?? icon}
              <span className="min-w-0 flex-1 truncate">{title}</span>
              <button
                type="button"
                aria-hidden
                tabIndex={-1}
                onPointerUp={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  event.preventDefault();
                  onClose(tab.id);
                }}
                className="absolute right-7 grid size-5 place-items-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            </DropdownMenuCheckboxItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
