import { Outlet, useLocation, useMatches, useNavigate, useParams } from "@tanstack/react-router";
import { useCallback, useEffect, useRef } from "react";
import { useUiStore } from "@/app/stores/ui";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { CardTypesDialog } from "@/features/card-types";
import { useCurrentWorld } from "@/features/world";
import { WorldSettingsDialog } from "@/features/world-settings";
import { usePageTransition } from "./navigation";
import { Toaster } from "./Toaster";
import { type ShellTab, TopBar } from "./TopBar";
import { useDocumentTabsSession } from "./tabs/useDocumentTabsSession";
import { useTabActions } from "./tabs/useTabActions";
import { useTabShortcuts } from "./tabs/useTabShortcuts";
import { useTabsFollowDocuments } from "./tabs/useTabsFollowDocuments";

export const SHELL_TABS = ["home", "world", "wiki", "quill"] as const satisfies readonly ShellTab[];

export function isShellTab(value: string): value is ShellTab {
  return (SHELL_TABS as readonly string[]).includes(value);
}

const TAB_ROUTES = {
  home: "/world/$worldId/home",
  world: "/world/$worldId/world",
  wiki: "/world/$worldId/wiki",
  quill: "/world/$worldId/quill",
} as const satisfies Record<ShellTab, string>;

/** A tab's home path. */
function tabPath(tab: ShellTab, worldId: string): string {
  return `/world/${worldId}/${tab}`;
}

/**
 * The side a tab's page comes from (Clément's decision, motion plan §8): from
 * the right when going to a later tab in the order Home, World, Wiki, Quill,
 * from the left when going back, from nowhere for a page outside the tabs.
 */
export function tabDirection(from: string | null, to: string | null): number {
  const before = SHELL_TABS.indexOf(from as ShellTab);
  const after = SHELL_TABS.indexOf(to as ShellTab);
  return before < 0 || after < 0 ? 0 : Math.sign(after - before);
}

/** "/world/<id>/<tab>/…" → the tab segment, if any. */
export function tabFromPath(pathname: string): ShellTab | undefined {
  const segment = pathname.split("/")[3];
  return segment !== undefined && isShellTab(segment) ? segment : undefined;
}

/**
 * Layout of an open world (ADR 0003): three-island top bar, then the active
 * tab's route. The tabs are driven by the URL, the document tabs too (ADR
 * 0021). Ctrl+K opens the search.
 */
export function WorldLayout() {
  const { worldId } = useParams({ from: "/world/$worldId" });
  const pathTab = useLocation({
    select: (location) => tabFromPath(location.pathname),
  });
  const pathname = useLocation({ select: (location) => location.pathname });
  const tab = pathTab ?? "home";
  const navigate = useNavigate();
  const cardTypesOpen = useUiStore((state) => state.cardTypesOpen);
  const setCardTypesOpen = useUiStore((state) => state.setCardTypesOpen);
  const { data: world } = useCurrentWorld();
  const requestSearch = useUiStore((state) => state.requestSearch);
  // The document tabs (ADR 0021): read when the world opens, kept with the URL.
  useDocumentTabsSession(worldId);
  const { showActive } = useTabActions();
  // Ctrl+W, Ctrl+Shift+T, Ctrl+Tab… on the document tabs, in World only.
  useTabShortcuts(pathTab === "world");
  // A document trashed or gone takes its tab with it.
  useTabsFollowDocuments();
  // Another tab: the page enters from its side. The tab follows the URL at
  // once; the page, from the matches the router has finished loading, so
  // the old page stays, untouched, until the new one is there.
  const page = useRef<HTMLDivElement>(null);
  const shownTab = useMatches({
    select: (matches) => tabFromPath(matches.at(-1)?.pathname ?? "") ?? "page",
  });
  usePageTransition(page, shownTab, {
    target: "page",
    direction: tabDirection,
  });

  // The global search: the World tab and its search field.
  const openSearch = useCallback(() => {
    if (pathTab !== "world") void navigate({ to: TAB_ROUTES.world, params: { worldId } });
    requestSearch();
  }, [pathTab, navigate, worldId, requestSearch]);

  // Ctrl+K, from anywhere in the world.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") return;
      if (event.altKey || event.shiftKey) return;
      event.preventDefault();
      openSearch();
    };
    // Capture: before an editor or a menu handles the keys itself.
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [openSearch]);

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => {
        if (!isShellTab(value)) return;
        // Back to World from another space: its active document tab (ADR 0021).
        if (value === "world") showActive();
        else void navigate({ to: TAB_ROUTES[value], params: { worldId } });
      }}
      className="flex h-full flex-col gap-2 p-2"
    >
      {/* The entry of the world: the bar, then the content, set down after the atlas. */}
      <div className="atlas-settle">
        <TopBar
          activeTab={tab}
          onSearch={openSearch}
          // A page under a tab (the media library under Home, a card or a map
          // under World) highlights that tab: a click on it must still lead back
          // to the tab's home. Only the tab's own home page is left as it is.
          onTabClick={(value) => {
            // Back to World from another space: its active document tab
            // (ADR 0021). From World itself, its home (#583).
            if (value === "world" && pathTab !== "world") showActive();
            else if (pathname !== tabPath(value, worldId))
              void navigate({ to: TAB_ROUTES[value], params: { worldId } });
          }}
        />
      </div>
      <TabsContent value={tab} className="atlas-settle min-h-0 flex-1 [--bz-settle-step:1.5]">
        <div ref={page} className="h-full">
          <Outlet />
        </div>
      </TabsContent>
      <CardTypesDialog open={cardTypesOpen} onOpenChange={setCardTypesOpen} />
      {world && <WorldSettingsDialog world={world} />}
      {/* One per world: switching worlds drops the notifications (and their undo). */}
      <Toaster key={worldId} />
    </Tabs>
  );
}
