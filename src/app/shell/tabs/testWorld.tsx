import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { clearMocks, mockConvertFileSrc, mockIPC } from "@tauri-apps/api/mocks";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { vi } from "vitest";
import { createAppRouter } from "@/app/router";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NO_TABS, type TabsState, useDocumentTabs } from "@/features/document-tabs";
import type {
  AppSettings,
  Card,
  DocumentKind,
  DocumentTabs,
  TreeDocument,
  WorldInfo,
} from "@/lib/bindings";
import { createQueryClient } from "@/lib/query";

/*
 * A world for the tests of the document tabs (ADR 0021): three cards, saved
 * tabs on two of them, and the commands the shell calls, mocked.
 */

export const WORLD: WorldInfo = {
  id: "demo",
  name: "Eldefleur",
  genre: "fantasy",
  tones: [],
  description: "",
  mainImage: null,
  mainImageFocus: { x: 50, y: 50 },
  theme: { kind: "default" },
  preferences: { entityDetection: true, autoMentionLinks: true, animateNewLinks: true },
  calendar: { eras: [], months: Array.from({ length: 12 }, () => ({ name: "", days: 30 })) },
  storageLimit: null,
  path: "C:\\Mondes\\Eldefleur",
  schemaVersion: 6,
  createdAt: "2026-09-29T10:00:00Z",
  lastOpenedAt: "2026-09-29T10:00:00Z",
};

const SETTINGS: AppSettings = {
  preferences: {
    language: "fr",
    theme: "system",
    transparencyEffects: true,
    radioVolume: 70,
    radioMode: "loop",
    worldRail: false,
    cornerRadius: 100,
    cardWidth: 896,
  },
  recentWorlds: [],
  defaultWorldsDir: null,
};

export function treeDocument(id: string, title: string, kind: DocumentKind = "card"): TreeDocument {
  return {
    id,
    kind,
    title,
    folderId: null,
    parentId: null,
    sortOrder: 0,
    pinnedOrder: null,
    createdAt: "2026-09-29T10:00:00Z",
    typeId: null,
    imageAssetId: null,
    wikiVisible: false,
  };
}

export const DOCUMENTS: TreeDocument[] = [
  treeDocument("aragorn", "Aragorn"),
  treeDocument("boromir", "Boromir"),
  treeDocument("gimli", "Gimli"),
];

function card(id: string): Card {
  const title = DOCUMENTS.find((document) => document.id === id)?.title ?? id;
  return {
    id,
    title,
    typeId: null,
    imageAssetId: null,
    imageFocus: { x: 50, y: 50 },
    aliases: [],
    createdAt: "2026-09-29T10:00:00Z",
    updatedAt: "2026-09-29T10:00:00Z",
    trashedAt: null,
  };
}

export const T1 = "00000000-0000-4000-8000-000000000001";
export const T2 = "00000000-0000-4000-8000-000000000002";

/** The tabs the world has saved, and every save since, as the Rust sees them. */
export const world: {
  saved: DocumentTabs;
  writes: DocumentTabs[];
  /** Commands of a test, answered before the shared ones (`undefined`: not handled). */
  extra: (command: string, args: Record<string, unknown>) => unknown;
} = { saved: { tabs: [], active: null }, writes: [], extra: () => undefined };

export function setUpWorld() {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  world.extra = () => undefined;
  world.saved = {
    tabs: [
      { id: T1, document: "aragorn" },
      { id: T2, document: "boromir" },
    ],
    active: T2,
  };
  world.writes = [];
  useDocumentTabs.setState({ ...NO_TABS, worldId: null, nextInNewTab: null });
  mockConvertFileSrc("windows");
  mockIPC((command, args) => {
    const handled = world.extra(command, (args ?? {}) as Record<string, unknown>);
    if (handled !== undefined) return handled;
    switch (command) {
      case "current_world":
        return WORLD;
      case "get_sidebar_state":
        return {};
      case "get_settings":
        return SETTINGS;
      case "document_tabs":
        return world.saved;
      case "set_document_tabs": {
        const tabs = (args as { tabs: DocumentTabs }).tabs;
        world.writes.push(tabs);
        return tabs;
      }
      case "document_tree":
        return { folders: [], documents: DOCUMENTS };
      case "get_card":
        return card((args as { id: string }).id);
      case "get_card_content":
        return "[]";
      case "list_cards":
        return DOCUMENTS.map((document) => card(document.id));
      case "list_assets":
      case "list_card_types":
      case "recent_documents":
      case "count_cards_by_type":
      case "card_properties":
      case "card_backlinks":
        return [];
      default:
        return null;
    }
  });
}

export function tearDownWorld() {
  cleanup();
  clearMocks();
  vi.restoreAllMocks();
}

export async function renderAt(path: string) {
  const queryClient = createQueryClient();
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: [path] }));
  await act(async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </QueryClientProvider>,
    );
    await router.load();
  });
  return router;
}

export const strip = () => screen.getByRole("tablist", { name: "Documents ouverts" });
export const tab = (name: string) => within(strip()).getByRole("tab", { name });
export const state = (): TabsState => {
  const { tabs, active } = useDocumentTabs.getState();
  return { tabs, active };
};
