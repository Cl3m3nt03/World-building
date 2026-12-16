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
  Card,
  CardType,
  GraphData,
  HomeLayout,
  ListedDocument,
  PropertyDefinition,
  RecentChapter,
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

function property(id: string, label: string, kind: "text" | "number"): PropertyDefinition {
  return {
    id,
    owner: { on: "type", typeId: "place" },
    label,
    kind,
    targetTypeIds: [],
    relationTypeId: null,
    options: [],
    multiple: false,
    appliesToExisting: true,
    sortOrder: 0,
    createdAt: "2026-01-01T00:00:00Z",
  };
}

const CLIMATE = property("climate", "Climat", "text");
const PEOPLE = property("people", "Habitants", "number");

function card(id: string, title: string, typeId: string, daysAgo: number, image = false): Card {
  const date = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
  return {
    id,
    title,
    typeId,
    imageAssetId: image ? `${id}.png` : null,
    imageFocus: { x: 10, y: 30 },
    aliases: [],
    createdAt: date,
    updatedAt: date,
    trashedAt: null,
  };
}

let world: WorldInfo;
let recent: RecentDocument[];
let counts: TypeCount[];
let graph: GraphData;
let homeLayout: HomeLayout | null;
let chapters: RecentChapter[];
/** The orders the documents were asked in. */
let documentSorts: string[];
let cards: Card[];
/** The property ids `card_property_values` was asked for. */
let askedProperties: string[][];
/** More properties on « Lieu » for a test. */
let extraProperties: PropertyDefinition[];
/** The orders the chapters were asked in. */
let chapterSorts: string[];
/** How many chapters were asked for. */
let chapterLimits: number[];
/** Every layout sent to `set_home_layout`. */
let savedLayouts: (HomeLayout | null)[];

