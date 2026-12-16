import {
  closestCenter,
  DndContext,
  type DragMoveEvent,
  type Modifier,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { horizontalListSortingStrategy, SortableContext, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  CopyX,
  Layers,
  PanelLeft,
  PanelRight,
  PanelRightClose,
  Plus,
  X,
} from "lucide-react";
import { type KeyboardEvent, type MouseEvent, type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useToasts } from "@/app/stores/toasts";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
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
import {
  type DocumentTab,
  removePane,
  roomForAnother,
  showBeside,
  useDocumentTabs,
} from "@/features/document-tabs";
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
  const { activateTab, close, closeOthers, move, add, documents } = useTabActions();
  const panes = useDocumentTabs((state) => state.layout.panes);
  const setLayout = useDocumentTabs((state) => state.setLayout);
  // « Afficher à droite / à gauche » (ADR 0021, step 2): the tab in a pane
  // beside the active one, made active; refused, with a message, when a pane
  // more would not fit.
  const showTabBeside = (id: string, side: "left" | "right") => {
    const store = useDocumentTabs.getState();
    const moving = store.layout.panes.some((pane) => pane.tab === id);
    if (!moving && !roomForAnother(store.layout, store.areaWidth)) {
      useToasts.getState().show({ message: t("panes.noRoom") });
      return;
    }
    let placed = false;
    setLayout((current, state) => {
      const next = showBeside(current, state, id, side);
      placed = next !== null;
      return next;
    });
    if (placed) activateTab(id, { replace: true });
  };
  const removeTabPane = (id: string) => {
    const store = useDocumentTabs.getState();
    if (id === store.active) {
      const at = store.layout.panes.findIndex((pane) => pane.tab === id);
      const neighbour = store.layout.panes[at - 1] ?? store.layout.panes[at + 1];
      if (neighbour) activateTab(neighbour.tab, { replace: true });
    }
    setLayout((current) => removePane(current, id));
  };
  // A press that moves the pointer drags the tab; a plain click still shows it.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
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

  /** Moves a tab one place left (-1) or right (1) in the strip, keeping its focus. */
  const moveTab = (id: string, step: number) => {
    const at = tabs.findIndex((tab) => tab.id === id);
    if (at < 0 || at + step < 0 || at + step >= tabs.length) return;
    const hadFocus = list.current?.contains(document.activeElement) ?? false;
    move(id, at + step);
    if (hadFocus) requestAnimationFrame(() => focusTab(id));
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
    const steps: Record<string, number | undefined> = {
      ArrowRight: (at + 1) % shown.length,
      ArrowLeft: (at - 1 + shown.length) % shown.length,
      Home: 0,
      End: shown.length - 1,
    };
    const target = steps[event.key];
    if (
      (event.key === "ArrowLeft" || event.key === "ArrowRight") &&
      (event.ctrlKey || event.metaKey) &&
      event.shiftKey
    ) {
      // Ctrl+Shift+arrows: the tab moves, and keeps the focus.
      event.preventDefault();
      moveTab(tab.id, event.key === "ArrowLeft" ? -1 : 1);
    } else if (target !== undefined && !event.ctrlKey && !event.altKey && !event.metaKey) {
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
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            modifiers={[alongTheStrip]}
            // Dragged down onto the document area: a pane's sides light up,
            // and a drop there shows the tab beside that pane (step 2).
            onDragMove={(event) => {
              const pointer = pointerOf(event);
              const onStrip = list.current?.closest("[data-tab-strip]")?.getBoundingClientRect();
              useDocumentTabs
                .getState()
                .setPaneDrag(
                  pointer && onStrip && pointer.y > onStrip.bottom
                    ? { tab: String(event.active.id), ...pointer }
                    : null,
                );
            }}
            onDragCancel={() => useDocumentTabs.getState().setPaneDrag(null)}
            onDragEnd={(event) => {
              const { active: dragged, over } = event;
              const store = useDocumentTabs.getState();
              const drag = store.paneDrag;
              store.setPaneDrag(null);
              if (drag && store.paneDrop?.(drag)) return;
              if (!over || dragged.id === over.id) return;
              move(
                String(dragged.id),
                tabs.findIndex((tab) => tab.id === over.id),
              );
            }}
          >
            <SortableContext
              items={shown.map((tab) => tab.id)}
              strategy={horizontalListSortingStrategy}
            >
              {shown.map((tab) => {
                const index = tabs.indexOf(tab);
                return (
                  <TabItem
                    key={tab.id}
                    tab={tab}
                    visual={visual(tab)}
                    isActive={tab.id === active}
                    named={mode === "full" || tab.id === active}
                    full={mode === "full"}
                    focusable={tab.id === stop}
                    first={index === 0}
                    last={index === tabs.length - 1}
                    alone={tabs.length === 1}
                    onActivate={() => activateTab(tab.id)}
                    onClose={() => closeTab(tab.id)}
                    onCloseOthers={() => closeOthers(tab.id)}
                    inPane={panes.some((pane) => pane.tab === tab.id)}
                    canShowBeside={inWorld && active !== null && tab.id !== active}
                    onShowBeside={(side) => showTabBeside(tab.id, side)}
                    onRemovePane={() => removeTabPane(tab.id)}
                    onMove={(step) => moveTab(tab.id, step)}
                    onKeyDown={(event) => onKeyDown(event, tab)}
                    onFocus={() => setFocusId(tab.id)}
                  />
                );
              })}
            </SortableContext>
          </DndContext>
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

/** Where the pointer is during a drag: where it started, moved by the drag. */
function pointerOf(event: DragMoveEvent): { x: number; y: number } | null {
  const start = event.activatorEvent;
  if (!(start instanceof MouseEvent)) return null;
  return { x: start.clientX + event.delta.x, y: start.clientY + event.delta.y };
}

/** The tabs only slide along the strip. */
const alongTheStrip: Modifier = ({ transform }) => ({ ...transform, y: 0 });

type TabItemProps = {
  tab: DocumentTab;
  visual: Visual;
  isActive: boolean;
  /** Shows its name (else its icon or thumbnail, the name in a tooltip). */
  named: boolean;
  /** Every tab shows its name: the strip's widest layout. */
  full: boolean;
  /** The list's one tab stop. */
  focusable: boolean;
  first: boolean;
  last: boolean;
  alone: boolean;
  onActivate: () => void;
  onClose: () => void;
  onCloseOthers: () => void;
  /** Shown in a pane of the side by side (step 2). */
  inPane: boolean;
  /** « Afficher à droite / à gauche » applies: beside the active tab, in World. */
  canShowBeside: boolean;
  onShowBeside: (side: "left" | "right") => void;
  onRemovePane: () => void;
  onMove: (step: number) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  onFocus: () => void;
};

/**
 * One tab: shown on a click, closed by its cross, a middle click or Delete,
 * dragged along the strip (dnd-kit), and its menu on a right click, Shift+F10
 * or the Menu key.
 */
function TabItem({
  tab,
  visual: { title, icon, thumbnail },
  isActive,
  named,
  full,
  focusable,
  first,
  last,
  alone,
  onActivate,
  onClose,
  onCloseOthers,
  inPane,
  canShowBeside,
  onShowBeside,
  onRemovePane,
  onMove,
  onKeyDown,
  onFocus,
}: TabItemProps) {
  const { t } = useTranslation();
  // Only the pointer listener: the tab keeps its role and its keys.
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id: tab.id });
  const style = { transform: CSS.Translate.toString(transform), transition };
  const element = (
    <div
      ref={named ? undefined : setNodeRef}
      style={named ? undefined : style}
      {...listeners}
      role="tab"
      aria-selected={isActive}
      aria-label={title}
      aria-keyshortcuts="Delete Control+Shift+ArrowLeft Control+Shift+ArrowRight"
      tabIndex={focusable ? 0 : -1}
      data-tab-id={tab.id}
      data-active={isActive || undefined}
      data-in-pane={(inPane && !isActive) || undefined}
      data-dragging={isDragging || undefined}
      onClick={onActivate}
      onAuxClick={(event) => {
        if (event.button !== 1) return;
        event.preventDefault();
        onClose();
      }}
      // No autoscroll on a middle press.
      onMouseDown={(event) => {
        if (event.button === 1) event.preventDefault();
      }}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      className={cn(
        "group/tab relative flex h-8 cursor-default items-center gap-1.5 rounded-md text-sm outline-none select-none",
        "transition-colors duration-(--bz-duration-fast) ease-atlas hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 data-dragging:z-10 data-dragging:bg-muted/70",
        // The active one: the stronger ink and an accent underline.
        "after:pointer-events-none after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary after:opacity-0 after:transition-opacity after:duration-(--bz-duration-fast) data-active:after:opacity-100",
        // Shown in another pane of the side by side: a lighter mark, a thin line.
        "data-in-pane:after:h-px data-in-pane:after:opacity-60",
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
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event: MouseEvent) => {
            event.stopPropagation();
            onClose();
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
  const menu = (
    <ContextMenuContent>
      <ContextMenuItem onSelect={onClose}>
        <X />
        {t("documentTabs.menu.close")}
        <ContextMenuShortcut>{t("documentTabs.menu.closeKey")}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem disabled={alone} onSelect={onCloseOthers}>
        <CopyX />
        {t("documentTabs.menu.closeOthers")}
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem disabled={!canShowBeside} onSelect={() => onShowBeside("right")}>
        <PanelRight />
        {t("documentTabs.menu.showRight")}
      </ContextMenuItem>
      <ContextMenuItem disabled={!canShowBeside} onSelect={() => onShowBeside("left")}>
        <PanelLeft />
        {t("documentTabs.menu.showLeft")}
      </ContextMenuItem>
      {inPane && (
        <ContextMenuItem onSelect={onRemovePane}>
          <PanelRightClose />
          {t("documentTabs.menu.removePane")}
        </ContextMenuItem>
      )}
      <ContextMenuSeparator />
      <ContextMenuItem disabled={first} onSelect={() => onMove(-1)}>
        <ArrowLeft />
        {t("documentTabs.menu.moveLeft")}
        <ContextMenuShortcut>{t("documentTabs.menu.moveLeftKey")}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem disabled={last} onSelect={() => onMove(1)}>
        <ArrowRight />
        {t("documentTabs.menu.moveRight")}
        <ContextMenuShortcut>{t("documentTabs.menu.moveRightKey")}</ContextMenuShortcut>
      </ContextMenuItem>
    </ContextMenuContent>
  );
  if (named) {
    return (
      <div
        ref={setNodeRef}
        style={style}
        role="presentation"
        // As wide as its name, 12 rem at most, shrinking evenly to 4.5 rem.
        className={cn("flex max-w-48 shrink", isActive && !full ? "min-w-28" : "min-w-18")}
      >
        <ContextMenu>
          <ContextMenuTrigger asChild>{element}</ContextMenuTrigger>
          {menu}
        </ContextMenu>
      </div>
    );
  }
  return (
    <ContextMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <ContextMenuTrigger asChild>{element}</ContextMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>{title}</TooltipContent>
      </Tooltip>
      {menu}
    </ContextMenu>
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
