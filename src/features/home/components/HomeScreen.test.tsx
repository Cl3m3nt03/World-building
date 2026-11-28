// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { clearMocks, mockConvertFileSrc, mockIPC } from "@tauri-apps/api/mocks";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createAppRouter } from "@/app/router";
import { useUiStore } from "@/app/stores/ui";
import { TooltipProvider } from "@/components/ui/tooltip";
import type {
  AppSettings,
  CardType,
  GraphData,
  RecentDocument,
  TypeCount,
  WorldInfo,
} from "@/lib/bindings";
import { createQueryClient } from "@/lib/query";

const WORLD: WorldInfo = {
  id: "demo",
  name: "Eldefleur",
  genre: "scienceFiction",
  tones: [],
  description: "",
  mainImage: null,
  mainImageFocus: { x: 50, y: 50 },
  theme: { kind: "default" },
  preferences: { entityDetection: true, autoMentionLinks: true, animateNewLinks: true },
  calendar: { eras: [], months: Array.from({ length: 12 }, () => ({ name: "", days: 30 })) },
  storageLimit: null,
  path: "C:\\Mondes\\Eldefleur",
  schemaVersion: 5,
  createdAt: "2026-09-26T10:00:00Z",
  lastOpenedAt: "2026-09-26T10:00:00Z",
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

function cardType(id: string, name: string, parentId: string | null = null): CardType {
  return {
    id,
    parentId,
    name,
    icon: "user",
    color: "blue",
    guidedTemplate: [],
    orientation: "portrait",
    canvasFormat: "standard",
    templateOnCreate: true,
    sortOrder: 0,
  };
}

const TYPES = [
  cardType("character", "Personnage"),
  cardType("place", "Lieu"),
  cardType("station", "Station", "place"),
  cardType("ship", "Vaisseau"),
];

let world: WorldInfo;
let recent: RecentDocument[];
let counts: TypeCount[];
let graph: GraphData;

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  mockConvertFileSrc("windows");
  useUiStore.setState({ worldSettings: null, cardTypesOpen: false });
  world = WORLD;
  recent = [];
  counts = [];
  graph = { nodes: [], edges: [] };
  mockIPC((command) => {
    switch (command) {
      case "current_world":
        return world;
      case "get_settings":
        return SETTINGS;
      case "list_assets":
        return [{ id: "a.png" }, { id: "b.mp3" }, { id: "c.png" }];
      case "list_card_types":
        return TYPES;
      case "graph_data":
        return graph;
      case "recent_documents":
        return recent;
      case "world_stats":
        return { words: 1234, documents: 5, connections: 1 };
      case "count_cards_by_type":
        return counts;
      case "list_cards":
        return [];
      default:
        return null;
    }
  });
});

afterEach(() => {
  cleanup();
  clearMocks();
  vi.restoreAllMocks();
});

async function renderHome() {
  const queryClient = createQueryClient();
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: [`/world/${world.id}/home`] }),
  );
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

function recentCard(id: string, title: string, typeId: string, minutesAgo: number): RecentDocument {
  return {
    id,
    kind: "card",
    title,
    openedAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
    imageAssetId: null,
    typeId,
  };
}

test("welcomes to the open world and sums it up", async () => {
  counts = [
    { typeId: "character", count: 2 },
    { typeId: "station", count: 1 },
    { typeId: "place", count: 1 },
  ];
  await renderHome();

  expect(await screen.findByRole("heading", { name: "Bienvenue dans Eldefleur" })).toBeTruthy();
  expect(screen.getByText("Science-fiction")).toBeTruthy();
  expect(await screen.findByText("3 fichiers")).toBeTruthy();
  expect(await screen.findByText("4 fiches")).toBeTruthy();
  // Subtypes count for their type; types without cards are left out.
  const byType = screen.getByRole("list", { name: "Fiches par type" });
  expect(Array.from(byType.querySelectorAll("li")).map((li) => li.textContent)).toEqual([
    "Personnage2",
    "Lieu2",
  ]);
  // No link between cards yet: the graph says how to make some.
  expect(await screen.findByText(/reliez-les par des mentions @/)).toBeTruthy();
  // The world in three figures.
  const figures = screen.getByRole("region", { name: "Le monde en chiffres" });
  expect(figures.textContent).toContain("mots");
  expect(figures.textContent).toContain("5documents");
  expect(figures.textContent).toContain("1connexion");
  expect(screen.getByText("Rien à cartographier pour le moment")).toBeTruthy();
});