beforeEach(() => {
  // jsdom has no pointer capture; the borders take it on pointerdown.
  HTMLElement.prototype.setPointerCapture ??= () => {};
  vi.spyOn(console, "warn").mockImplementation(() => {});
  mockConvertFileSrc("windows");
  useUiStore.setState({ worldSettings: null, cardTypesOpen: false });
  world = WORLD;
  recent = [];
  counts = [];
  graph = { nodes: [], edges: [] };
  homeLayout = null;
  savedLayouts = [];
  chapters = [];
  chapterSorts = [];
  chapterLimits = [];
  documentSorts = [];
  cards = [];
  askedProperties = [];
  extraProperties = [];
  mockIPC((command, payload) => {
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
      case "home_documents": {
        const { sort, limit } = payload as { sort: string; limit: number };
        documentSorts.push(sort);
        const listed: ListedDocument[] = recent.map((document, index) => ({
          ...document,
          imageFocus: { x: 50, y: 50 },
          createdAt: new Date(Date.now() - (index + 1) * 2 * 86_400_000).toISOString(),
          updatedAt: new Date(Date.now() - (index + 1) * 3_600_000).toISOString(),
        }));
        if (sort === "oldest") listed.reverse();
        return listed.slice(0, limit);
      }
      case "world_stats":
        return { words: 1234, documents: 5, connections: 1 };
      case "count_cards_by_type":
        return counts;
      case "list_cards":
        return cards;
      case "list_type_properties": {
        const { typeId } = payload as { typeId: string };
        return typeId === "place" ? [CLIMATE, PEOPLE, ...extraProperties] : [];
      }
      case "card_property_values": {
        const { cardIds, propertyIds } = payload as { cardIds: string[]; propertyIds: string[] };
        askedProperties.push(propertyIds);
        return cardIds.map((cardId) => ({
          cardId,
          properties: propertyIds.flatMap((id) => {
            const definition = [CLIMATE, PEOPLE].find((candidate) => candidate.id === id);
            if (!definition) return [];
            return [
              {
                definition,
                value:
                  id === "climate"
                    ? { kind: "text", value: cardId === "ys" ? "Brumeux" : "" }
                    : { kind: "number", value: 1200 },
              },
            ];
          }),
        }));
      }
      case "recent_chapters": {
        const { sort, limit } = payload as { sort: string; limit: number };
        chapterSorts.push(sort);
        chapterLimits.push(limit);
        return chapters.slice(0, limit);
      }
      case "get_home_layout":
        return homeLayout;
      case "set_home_layout": {
        const { layout } = payload as { layout: HomeLayout | null };
        savedLayouts.push(layout);
        return layout;
      }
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

/**
 * Enters the layout mode and waits for the focus to reach « Terminé »: a menu
 * opened before would lose the focus to it, and close.
 */
async function editLayout() {
  fireEvent.click(await screen.findByRole("button", { name: "Modifier l'accueil" }));
  const done = await screen.findByRole("button", { name: "Terminé" });
  await waitFor(() => expect(document.activeElement).toBe(done));
}

async function openMenu(trigger: HTMLElement) {
  await act(async () => {
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Enter" });
  });
}

/** « Propriétés montrées… » in the open menu of a « Fiches d'un type » block (slow CI: a longer wait). */
function propertiesItem() {
  return screen.findByRole("menuitem", { name: "Propriétés montrées…" }, { timeout: 5000 });
}

/** « Annuler » in the notification that says `message`. */
async function undoIn(message: string) {
  const notification = (await screen.findByText(message)).closest("li") as HTMLElement;
  return within(notification).getByRole("button", { name: "Annuler" });
}

/** The ids of each line of a layout. */
const lines = (layout: HomeLayout | null | undefined) =>
  layout?.lines.map((line) => line.blocks.map((block) => `${block.id}:${block.span}`).join(" "));

test("a world never laid out opens on the Home of before; a saved layout is followed", async () => {
  await renderHome();
  const regions = () =>
    screen
      .getAllByRole("region")
      .map(
        (region) =>
          region.getAttribute("aria-labelledby") && region.querySelector("h2")?.textContent,
      )
      .filter(Boolean);
  await screen.findByRole("region", { name: "Gérer" });
  expect(regions()).toEqual(["Aperçu du graphe", "Gérer", "Documents récents"]);
  cleanup();

  homeLayout = { lines: [{ blocks: [{ id: "r", kind: "recent", span: 6 }] }] };
  await renderHome();
  await screen.findByRole("region", { name: "Documents récents" });
  expect(regions()).toEqual(["Documents récents"]);
  // Out of the layout mode, nothing to drag.
  expect(screen.queryByRole("button", { name: /Déplacer le bloc/ })).toBeNull();
});

test("the layout mode moves a block from its menu, and « Terminé » leaves it", async () => {
  await renderHome();
  const edit = await screen.findByRole("button", { name: "Modifier l'accueil" });
  fireEvent.click(edit);
  const done = await screen.findByRole("button", { name: "Terminé" });
  await waitFor(() => expect(document.activeElement).toBe(done));
  // The blocks are shown, not used, while the layout changes.
  expect(screen.getByRole("link", { name: "Médiathèque" }).closest("[inert]")).toBeTruthy();

  await openMenu(screen.getByRole("button", { name: "Disposition du bloc « Gérer »" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Sortir de la ligne" }));
  await waitFor(() =>
    expect(lines(savedLayouts.at(-1))).toEqual(["graph:9", "manage:3", "recent:9"]),
  );

  fireEvent.click(done);
  expect(await screen.findByRole("button", { name: "Modifier l'accueil" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Disposition du bloc « Gérer »" })).toBeNull();
  expect(screen.getByRole("link", { name: "Médiathèque" }).closest("[inert]")).toBeNull();
});

test("in the layout mode, the whole header carries a block; the keyboard still goes through the handle (#657)", async () => {
  await renderHome();
  const header = () => document.querySelector('[data-home-header="manage"]') as HTMLElement;
  // Out of the layout mode, a header is only a title.
  expect(header().className).not.toContain("cursor-grab");
  fireEvent.click(await screen.findByRole("button", { name: "Modifier l'accueil" }));
  const done = await screen.findByRole("button", { name: "Terminé" });
  await waitFor(() => expect(document.activeElement).toBe(done));
  expect(header().className).toContain("cursor-grab");

  // Space on the handle picks the block up, Escape puts it back.
  const live = () => document.querySelector("[id^=DndLiveRegion]")?.textContent ?? "";
  const press = async (code: "Space" | "Escape") =>
    act(async () => {
      fireEvent.keyDown(document.activeElement ?? document.body, {
        code,
        key: code === "Space" ? " " : code,
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  const handle = screen.getByRole("button", { name: /^Déplacer le bloc « Gérer »/ });
  act(() => handle.focus());
  await press("Space");
  await waitFor(() => expect(handle.getAttribute("aria-pressed")).toBe("true"));
  expect(live()).toMatch(/^Gérer /);
  await press("Escape");
  await waitFor(() => expect(handle.getAttribute("aria-pressed")).not.toBe("true"));
});

/**
 * jsdom has no layout: gives the blocks and the free place the boxes of the
 * Home of before (the graph and « Gérer » on a line, the recent documents
 * under the graph, the free place under « Gérer »).
 */
function layOut() {
  const boxes: Record<string, [number, number, number, number]> = {
    graph: [0, 0, 900, 300],
    manage: [920, 0, 300, 300],
    recent: [0, 320, 900, 300],
  };
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    // The label of the carried block: dnd-kit places its parent over the block.
    const { position, left, top, width: w, height: h } = (this.parentElement ?? this).style;
    if (position === "fixed" && left !== "")
      return DOMRect.fromRect({
        x: Number.parseFloat(left),
        y: Number.parseFloat(top),
        width: Number.parseFloat(w),
        height: Number.parseFloat(h),
      });
    const id = this.dataset.homeBlock;
    const free = this.classList.contains("border-dashed") && this.closest("[data-home-line='1']");
    const [x, y, width, height] = (id && boxes[id]) ||
      (free && [920, 320, 300, 300]) || [0, 0, 0, 0];
    return DOMRect.fromRect({ x, y, width, height });
  });
}

const pressKey = (code: string) =>
  fireEvent.keyDown(document.activeElement ?? document.body, {
    code,
    key: code === "Space" ? " " : code,
  });
/** Lets dnd-kit's timers run: it listens to the keys from one. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

/** The layout mode, the handle of « Gérer » focused. */
async function focusManageHandle() {
  await renderHome();
  await editLayout();
  layOut();
  const handle = screen.getByRole("button", { name: /^Déplacer le bloc « Gérer »/ });
  act(() => handle.focus());
  return handle;
}

test("a block carried with the keyboard is dropped where the arrow led, the drop pressed at once (#699)", async () => {
  const handle = await focusManageHandle();
  pressKey("Space");
  await settle();
  expect(handle.getAttribute("aria-pressed")).toBe("true");

  // In one go: dnd-kit has not reported the target when the drag ends.
  act(() => {
    pressKey("ArrowDown");
    pressKey("Space");
  });
  await waitFor(() => expect(lines(savedLayouts.at(-1))).toEqual(["graph:9", "recent:9 manage:3"]));
  expect(handle.getAttribute("aria-pressed")).not.toBe("true");
});

test("an arrow pressed right after picking a block up is not lost (#699)", async () => {
  const handle = await focusManageHandle();
  // No time between the keys: dnd-kit does not listen to them yet.
  pressKey("Space");
  pressKey("ArrowDown");
  pressKey("Space");
  await settle();
  await waitFor(() => expect(lines(savedLayouts.at(-1))).toEqual(["graph:9", "recent:9 manage:3"]));
  expect(handle.getAttribute("aria-pressed")).not.toBe("true");

  // Nothing listens once it is dropped: the keys are the page's again.
  expect(pressKey("ArrowDown")).toBe(true);
});

test("Escape pressed right after picking a block up puts it back (#699)", async () => {
  const handle = await focusManageHandle();
  pressKey("Space");
  pressKey("ArrowDown");
  pressKey("Escape");
  await settle();
  expect(handle.getAttribute("aria-pressed")).not.toBe("true");
  await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
  expect(savedLayouts).toEqual([]);
});

test("the border of a block sets its width with the arrow keys", async () => {
  await renderHome();
  await editLayout();
  const border = await screen.findByRole("separator", {
    name: "Largeur du bloc « Documents récents »",
  });
  expect(border.getAttribute("aria-valuenow")).toBe("9");
  expect(border.getAttribute("aria-valuemax")).toBe("12");
  fireEvent.keyDown(border, { key: "ArrowLeft" });
  fireEvent.keyDown(border, { key: "ArrowLeft" });
  await waitFor(() =>
    expect(
      screen
        .getByRole("separator", { name: "Largeur du bloc « Documents récents »" })
        .getAttribute("aria-valuetext"),
    ).toBe("7 douzièmes de la ligne"),
  );
  await waitFor(() => expect(lines(savedLayouts.at(-1))).toEqual(["graph:9 manage:3", "recent:7"]));
  // Between two blocks, the border shares their width.
  const graph = screen.getByRole("separator", { name: "Largeur du bloc « Aperçu du graphe »" });
  fireEvent.keyDown(graph, { key: "Home" });
  await waitFor(() => expect(lines(savedLayouts.at(-1))).toEqual(["graph:3 manage:9", "recent:7"]));
});

test.each([
  ["width", "Largeur du bloc « Aperçu du graphe »", "ArrowLeft", 0, { kind: "graph", span: 8 }],
  ["height", "Hauteur du bloc « Gérer »", "End", 1, { kind: "manage", rows: 30 }],
])(
  "the %s border pressed with the mouse takes the focus, so the keys then work on it (#634)",
  async (_, name, key, column, saved) => {
    await renderHome();
    await editLayout();
    const border = screen.getByRole("separator", { name });
    fireEvent.pointerDown(border, { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
    expect(document.activeElement).toBe(border);
    fireEvent.pointerUp(border, { pointerId: 1 });
    fireEvent.keyDown(document.activeElement as HTMLElement, { key });
    await waitFor(() => expect(savedLayouts.at(-1)?.lines[0]?.blocks[column]).toMatchObject(saved));
  },
);

test("the border under a block sets its height in rows, and Delete gives it back its content's (#658)", async () => {
  await renderHome();
  await editLayout();
  const border = () => screen.getByRole("separator", { name: "Hauteur du bloc « Gérer »" });
  // Following its content at first.
  expect(border().getAttribute("aria-valuetext")).toBe("Hauteur de son contenu");
  fireEvent.keyDown(border(), { key: "End" });
  await waitFor(() => expect(border().getAttribute("aria-valuetext")).toBe("30 rangées"));
  expect(screen.getByRole("region", { name: "Gérer" }).style.height).toBe("75rem");
  fireEvent.keyDown(border(), { key: "ArrowUp" });
  await waitFor(() =>
    expect(savedLayouts.at(-1)?.lines[0]?.blocks[1]).toMatchObject({ kind: "manage", rows: 29 }),
  );
  // « Hauteur automatique » in the block's menu, or Delete on the border.
  fireEvent.keyDown(border(), { key: "Delete" });
  await waitFor(() => expect(savedLayouts.at(-1)?.lines[0]?.blocks[1]).not.toHaveProperty("rows"));
  expect(screen.getByRole("region", { name: "Gérer" }).style.height).toBe("");
  await openMenu(screen.getByRole("button", { name: "Disposition du bloc « Gérer »" }));
  expect(
    (await screen.findByRole("menuitem", { name: "Hauteur automatique" })).getAttribute(
      "aria-disabled",
    ),
  ).toBe("true");
});

test("a removed block comes back with « Annuler », and in a free place with « + »", async () => {
  await renderHome();
  await editLayout();
  // The free place at the right of the recent documents offers « + ».
  expect(screen.getAllByRole("button", { name: "Ajouter un bloc ici" })).toHaveLength(1);

  await openMenu(screen.getByRole("button", { name: "Disposition du bloc « Gérer »" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Retirer le bloc" }));
  await waitFor(() => expect(screen.queryByRole("region", { name: "Gérer" })).toBeNull());
  await waitFor(() => expect(lines(savedLayouts.at(-1))).toEqual(["graph:9", "recent:9"]));
  // The block is gone: the focus goes to « Ajouter un bloc ».
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ajouter un bloc" })),
  );

  fireEvent.click(await undoIn("Bloc « Gérer » retiré de l'accueil."));
  expect(await screen.findByRole("region", { name: "Gérer" })).toBeTruthy();
  await waitFor(() => expect(lines(savedLayouts.at(-1))).toEqual(["graph:9 manage:3", "recent:9"]));

  // Removed again, then added at the free place of the recent documents' line.
  await openMenu(screen.getByRole("button", { name: "Disposition du bloc « Gérer »" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Retirer le bloc" }));
  await waitFor(() => expect(screen.queryByRole("region", { name: "Gérer" })).toBeNull());
  const here = screen.getAllByRole("button", { name: "Ajouter un bloc ici" });
  await openMenu(here.at(-1) as HTMLElement);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Gérer" }));
  // The new block takes the focus on its handle.
  await waitFor(() =>
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      "Déplacer le bloc « Gérer » (Espace, puis flèches)",
    ),
  );
  await waitFor(() => {
    const [first, second] = lines(savedLayouts.at(-1)) ?? [];
    expect(first).toBe("graph:9");
    expect(second).toMatch(/^recent:9 [\w-]+:3$/);
  });
});

test("« Rétablir la disposition » goes back to the default one, with « Annuler »", async () => {
  homeLayout = { lines: [{ blocks: [{ id: "r", kind: "recent", span: 6 }] }] };
  await renderHome();
  await editLayout();
  fireEvent.click(screen.getByRole("button", { name: "Rétablir la disposition" }));

  expect(await screen.findByRole("region", { name: "Gérer" })).toBeTruthy();
  await waitFor(() => expect(savedLayouts.at(-1)).toBeNull());
  expect(
    screen.getByRole("button", { name: "Rétablir la disposition" }).hasAttribute("disabled"),
  ).toBe(true);

  fireEvent.click(await undoIn("Disposition de l'accueil rétablie."));
  await waitFor(() => expect(screen.queryByRole("region", { name: "Gérer" })).toBeNull());
  await waitFor(() => expect(lines(savedLayouts.at(-1))).toEqual(["r:6"]));
});

function chapter(id: string, title: string, story: string, header: string | null): RecentChapter {
  return {
    id,
    storyId: `s-${story}`,
    storyTitle: story,
    title,
    headerAssetId: header,
    headerFocus: { x: 20, y: 80 },
    coverAssetId: "cover.png",
    wordCount: 120,
    createdAt: new Date(Date.now() - 86_400_000 * 3).toISOString(),
    updatedAt: new Date(Date.now() - 3_600_000).toISOString(),
  };
}

test("« Derniers chapitres » shows the chapters written last, and opens one in Quill", async () => {
  chapters = [
    chapter("c1", "Le gué", "Les Brumes", "header.png"),
    chapter("c2", "L'exil", "Les Brumes", null),
  ];
  homeLayout = {
    lines: [{ blocks: [{ id: "ch", kind: "chapters", span: 12 }] }],
  };
  const router = await renderHome();

  const list = await screen.findByRole("list", { name: "Derniers chapitres" });
  await waitFor(() => expect(list.querySelectorAll("li")).toHaveLength(2));
  expect(chapterSorts.at(-1)).toBe("updated");
  // Its header, cropped at its focal point; without one, its book's cover.
  const images = Array.from(list.querySelectorAll("img"));
  expect(images[0]?.getAttribute("src")).toContain("header.png");
  expect(images[0]?.style.objectPosition).toBe("20% 80%");
  expect(images[1]?.getAttribute("src")).toContain("cover.png");
  expect(list.textContent).toContain("Les Brumes");
  expect(list.textContent).toMatch(/écrit il y a 1\sh/);

  fireEvent.click(within(list).getByRole("link", { name: "Le gué, dans Les Brumes" }));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/world/demo/quill/story/s-Les Brumes/chapter/c1"),
  );
});

test("without a chapter, the block says where to write one", async () => {
  homeLayout = { lines: [{ blocks: [{ id: "ch", kind: "chapters", span: 12 }] }] };
  await renderHome();
  expect(
    await screen.findByText(/Les chapitres que vous écrivez dans Quill apparaîtront ici/),
  ).toBeTruthy();
  expect(screen.getByRole("link", { name: "Ouvrir Quill" })).toBeTruthy();
});

test("a list block is added at a free place, and its order and count are chosen from its menu", async () => {
  chapters = [chapter("c1", "Le gué", "Les Brumes", null)];
  await renderHome();
  await editLayout();
  await openMenu(screen.getByRole("button", { name: "Ajouter un bloc ici" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Derniers chapitres" }));
  expect(await screen.findByRole("region", { name: "Derniers chapitres" })).toBeTruthy();
  await waitFor(() => {
    const [, second] = lines(savedLayouts.at(-1)) ?? [];
    expect(second).toMatch(/^recent:9 [\w-]+:3$/);
  });

  await openMenu(
    screen.getByRole("button", { name: "Disposition du bloc « Derniers chapitres »" }),
  );
  await act(async () => {
    fireEvent.keyDown(await screen.findByRole("menuitem", { name: "Trier par" }), {
      key: "ArrowRight",
    });
  });
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "Plus anciens" }));
  await waitFor(() => expect(chapterSorts.at(-1)).toBe("oldest"));
  await waitFor(() =>
    expect(savedLayouts.at(-1)?.lines[1]?.blocks[1]).toMatchObject({
      kind: "chapters",
      sort: "oldest",
    }),
  );
  // Its title says the order, which is not its kind's own.
  expect(screen.getByRole("region", { name: "Derniers chapitres" }).textContent).toContain(
    "· Plus anciens",
  );
  // Created, not written: the date says so.
  expect(await screen.findByText(/créé il y a 3\sj/)).toBeTruthy();
});

test("in the layout mode, each list block shows how many items it shows, and changes it (#659)", async () => {
  chapters = [chapter("c1", "Le gué", "Les Brumes", null)];
  homeLayout = {
    lines: [
      {
        blocks: [
          { id: "c", kind: "chapters", span: 6 },
          { id: "manage", kind: "manage", span: 3 },
        ],
      },
      { blocks: [{ id: "recent", kind: "recent", span: 9 }] },
    ],
  };
  await renderHome();
  await screen.findByRole("region", { name: "Derniers chapitres" });
  // Out of the layout mode, no control.
  expect(screen.queryByRole("button", { name: /^Nombre affiché/ })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Modifier l'accueil" }));
  const done = await screen.findByRole("button", { name: "Terminé" });
  await waitFor(() => expect(document.activeElement).toBe(done));
  // On each list block, not on « Gérer ».
  expect(
    screen
      .getAllByRole("button", { name: /^Nombre affiché/ })
      .map((b) => b.getAttribute("aria-label")),
  ).toEqual([
    "Nombre affiché dans « Derniers chapitres » : 6",
    "Nombre affiché dans « Documents récents » : 8",
  ]);
  const control = screen.getByRole("button", {
    name: "Nombre affiché dans « Derniers chapitres » : 6",
  });
  expect(control.textContent).toBe("6");
  await openMenu(control);
  expect(screen.getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual([
    "3 éléments",
    "4 éléments",
    "6 éléments",
    "8 éléments",
    "12 éléments",
  ]);
  fireEvent.click(screen.getByRole("menuitemradio", { name: "3 éléments" }));
  await waitFor(() => expect(chapterLimits.at(-1)).toBe(3));
  await waitFor(() =>
    expect(savedLayouts.at(-1)?.lines[0]?.blocks[0]).toMatchObject({ kind: "chapters", count: 3 }),
  );
  expect(
    await screen.findByRole("button", { name: "Nombre affiché dans « Derniers chapitres » : 3" }),
  ).toBeTruthy();
});

test("« Fiches d'un type » shows the cards of a type and its subtypes, with the chosen properties", async () => {
  cards = [
    card("ys", "Ys", "place", 3, true),
    card("orbit", "Orbite", "station", 1),
    card("aria", "Aria", "character", 2),
    card("brume", "Brumevent", "place", 5),
  ];
  homeLayout = {
    lines: [
      {
        blocks: [
          {
            id: "t",
            kind: "typeCards",
            span: 12,
            typeId: "place",
            properties: ["climate", "people"],
            count: 2,
          },
        ],
      },
    ],
  };
  const router = await renderHome();

  // Its title is the type's name; by name, A to Z, two of the three.
  const region = await screen.findByRole("region", { name: "Lieu" });
  const list = within(region).getByRole("list", { name: "Lieu" });
  await waitFor(() =>
    expect(
      Array.from(list.querySelectorAll("li")).map(
        (li) => li.querySelector(".font-heading")?.textContent,
      ),
    ).toEqual(["Brumevent", "Orbite"]),
  );
  expect(region.textContent).toContain("2 fiches sur 3");
  // Empty values are left out.
  await waitFor(() => expect(list.textContent).toContain("Habitants : 1 200"));
  expect(list.textContent).not.toContain("Climat");
  expect(askedProperties.at(-1)).toEqual(["climate", "people"]);

  fireEvent.click(within(list).getByRole("link", { name: /Orbite/ }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world/card/orbit"));
});

test("a type's cards keep their image at its focal point, and say when the type is gone", async () => {
  cards = [card("ys", "Ys", "place", 3, true)];
  homeLayout = {
    lines: [
      {
        blocks: [{ id: "t", kind: "typeCards", span: 6, typeId: "place", properties: ["climate"] }],
      },
      { blocks: [{ id: "u", kind: "typeCards", span: 6, typeId: "vanished" }] },
    ],
  };
  await renderHome();
  const region = await screen.findByRole("region", { name: "Lieu" });
  await waitFor(() => expect(region.querySelector("img")).toBeTruthy());
  expect((region.querySelector("img") as HTMLImageElement).style.objectPosition).toBe("10% 30%");
  await waitFor(() => expect(region.textContent).toContain("Climat : Brumeux"));
  expect(screen.getByRole("region", { name: "Fiches d'un type" }).textContent).toContain(
    "Le type de ce bloc n'existe plus",
  );
});

test("a « Fiches d'un type » block is added with its type, and its properties are ticked in a dialog", async () => {
  cards = [card("ys", "Ys", "place", 3)];
  await renderHome();
  await editLayout();
  await openMenu(screen.getByRole("button", { name: "Ajouter un bloc" }));
  await act(async () => {
    fireEvent.keyDown(await screen.findByRole("menuitem", { name: "Fiches d'un type" }), {
      key: "ArrowRight",
    });
  });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Station" }));
  expect(await screen.findByRole("region", { name: "Station" })).toBeTruthy();
  // A subtype has no card yet: the block says so.
  expect(await screen.findByText("Aucune fiche « Station » pour l'instant.")).toBeTruthy();
  // The new block's handle takes the focus a frame later, which would close a menu opened before.
  await waitFor(() => expect(document.activeElement?.hasAttribute("data-home-handle")).toBe(true));

  await openMenu(screen.getByRole("button", { name: "Disposition du bloc « Station »" }));
  await act(async () => {
    fireEvent.keyDown(await screen.findByRole("menuitem", { name: "Type" }), { key: "ArrowRight" });
  });
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "Lieu" }));
  expect(await screen.findByRole("region", { name: "Lieu" })).toBeTruthy();

  // « Propriétés montrées… » opens a dialog: a checklist, focus on its first box.
  await openMenu(screen.getByRole("button", { name: "Disposition du bloc « Lieu »" }));
  fireEvent.click(await propertiesItem());
  const dialog = await screen.findByRole("dialog", { name: "Propriétés montrées : Lieu" });
  await waitFor(() =>
    expect(document.activeElement).toBe(within(dialog).getByRole("checkbox", { name: "Climat" })),
  );
  expect(dialog.textContent).toContain("0 / 4 cochées");
  // Ticked in this order, shown in this order.
  fireEvent.click(within(dialog).getByRole("checkbox", { name: "Habitants" }));
  fireEvent.click(within(dialog).getByRole("checkbox", { name: "Climat" }));
  expect(dialog.textContent).toContain("2 / 4 cochées");
  // « Annuler » keeps the block as it was.
  fireEvent.click(within(dialog).getByRole("button", { name: "Annuler" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(savedLayouts.at(-1)?.lines.at(-1)?.blocks[0]?.properties ?? []).toEqual([]);
  // The focus is back on the block's menu.
  await waitFor(() =>
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Disposition du bloc « Lieu »"),
  );

  await openMenu(screen.getByRole("button", { name: "Disposition du bloc « Lieu »" }));
  fireEvent.click(await propertiesItem());
  const again = await screen.findByRole("dialog", { name: "Propriétés montrées : Lieu" });
  fireEvent.click(within(again).getByRole("checkbox", { name: "Habitants" }));
  fireEvent.click(within(again).getByRole("checkbox", { name: "Climat" }));
  fireEvent.click(within(again).getByRole("button", { name: "Terminé" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() =>
    expect(savedLayouts.at(-1)?.lines.at(-1)?.blocks[0]).toMatchObject({
      kind: "typeCards",
      typeId: "place",
      properties: ["people", "climate"],
    }),
  );
});

test("the recent documents can be listed by change or creation, chosen from the block's menu", async () => {
  recent = [
    recentCard("aria", "Aria", "character", 38),
    recentCard("orbit", "Station Orbitale", "station", 60 * 26),
  ];
  await renderHome();
  const list = await screen.findByRole("list", { name: "Documents récents" });
  await waitFor(() => expect(list.querySelectorAll("li")).toHaveLength(2));
  // By default: opened last first, as before.
  expect(documentSorts.at(-1)).toBe("opened");
  expect(screen.getByRole("region", { name: "Documents récents" }).textContent).not.toContain("·");

  await editLayout();
  await openMenu(screen.getByRole("button", { name: "Disposition du bloc « Documents récents »" }));
  await act(async () => {
    fireEvent.keyDown(await screen.findByRole("menuitem", { name: "Trier par" }), {
      key: "ArrowRight",
    });
  });
  expect(screen.getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual([
    "Derniers ouverts",
    "Derniers modifiés",
    "Plus récents",
    "Plus anciens",
  ]);
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Plus anciens" }));
  await waitFor(() => expect(documentSorts.at(-1)).toBe("oldest"));
  await waitFor(() =>
    expect(
      Array.from(
        screen.getByRole("list", { name: "Documents récents" }).querySelectorAll("li"),
      ).map((li) => li.textContent),
    ).toEqual([
      expect.stringMatching(/^Station Orbitale.*créé il y a 4\sj/),
      expect.stringMatching(/^Aria.*créé avant-hier/),
    ]),
  );
  await waitFor(() =>
    expect(savedLayouts.at(-1)?.lines[1]?.blocks[0]).toMatchObject({
      kind: "recent",
      sort: "oldest",
    }),
  );
  // « Reprendre » is still the document opened last.
  expect(screen.getByRole("link", { name: "Reprendre Aria" })).toBeTruthy();
});

test("the properties dialog stops at four", async () => {
  const many = ["a", "b", "c", "d", "e"].map((id) => property(id, `P${id}`, "text"));
  extraProperties = many;
  homeLayout = {
    lines: [
      { blocks: [{ id: "t", kind: "typeCards", span: 12, typeId: "place", properties: [] }] },
    ],
  };
  await renderHome();
  await editLayout();
  await openMenu(screen.getByRole("button", { name: "Disposition du bloc « Lieu »" }));
  fireEvent.click(await propertiesItem());
  const dialog = await screen.findByRole("dialog", { name: "Propriétés montrées : Lieu" });
  for (const id of ["a", "b", "c", "d"])
    fireEvent.click(within(dialog).getByRole("checkbox", { name: `P${id}` }));
  expect(dialog.textContent).toContain("4 / 4 cochées");
  const fifth = within(dialog).getByRole("checkbox", { name: "Pe" }) as HTMLInputElement;
  expect(fifth.disabled).toBe(true);
  // Unticking one frees a place.
  fireEvent.click(within(dialog).getByRole("checkbox", { name: "Pb" }));
  expect(fifth.disabled).toBe(false);
  // Closed here: its focus going back to the block's menu must not reach the next test.
  fireEvent.click(within(dialog).getByRole("button", { name: "Annuler" }));
  await waitFor(() =>
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Disposition du bloc « Lieu »"),
  );
});

test("a property deleted since it was chosen is not counted in the properties dialog", async () => {
  homeLayout = {
    lines: [
      {
        blocks: [
          {
            id: "t",
            kind: "typeCards",
            span: 12,
            typeId: "place",
            properties: ["gone", "climate"],
          },
        ],
      },
    ],
  };
  await renderHome();
  await editLayout();
  await openMenu(screen.getByRole("button", { name: "Disposition du bloc « Lieu »" }));
  fireEvent.click(await propertiesItem());
  const dialog = await screen.findByRole("dialog", { name: "Propriétés montrées : Lieu" });
  await waitFor(() => expect(dialog.textContent).toContain("1 / 4 cochées"));
  fireEvent.click(within(dialog).getByRole("button", { name: "Terminé" }));
  await waitFor(() =>
    expect(savedLayouts.at(-1)?.lines[0]?.blocks[0]?.properties).toEqual(["climate"]),
  );
});
