import { cn } from "cn";
import { Compass, Layers, Plus, X } from "lucide-react";
import {
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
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
import { type DocumentTab, useDocumentTabs } from "@/features/document-tabs";
import { documentVisual } from "@/features/sidebar";
import type { TreeDocument } from "@/lib/bindings";
import type { StripMode } from "./stripLayout";
import { useTabActions } from "./useTabActions";

type Visual = { title: string; icon: ReactNode };

/** A tab's name and icon, from its document (the icon in its card type's colour). */
function useTabVisual(documents: ReadonlyMap<string, TreeDocument>) {
  const { t } = useTranslation();
  const { data: types } = useCardTypes();
  return (tab: DocumentTab): Visual => {
    if (tab.document === null) {
      return { title: t("documentTabs.empty"), icon: <Compass aria-hidden className="size-4" /> };
    }
    const document = documents.get(tab.document);
    if (!document) {
      return {
        title: t("documentTabs.loading"),
        icon: <span aria-hidden className="size-4 rounded-sm bg-muted" />,
      };
    }
    const { Icon, color } = documentVisual(
      document.kind,
      types?.find((type) => type.id === document.typeId),
    );
    return {
      title: document.title,
      icon: <Icon aria-hidden className="size-4" style={color ? { color } : undefined} />,
    };
  };
}

type StripProps = {
  /** The strip's layout for its room (`useStripLayout`). */
  mode: StripMode;
  /** World is the space shown: only then is a tab marked active. */
  inWorld: boolean;
};

/**
 * The document tabs in the top bar (ADR 0021), right after the world island:
 * a glass island with the open documents of World and « + ». An ARIA tab
 * list with its own label (one tab stop, arrows to move, Enter or Space to
 * show, Delete to close). Visible in every space; outside World no tab is
 * marked active, and a click leads back to World on that document.
 */
export function DocumentTabStrip({ mode, inWorld }: StripProps) {
  const { t } = useTranslation();
  const tabs = useDocumentTabs((state) => state.tabs);
  const storedActive = useDocumentTabs((state) => state.active);
  const active = inWorld ? storedActive : null;
  const { activateTab, close, add, documents } = useTabActions();
  const visual = useTabVisual(documents);
  const list = useRef<HTMLDivElement>(null);
  // The tab that takes the focus when tabbing into the list (roving focus).
  const [focusId, setFocusId] = useState<string | null>(null);
  const stop =
    tabs.find((tab) => tab.id === focusId)?.id ??
    tabs.find((tab) => tab.id === active)?.id ??
    tabs[0]?.id;

  const focusTab = (id: string | undefined) => {
    if (!id) return;
    setFocusId(id);
    list.current?.querySelector<HTMLElement>(`[data-tab-id="${id}"]`)?.focus();
  };

  const closeTab = (id: string) => {
    const at = tabs.findIndex((tab) => tab.id === id);
    const hadFocus = list.current?.contains(document.activeElement) ?? false;
    close(id, { inWorld });
    // The focus stays in the strip, on the tab that took the closed one's place.
    if (hadFocus) {
      const next = tabs[at + 1] ?? tabs[at - 1];
      requestAnimationFrame(() => focusTab(next?.id));
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>, tab: DocumentTab) => {
    const at = tabs.findIndex((item) => item.id === tab.id);
    const move: Record<string, number | undefined> = {
      ArrowRight: (at + 1) % tabs.length,
      ArrowLeft: (at - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const target = move[event.key];
    if (target !== undefined && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      focusTab(tabs[target]?.id);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      activateTab(tab.id);
    } else if (event.key === "Delete") {
      event.preventDefault();
      closeTab(tab.id);
    }
  };

  // Scrolling, the active tab is always brought into view, again when the
  // strip changes width.
  useLayoutEffect(() => {
    const element = list.current;
    if (mode !== "scroll" || !active || !element) return;
    const reveal = () =>
      element
        .querySelector(`[data-tab-id="${active}"]`)
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(element);
    return () => observer.disconnect();
  }, [mode, active]);

  // The wheel scrolls the strip sideways.
  useEffect(() => {
    const element = list.current;
    if (!element || mode !== "scroll") return;
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY === 0 || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      event.preventDefault();
      element.scrollLeft += event.deltaY;
    };
    // The sides with tabs out of view fade out.
    const edges = () => {
      element.dataset.moreBefore = String(element.scrollLeft > 1);
      element.dataset.moreAfter = String(
        element.scrollLeft + element.clientWidth < element.scrollWidth - 1,
      );
    };
    edges();
    const observer = new ResizeObserver(edges);
    observer.observe(element);
    element.addEventListener("scroll", edges, { passive: true });
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", edges);
      element.removeEventListener("wheel", onWheel);
      delete element.dataset.moreBefore;
      delete element.dataset.moreAfter;
    };
  }, [mode]);

  const scrolling = mode === "scroll";
  const listed = mode === "scroll" || mode === "menu";

  return (
    <div
      data-tab-strip
      data-mode={mode}
      className="glass-veil flex h-10 min-w-0 shrink items-center gap-0.5 rounded-lg p-1"
    >
      {mode !== "menu" && tabs.length > 0 && (
        <div
          ref={list}
          role="tablist"
          aria-label={t("documentTabs.label")}
          aria-orientation="horizontal"
          className={cn(
            "flex min-w-0 items-center gap-0.5",
            scrolling &&
              "scroll-px-4 overflow-x-auto [--fade-after:currentColor] [--fade-before:currentColor] [scrollbar-width:none] data-[more-after=true]:[--fade-after:transparent] data-[more-before=true]:[--fade-before:transparent] [&::-webkit-scrollbar]:hidden",
            scrolling &&
              "[mask-image:linear-gradient(to_right,var(--fade-before),currentColor_1rem,currentColor_calc(100%-1rem),var(--fade-after))]",
          )}
        >
          {tabs.map((tab) => {
            const { title, icon } = visual(tab);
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
                  "transition-colors duration-(--bz-duration-fast) ease-atlas focus-visible:ring-3 focus-visible:ring-ring/50",
                  named ? "w-full min-w-0 pr-7 pl-2.5" : "w-8 shrink-0 justify-center",
                  isActive
                    ? "bg-secondary text-foreground shadow-(--bz-shadow-veil)"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                {icon}
                {named && <span className="min-w-0 flex-1 truncate">{title}</span>}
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
                      "group-hover/tab:opacity-100 group-focus-visible/tab:opacity-100 group-data-active/tab:opacity-100",
                    )}
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
            );
            return named ? (
              <div key={tab.id} role="presentation" className="flex w-48 min-w-28 shrink">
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
      {listed && (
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
            className="size-8 shrink-0 rounded-md"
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

/** « Tous les onglets »: every tab in a menu, the active one checked, each with its cross. */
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
              className="h-8 shrink-0 gap-1 rounded-md px-2 text-muted-foreground"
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
          const { title, icon } = visual(tab);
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
              {icon}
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