test("with no card opened yet, invites to create the first one", async () => {
  await renderHome();

  expect(await screen.findByText("Commencez par créer votre première fiche :")).toBeTruthy();
  expect(screen.getByText("Les fiches que vous ouvrez apparaîtront ici.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Nouvelle fiche" })).toBeTruthy();
});

test("offers to resume the last card and lists the recent ones", async () => {
  recent = [
    recentCard("aria", "Aria", "character", 38),
    recentCard("orbit", "Station Orbitale", "station", 60 * 26),
    recentCard("nova", "Nova", "ship", 3),
  ];
  const router = await renderHome();

  const resume = await screen.findByRole("link", { name: "Reprendre Aria" });
  const list = screen.getByRole("list", { name: "Documents récents" });
  const items = Array.from(list.querySelectorAll("li")).map((li) => li.textContent);
  expect(items[0]).toMatch(/^Aria.*38\smin/);
  expect(items[1]).toMatch(/^Station Orbitale.*hier/);

  fireEvent.click(resume);
  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world/card/aria"));
});

test("the media library entry leads to the media library", async () => {
  const router = await renderHome();

  fireEvent.click(await screen.findByRole("link", { name: "Médiathèque" }));

  await vi.waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/media"));
});

test("world settings and the description prompt open the world settings", async () => {
  await renderHome();

  fireEvent.click(await screen.findByRole("button", { name: "Réglages du monde" }));
  expect(useUiStore.getState().worldSettings).toBe("general");
  expect(await screen.findByRole("dialog", { name: "Réglages du monde" })).toBeTruthy();

  // Close the real screen before the next click.
  act(() => useUiStore.setState({ worldSettings: null }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(screen.getByRole("button", { name: "Ajouter une description…" }));
  expect(useUiStore.getState().worldSettings).toBe("general");
});

test("types opens the card types screen; theme opens the theme settings", async () => {
  world = { ...WORLD, description: "Un monde de canaux." };
  await renderHome();

  fireEvent.click(await screen.findByRole("button", { name: "Thème" }));
  expect(useUiStore.getState().worldSettings).toBe("theme");
  act(() => useUiStore.setState({ worldSettings: null }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  expect(screen.getByText("Un monde de canaux.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Types" }));
  expect(useUiStore.getState().cardTypesOpen).toBe(true);
  expect(await screen.findByRole("dialog", { name: "Types de fiches" })).toBeTruthy();
});

test("shows the world's graph once cards are linked, with its search and filters", async () => {
  graph = {
    nodes: [
      { id: "arya", title: "Arya", typeId: "character", imageAssetId: null, aliases: [] },
      { id: "winterfell", title: "Winterfell", typeId: "place", imageAssetId: null, aliases: [] },
    ],
    edges: [{ source: "arya", target: "winterfell", weight: 1, reasons: [] }],
  };
  await renderHome();
  expect(
    await screen.findByRole("img", { name: "Graphe du monde : 2 fiches, 1 liens" }),
  ).toBeTruthy();
  const toolbar = screen.getByRole("toolbar", { name: "Outils du graphe" });
  expect(within(toolbar).getByRole("button", { name: "Rechercher dans le graphe" })).toBeTruthy();
  expect(within(toolbar).getByRole("button", { name: "Filtrer par type" })).toBeTruthy();
  // Home keeps nothing: no settings, no « Save as ».
  expect(within(toolbar).queryByRole("button", { name: "Réglages du graphe" })).toBeNull();
});
