import { useNavigate, useParams } from "@tanstack/react-router";
import { Search, X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useUiStore } from "@/app/stores/ui";
import { AppErrorMessage } from "@/components/AppErrorMessage";
import { Marked } from "@/components/Marked";
import { typeColor, typeIcon, useCardTypes } from "@/features/card-types";
import { openInNewTab, wantsNewTab } from "@/features/document-tabs";
import type { SearchHit } from "@/lib/bindings";
import { documentRoute } from "@/lib/documentRoute";
import { cn } from "@/lib/utils";
import { useSearch } from "../hooks/useSearch";

type Props = {
  /** What the sidebar shows while nothing is typed (pins and tree). */
  children: ReactNode;
  /** Buttons after the field (filters and sort). */
  actions?: ReactNode;
};

/**
 * The search field at the top of the sidebar (docs/features/02-organisation.md).
 * While something is typed, the results take the place of the pins and the
 * tree: name and alias matches, then content matches with an excerpt.
 * Arrows move, Enter opens, Escape clears; Ctrl+K comes here from anywhere.
 */
export function SidebarSearch({ children, actions }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { worldId } = useParams({ from: "/world/$worldId" });
  const types = useCardTypes();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const results = useSearch(query);
  const searching = query.trim() !== "";
  const hits = searching ? (results.data ?? []) : [];
  const activeIndex = Math.min(active, hits.length - 1);

  // Ctrl+K (WorldLayout): the field takes the focus, its text selected.
  const searchRequest = useUiStore((state) => state.searchRequest);
  useEffect(() => {
    if (searchRequest === 0) return;
    input.current?.focus();
    input.current?.select();
  }, [searchRequest]);

  /** Opens a result in the active tab, or in a new one (Ctrl, middle click; ADR 0021). */
  const open = (hit: SearchHit | undefined, newTab = false) => {
    if (!hit) return;
    if (newTab) openInNewTab(hit.id);
    void navigate(documentRoute(worldId, hit.kind, hit.id));
  };
  const optionId = (index: number) => `${listId}-${index}`;
  const names = hits.filter((hit) => hit.match.kind !== "content");
  const contents = hits.filter((hit) => hit.match.kind === "content");

  const option = (hit: SearchHit, index: number) => {
    const type = types.data?.find((candidate) => candidate.id === hit.typeId);
    const Icon = typeIcon(type?.icon ?? "shapes");
    return (
      // biome-ignore lint/a11y/useKeyWithClickEvents: the search field handles the keys (aria-activedescendant).
      <div
        key={hit.id}
        id={optionId(index)}
        role="option"
        tabIndex={-1}
        aria-selected={index === activeIndex}
        onMouseMove={() => setActive(index)}
        onClick={(event) => open(hit, wantsNewTab(event))}
        onAuxClick={(event) => {
          if (event.button === 1) open(hit, true);
        }}
        onMouseDown={(event) => {
          if (event.button === 1) event.preventDefault();
        }}
        className={cn(
          "flex cursor-default flex-col gap-0.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground",
          index === activeIndex && "bg-accent text-foreground",
        )}
      >
        <span className="flex items-center gap-1.5">
          <Icon
            aria-hidden
            className="size-4 shrink-0"
            style={{ color: typeColor(type?.color ?? "slate") }}
          />
          <span className="truncate">
            <Marked parts={hit.title} />
          </span>
        </span>
        {hit.match.kind === "alias" && (
          <span className="truncate pl-5.5 text-xs">
            {t("sidebar.search.alias")} <Marked parts={hit.match.alias} />
          </span>
        )}
        {hit.match.kind === "content" && (
          <span className="line-clamp-2 pl-5.5 text-xs">
            <Marked parts={hit.match.excerpt} />
          </span>
        )}
      </div>
    );
  };

  return (
    <>
      <div className="flex items-center gap-1 p-2 pb-1">
        <div className="relative min-w-0 flex-1">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <input
            ref={input}
            type="search"
            role="combobox"
            aria-label={t("sidebar.search.label")}
            aria-controls={listId}
            aria-expanded={searching}
            aria-autocomplete="list"
            aria-activedescendant={
              searching && activeIndex >= 0 ? optionId(activeIndex) : undefined
            }
            aria-keyshortcuts="Control+K"
            placeholder={t("sidebar.search.placeholder")}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") setActive(Math.min(activeIndex + 1, hits.length - 1));
              else if (event.key === "ArrowUp") setActive(Math.max(activeIndex - 1, 0));
              else if (event.key === "Enter")
                open(hits[activeIndex], event.ctrlKey || event.metaKey);
              else if (event.key === "Escape" && query !== "") setQuery("");
              else if (event.key === "Escape") event.currentTarget.blur();
              else return;
              event.preventDefault();
            }}
            className="h-8 w-full rounded-md border border-input bg-(--bz-field) pr-8 pl-8 text-sm shadow-(--bz-field-inset) outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/30 @[15rem]:pr-14 [&::-webkit-search-cancel-button]:hidden"
          />
          {/* The shortcut, when there is room for it and nothing is typed. */}
          {!searching && (
            <kbd
              aria-hidden
              className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 rounded-sm border border-border px-1 font-sans text-[0.6875rem] text-muted-foreground @[15rem]:block"
            >
              {t("shell.actions.searchKeys")}
            </kbd>
          )}
          {searching && (
            <button
              type="button"
              aria-label={t("sidebar.search.clear")}
              title={t("sidebar.search.clear")}
              onClick={() => {
                setQuery("");
                input.current?.focus();
              }}
              className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
        {actions}
      </div>
      {searching ? (
        <div
          id={listId}
          role="listbox"
          aria-label={t("sidebar.search.results")}
          className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2 pt-1"
        >
          {results.error && <AppErrorMessage error={results.error} />}
          {names.length > 0 && (
            // biome-ignore lint/a11y/useSemanticElements: a group of options in a listbox (ARIA), not a form fieldset.
            <div role="group" aria-label={t("sidebar.search.names")} className="flex flex-col">
              <div
                role="presentation"
                className="px-2 pb-1 text-xs font-medium text-muted-foreground"
              >
                {t("sidebar.search.names")}
              </div>
              {names.map((hit) => option(hit, hits.indexOf(hit)))}
            </div>
          )}
          {contents.length > 0 && (
            // biome-ignore lint/a11y/useSemanticElements: a group of options in a listbox (ARIA), not a form fieldset.
            <div role="group" aria-label={t("sidebar.search.contents")} className="flex flex-col">
              <div
                role="presentation"
                className="px-2 pb-1 text-xs font-medium text-muted-foreground"
              >
                {t("sidebar.search.contents")}
              </div>
              {contents.map((hit) => option(hit, hits.indexOf(hit)))}
            </div>
          )}
          {results.isSuccess && !results.isPlaceholderData && hits.length === 0 && (
            <p className="px-2 py-4 text-center text-xs text-muted-foreground">
              {t("sidebar.search.none", { query: query.trim() })}
            </p>
          )}
        </div>
      ) : (
        children
      )}
    </>
  );
}
