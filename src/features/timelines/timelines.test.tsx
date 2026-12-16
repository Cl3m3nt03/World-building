// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { clearMocks, mockConvertFileSrc, mockIPC } from "@tauri-apps/api/mocks";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createAppRouter } from "@/app/router";
import { TooltipProvider } from "@/components/ui/tooltip";
import type {
  Card,
  DocumentTree,
  Timeline,
  TimelineBounds,
  TimelineItem,
  TimelineLink,
  WorldInfo,
} from "@/lib/bindings";
import { dragCard, dropCard } from "@/lib/cardDrop";
import { flushPendingSaves } from "@/lib/pendingSaves";
import { createQueryClient } from "@/lib/query";

const YEAR = 360;

const WORLD = {
  id: "demo",
  name: "Westeros",
  path: "C:/Worlds/Westeros",
  genre: "fantasy",
  tones: [],
  description: "",
  mainImage: null,
  mainImageFocus: { x: 50, y: 50 },
  theme: { kind: "default" },
  preferences: { entityDetection: true, autoMentionLinks: true, animateNewLinks: true },
  calendar: {
    eras: [
      { name: "Avant la Conquête", abbreviation: "av. AC", startYear: -12000, backwards: true },
      { name: "Après la Conquête", abbreviation: "AC", startYear: 0, backwards: false },
    ],
    months: Array.from({ length: 12 }, () => ({ name: "", days: 30 })),
  },
  storageLimit: null,
  schemaVersion: 20,
  createdAt: "2026-10-12T10:00:00Z",
  lastOpenedAt: "2026-10-12T10:00:00Z",
} satisfies WorldInfo;

const ROBERT = {
  id: "robert",
  title: "Robert Baratheon",
  aliases: [],
  typeId: null,
  imageAssetId: null,
} as unknown as Card;

const HISTORY: Timeline = {
  bounds: { from: null, to: null },
  links: [],
  id: "tl1",
  title: "Histoire de Westeros",
  tracks: [
    { id: "wars", name: "Guerres", color: "red" },
    { id: "kings", name: "Rois", color: "amber" },
  ],
  items: [
    {
      id: "conquest",
      trackId: "wars",
      cardId: null,
      title: "Conquête d'Aegon",
      color: "red",
      description: "Trois dragons.",
      start: -2 * YEAR,
      end: 0,
      precision: "year",
    },
    {
      id: "rebellion",
      trackId: "wars",
      cardId: null,
      title: "Rébellion de Robert",
      color: "red",
      description: "",
      start: 282 * YEAR,
      end: 283 * YEAR,
      precision: "year",
    },
    {
      id: "crowned",
      trackId: "kings",
      cardId: "robert",
      title: "",
      color: "amber",
      description: "",
      start: 283 * YEAR + 30 * 2,
      end: null,
      precision: "month",
    },
  ],
};

let calls: { command: string; payload: unknown }[];
let tree: DocumentTree;
let stored: Timeline | null;

function asDocument(timeline: Timeline) {
  return {
    id: timeline.id,
    kind: "timeline" as const,
    title: timeline.title,
    folderId: null,
    parentId: null,
    sortOrder: 0,
    pinnedOrder: null,
    createdAt: "2026-10-12T10:00:00Z",
    typeId: null,
    imageAssetId: null,
    wikiVisible: false,
  };
}

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  mockConvertFileSrc("windows");
  // jsdom lays nothing out: the timeline's drawing is 1000 pixels wide.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private callback: ResizeObserverCallback) {}
      observe(target: Element) {
        if (target.getAttribute("role") !== "application") return;
        this.callback(
          [{ target, contentRect: { width: 1000, height: 400 } } as ResizeObserverEntry],
          this as unknown as ResizeObserver,
        );
      }
      unobserve() {}
      disconnect() {}
    },
  );
  calls = [];
  stored = HISTORY;
  tree = { folders: [], documents: [asDocument(HISTORY)] };
  mockIPC((command, payload) => {
    calls.push({ command, payload });
    switch (command) {
      case "current_world":
        return WORLD;
      case "get_sidebar_state":
        return {};
      case "document_tree":
        return tree;
      case "list_cards":
        return [ROBERT];
      case "list_card_types":
        return [];
      case "get_timeline":
        return stored;
      case "save_timeline_item": {
        const { item } = payload as { item: TimelineItem };
        if (!stored) return null;
        const items = stored.items.some((each) => each.id === item.id)
          ? stored.items.map((each) => (each.id === item.id ? item : each))
          : [...stored.items, item];
        stored = { ...stored, items: items.sort((a, b) => a.start - b.start) };
        return stored;
      }
      case "delete_timeline_item": {
        const { id } = payload as { id: string };
        if (!stored) return null;
        stored = {
          ...stored,
          items: stored.items.filter((item) => item.id !== id),
          links: stored.links.filter((link) => link.from !== id && link.to !== id),
        };
        return stored;
      }
      case "save_timeline_link": {
        const { link } = payload as { link: TimelineLink };
        if (!stored) return null;
        stored = { ...stored, links: [...stored.links, link] };
        return stored;
      }
      case "delete_timeline_link": {
        const { id } = payload as { id: string };
        if (!stored) return null;
        stored = { ...stored, links: stored.links.filter((link) => link.id !== id) };
        return stored;
      }
      case "update_timeline_track": {
        const { id, name, color } = payload as { id: string; name: string; color: string };
        if (!stored) return null;
        stored = {
          ...stored,
          tracks: stored.tracks.map((track) => (track.id === id ? { id, name, color } : track)),
        };
        return stored;
      }
      case "set_timeline_bounds": {
        const { bounds } = payload as { bounds: TimelineBounds };
        if (!stored) return null;
        stored = { ...stored, bounds };
        return stored;
      }
      case "create_timeline": {
        const { title, trackName, bounds } = payload as {
          title: string;
          trackName: string;
          bounds: TimelineBounds;
        };
        stored = {
          id: "tl2",
          bounds,
          title,
          tracks: [{ id: "t", name: trackName, color: "slate" }],
          items: [],
          links: [],
        };
        tree = { folders: [], documents: [asDocument(stored)] };
        return stored;
      }
      default:
        return null;
    }
  });
});

afterEach(() => {
  cleanup();
  clearMocks();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The track view (the axis view is the default). */
function showTracks() {
  fireEvent.click(screen.getByRole("radio", { name: "Pistes" }));
}

async function renderAt(path: string) {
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

test('"New timeline" in the sidebar creates a timeline with one track, and opens it', async () => {
  tree = { folders: [], documents: [] };
  const router = await renderAt("/world/demo/world");

  const trigger = await screen.findByRole("button", { name: /^Nouveau document/ });
  await act(async () => {
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Enter" });
  });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Nouvelle frise" }));
  // A dialog names it (empty: « Nouvelle frise ») and may set its dates.
  const dialog = await screen.findByRole("dialog", { name: "Nouvelle frise" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Créer la frise" }));

  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/world/demo/world/timeline/tl2"),
  );
  expect(calls).toContainEqual({
    command: "create_timeline",
    payload: {
      title: "Nouvelle frise",
      trackName: "Événements",
      bounds: { from: null, to: null },
    },
  });
  expect(await screen.findByText("Cette frise est encore vide.")).toBeTruthy();
  showTracks();
  expect(await screen.findByRole("list", { name: "Événements" })).toBeTruthy();
});

test("tracks hold their items, named in the world's calendar, with the eras behind", async () => {
  await renderAt("/world/demo/world/timeline/tl1");

  const view = await screen.findByRole("application", { name: "Frise Histoire de Westeros" });
  showTracks();
  const wars = within(view).getByRole("list", { name: "Guerres" });
  expect(
    within(wars).getByRole("button", { name: "Rébellion de Robert, de 282 AC à 283 AC" }),
  ).toBeTruthy();
  expect(
    within(wars).getByRole("button", { name: "Conquête d'Aegon, de 2 av. AC à 0 AC" }),
  ).toBeTruthy();
  // An item standing for a card takes its name.
  const kings = within(view).getByRole("list", { name: "Rois" });
  expect(
    within(kings).getByRole("button", { name: "Robert Baratheon, 3e mois 283 AC" }),
  ).toBeTruthy();
  // The eras name their bands.
  expect(within(view).getByText("Après la Conquête")).toBeTruthy();
  expect(within(view).getByText("Avant la Conquête")).toBeTruthy();
});

test("an item opens in the editor, which leads to its card", async () => {
  const router = await renderAt("/world/demo/world/timeline/tl1");

  fireEvent.click(await screen.findByRole("button", { name: /^Robert Baratheon, / }));
  const editor = await screen.findByRole("complementary", { name: "Élément sélectionné" });
  expect((within(editor).getByLabelText("Nom") as HTMLInputElement).placeholder).toBe(
    "Robert Baratheon",
  );

  fireEvent.click(within(editor).getByRole("link", { name: "Robert Baratheon" }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world/card/robert"));
});

test("the editor saves a name when its field is left, then Ctrl+Z puts it back", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  fireEvent.click(await screen.findByRole("button", { name: /^Rébellion de Robert, / }));
  const editor = await screen.findByRole("complementary", { name: "Élément sélectionné" });
  const name = within(editor).getByLabelText("Nom");

  fireEvent.change(name, { target: { value: "Rébellion de Robert Baratheon" } });
  fireEvent.blur(name);
  await waitFor(() =>
    expect(stored?.items.find((item) => item.id === "rebellion")?.title).toBe(
      "Rébellion de Robert Baratheon",
    ),
  );

  fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
  await waitFor(() =>
    expect(stored?.items.find((item) => item.id === "rebellion")?.title).toBe(
      "Rébellion de Robert",
    ),
  );
  await waitFor(() => expect((name as HTMLInputElement).value).toBe("Rébellion de Robert"));
  fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
  await waitFor(() =>
    expect(stored?.items.find((item) => item.id === "rebellion")?.title).toBe(
      "Rébellion de Robert Baratheon",
    ),
  );
});

test("Alt + arrows move an item by a year and to another track; undo puts it back", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  const view = await screen.findByRole("application", { name: "Frise Histoire de Westeros" });
  showTracks();
  const rebellion = within(view).getByRole("button", { name: /^Rébellion de Robert, / });

  fireEvent.keyDown(rebellion, { key: "ArrowRight", altKey: true });
  await waitFor(() =>
    expect(stored?.items.find((item) => item.id === "rebellion")).toMatchObject({
      start: 283 * YEAR,
      end: 284 * YEAR,
    }),
  );
  fireEvent.keyDown(
    within(view).getByRole("button", { name: "Rébellion de Robert, de 283 AC à 284 AC" }),
    { key: "ArrowDown", altKey: true },
  );
  await waitFor(() =>
    expect(stored?.items.find((item) => item.id === "rebellion")?.trackId).toBe("kings"),
  );
  expect(
    within(within(view).getByRole("list", { name: "Rois" })).getByRole("button", {
      name: /^Rébellion de Robert/,
    }),
  ).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
  fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
  await waitFor(() =>
    expect(stored?.items.find((item) => item.id === "rebellion")).toMatchObject({
      trackId: "wars",
      start: 282 * YEAR,
    }),
  );
});

test("a double click on a track adds an event there; Delete removes it", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  const view = await screen.findByRole("application", { name: "Frise Histoire de Westeros" });
  showTracks();

  fireEvent.doubleClick(within(view).getByRole("list", { name: "Rois" }), { clientX: 500 });
  await waitFor(() => expect(stored?.items).toHaveLength(4));
  const added = stored?.items.find((item) => item.title === "Nouvel événement");
  expect(added).toMatchObject({ trackId: "kings", end: null, color: "amber" });
  // The new event opens in the editor, to be named.
  const editor = await screen.findByRole("complementary", { name: "Élément sélectionné" });
  expect((within(editor).getByLabelText("Nom") as HTMLInputElement).value).toBe("Nouvel événement");

  fireEvent.keyDown(within(view).getByRole("button", { name: /^Nouvel événement, / }), {
    key: "Delete",
  });
  await waitFor(() => expect(stored?.items).toHaveLength(3));
});

test("a period's end cannot come before its start", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  fireEvent.click(await screen.findByRole("button", { name: /^Rébellion de Robert, / }));
  const editor = await screen.findByRole("complementary", { name: "Élément sélectionné" });
  fireEvent.click(within(editor).getByRole("button", { name: "282 AC – 283 AC" }));
  const end = within(editor).getByRole("group", { name: "Fin" });

  fireEvent.change(within(end).getByLabelText("Année"), { target: { value: "200" } });
  expect(within(editor).getByRole("alert").textContent).toBe(
    "La fin ne peut pas précéder le début.",
  );
  expect(stored?.items.find((item) => item.id === "rebellion")?.end).toBe(283 * YEAR);
});

test("tracks are renamed and recoloured from their dialog", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  fireEvent.click(await screen.findByRole("button", { name: "Réglages de la frise" }));
  const dialog = await screen.findByRole("dialog", { name: "Réglages de la frise" });

  const name = within(dialog).getByLabelText("Nom de la piste 1");
  fireEvent.change(name, { target: { value: "Guerres et batailles" } });
  fireEvent.blur(name);
  await waitFor(() => expect(stored?.tracks[0]?.name).toBe("Guerres et batailles"));

  const colors = within(dialog).getByRole("radiogroup", {
    name: "Couleur de la piste Guerres et batailles",
  });
  fireEvent.click(within(colors).getByRole("radio", { name: /Bleu/ }));
  await waitFor(() => expect(stored?.tracks[0]?.color).toBe("blue"));
});

test("a track renamed, then its dialog closed with Escape, keeps its name (#609)", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  fireEvent.click(await screen.findByRole("button", { name: "Réglages de la frise" }));
  const dialog = await screen.findByRole("dialog", { name: "Réglages de la frise" });

  const name = within(dialog).getByLabelText("Nom de la piste 1");
  fireEvent.change(name, { target: { value: "Guerres et batailles" } });
  // No blur: the closing dialog takes the field away.
  fireEvent.keyDown(name, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(stored?.tracks[0]?.name).toBe("Guerres et batailles"));
});

/** Sets the year of the date field named `legend` in `scope`. */
function setYear(scope: HTMLElement, legend: string, year: number) {
  const field = within(scope).getByRole("group", { name: legend });
  fireEvent.change(within(field).getByLabelText("Année"), { target: { value: String(year) } });
}

test("a new timeline may get its earliest and latest dates, never backwards (#623)", async () => {
  tree = { folders: [], documents: [] };
  const router = await renderAt("/world/demo/world");
  const trigger = await screen.findByRole("button", { name: /^Nouveau document/ });
  await act(async () => {
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Enter" });
  });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Nouvelle frise" }));
  const dialog = await screen.findByRole("dialog", { name: "Nouvelle frise" });
  fireEvent.change(within(dialog).getByLabelText("Nom de la frise"), {
    target: { value: "Les âges" },
  });
  fireEvent.click(within(dialog).getByRole("switch", { name: "Date minimum" }));
  setYear(dialog, "Date minimum", 100);
  fireEvent.click(within(dialog).getByRole("switch", { name: "Date maximum" }));
  setYear(dialog, "Date maximum", 50);
  expect(within(dialog).getByRole("alert").textContent).toBe(
    "La date maximum ne peut pas précéder la date minimum.",
  );
  const create = within(dialog).getByRole("button", { name: "Créer la frise" });
  expect((create as HTMLButtonElement).disabled).toBe(true);
  setYear(dialog, "Date maximum", 900);
  expect(within(dialog).queryByRole("alert")).toBeNull();
  fireEvent.click(create);

  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/world/demo/world/timeline/tl2"),
  );
  expect(calls).toContainEqual({
    command: "create_timeline",
    payload: {
      title: "Les âges",
      trackName: "Événements",
      bounds: {
        from: { days: 100 * YEAR, precision: "year" },
        to: { days: 900 * YEAR, precision: "year" },
      },
    },
  });
  // Framed on its dates, in the margins of « Tout voir »: shaded before and after.
  expect(await screen.findByTestId("timeline-before")).toBeTruthy();
  expect(screen.getByTestId("timeline-after")).toBeTruthy();
});

test("the settings set the timeline's dates: the view frames them and stops at them (#623)", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  const view = await screen.findByRole("application", { name: "Frise Histoire de Westeros" });
  fireEvent.click(screen.getByRole("button", { name: "Réglages de la frise" }));
  const dialog = await screen.findByRole("dialog", { name: "Réglages de la frise" });
  const save = within(dialog).getByRole("button", { name: "Enregistrer les dates" });
  expect((save as HTMLButtonElement).disabled).toBe(true);
  // Switched on, a date starts at the items' first (2 av. AC) or last year (283 AC).
  fireEvent.click(within(dialog).getByRole("switch", { name: "Date minimum" }));
  setYear(dialog, "Date minimum", 1);
  fireEvent.click(within(dialog).getByRole("switch", { name: "Date maximum" }));
  setYear(dialog, "Date maximum", 900);
  // The Conquest (2 av. AC – 0 AC) starts before them.
  expect(
    within(dialog).getByText(
      "1 élément est hors de ces dates : il reste sur la frise, et la vue va jusqu'à lui.",
    ),
  ).toBeTruthy();
  fireEvent.click(save);
  await waitFor(() =>
    expect(stored?.bounds).toEqual({
      from: { days: -1 * YEAR, precision: "year" },
      to: { days: 900 * YEAR, precision: "year" },
    }),
  );
  fireEvent.keyDown(dialog, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  // 140 px of room on the left, 220 on the right: 1 av. AC to 900 AC (its last day) in 640 px.
  const rebellion = within(view).getByRole("button", { name: /^Rébellion de Robert/ });
  const left = () => Number.parseFloat(rebellion.style.left);
  const scale = 640 / (902 * YEAR);
  const framedAt = 140 + 283 * YEAR * scale;
  await waitFor(() => expect(left()).toBeCloseTo(framedAt, 0));
  // Already at the latest date: the view goes no further right.
  act(() => view.focus());
  fireEvent.keyDown(view, { key: "ArrowRight", shiftKey: true });
  expect(left()).toBeCloseTo(framedAt, 0);
  // Leftwards it goes, as far as the Conquest outside them.
  fireEvent.keyDown(view, { key: "ArrowLeft", shiftKey: true });
  expect(left()).toBeGreaterThan(framedAt);
  fireEvent.click(screen.getByRole("button", { name: "Tout voir" }));
  expect(left()).toBeCloseTo(framedAt, 0);

  // Cleared, the view frames the items again.
  fireEvent.click(screen.getByRole("button", { name: "Réglages de la frise" }));
  const again = await screen.findByRole("dialog", { name: "Réglages de la frise" });
  fireEvent.click(within(again).getByRole("switch", { name: "Date minimum" }));
  fireEvent.click(within(again).getByRole("switch", { name: "Date maximum" }));
  fireEvent.click(within(again).getByRole("button", { name: "Enregistrer les dates" }));
  await waitFor(() => expect(stored?.bounds).toEqual({ from: null, to: null }));
  await waitFor(() => expect(screen.queryByTestId("timeline-after")).toBeNull());
});

test("dragged at day zoom, a year's item lands on a day of the calendar, shown while dragged (#630)", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  const view = await screen.findByRole("application", { name: "Frise Histoire de Westeros" });
  const bubble = () => within(view).getByRole("button", { name: /^Rébellion de Robert/ });
  // Ctrl + wheel on the Rebellion (282 AC, dated to the year), down to the days.
  const at = Number.parseFloat(bubble().style.left);
  for (let turn = 0; turn < 8; turn++) {
    fireEvent.wheel(view, { deltaY: -1000, ctrlKey: true, clientX: at });
  }
  expect(screen.getByTestId("timeline-context").textContent).toBe("12e mois 281 AC");

  fireEvent.pointerDown(bubble(), { button: 0, clientX: 500, clientY: 100 });
  // 120 px a day at most: four days and a bit to the right.
  fireEvent.pointerMove(window, { clientX: 500 + 4.2 * 120, clientY: 100 });
  expect(screen.getByTestId("drag-guide").textContent).toBe(
    "5 du 1er mois 282 AC – 4 du 1er mois 284 AC",
  );
  fireEvent.pointerUp(window, { clientX: 500 + 4.2 * 120, clientY: 100 });
  await waitFor(() =>
    expect(stored?.items.find((item) => item.id === "rebellion")).toMatchObject({
      precision: "day",
      start: 282 * YEAR + 4,
      // The period keeps its span: it ended with the last day of 283.
      end: 284 * YEAR - 1 + 4,
    }),
  );
  expect(screen.queryByTestId("drag-guide")).toBeNull();
});

test("the axis view moves up and down: Shift + wheel, a drag, the arrows; the wheel still pans time (#633)", async () => {
  // jsdom has no pointer capture.
  HTMLElement.prototype.setPointerCapture = () => {};
  await renderAt("/world/demo/world/timeline/tl1");
  const view = await screen.findByRole("application", { name: "Frise Histoire de Westeros" });
  const bubble = within(view).getByRole("button", { name: /^Rébellion de Robert/ });
  const top = () => Number.parseFloat(bubble.style.top);
  const left = () => Number.parseFloat(bubble.style.left);
  const first = { top: top(), left: left() };

  // The wheel alone: time goes by, nothing moves up or down.
  fireEvent.wheel(view, { deltaY: 100 });
  expect(left()).toBeLessThan(first.left);
  expect(top()).toBe(first.top);
  const panned = left();
  // Shift + wheel: down the drawing (it moves up), time stays.
  fireEvent.wheel(view, { deltaY: 100, shiftKey: true });
  expect(top()).toBe(first.top - 100);
  expect(left()).toBe(panned);
  // Windows sends Shift + wheel sideways: the same.
  fireEvent.wheel(view, { deltaX: -40, shiftKey: true });
  expect(top()).toBe(first.top - 60);
  // No further than the axis in the middle of the view: 400 px high, the
  // axis (232 px down, its graduation 64 px below) reaches 30 % of it.
  fireEvent.wheel(view, { deltaY: 5000, shiftKey: true });
  expect(top()).toBe(first.top - (232 + 64 - 120));
  // A drag on the background, downwards: the drawing follows.
  fireEvent.pointerDown(view, { button: 0, clientX: 500, clientY: 200, pointerId: 1 });
  fireEvent.pointerMove(view, { clientX: 500, clientY: 260, pointerId: 1 });
  fireEvent.pointerUp(view, { clientX: 500, clientY: 260, pointerId: 1 });
  expect(top()).toBe(first.top - (232 + 64 - 120) + 60);
  expect(left()).toBe(panned);
  // ↑: up by 15 % of the view.
  act(() => view.focus());
  fireEvent.keyDown(view, { key: "ArrowUp" });
  expect(top()).toBe(first.top - (232 + 64 - 120) + 60 + 60);
});

test("the track view opens with its tracks centred, and room above and below them (#633)", async () => {
  // The box the tracks scroll in is 400 px high.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private callback: ResizeObserverCallback) {}
      observe(target: Element) {
        const box =
          target.getAttribute("role") === "application" ||
          target.classList.contains("overflow-y-auto");
        if (!box) return;
        this.callback(
          [{ target, contentRect: { width: 1000, height: 400 } } as ResizeObserverEntry],
          this as unknown as ResizeObserver,
        );
      }
      unobserve() {}
      disconnect() {}
    },
  );
  await renderAt("/world/demo/world/timeline/tl1");
  await screen.findByRole("application", { name: "Frise Histoire de Westeros" });
  showTracks();
  const wars = await screen.findByRole("list", { name: "Guerres" });
  const box = wars.closest(".overflow-y-auto") as HTMLElement;
  // Half a view (200 px) above the first track and below the last.
  const room = wars.previousElementSibling as HTMLElement;
  expect(room.style.height).toBe("200px");
  const kings = screen.getByRole("list", { name: "Rois" });
  expect((kings.nextElementSibling as HTMLElement).style.height).toBe("200px");
  // Centred under the ruler (48 px): 200 − (352 − tracks) / 2.
  const tracks = Number.parseFloat(wars.style.height) + Number.parseFloat(kings.style.height);
  await waitFor(() => expect(box.scrollTop).toBe(Math.max(0, 200 - (352 - tracks) / 2)));
  const centred = box.scrollTop;
  // Shift + wheel scrolls the box.
  const view = screen.getByRole("application", { name: "Frise Histoire de Westeros" });
  fireEvent.wheel(view, { deltaY: 50, shiftKey: true });
  expect(box.scrollTop).toBe(centred + 50);
});

test("the keys zoom and frame the timeline again", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  const view = await screen.findByRole("application", { name: "Frise Histoire de Westeros" });
  const conquest = within(view).getByRole("button", { name: /^Conquête d'Aegon/ });
  const rebellion = within(view).getByRole("button", { name: /^Rébellion de Robert/ });
  // The distance between two items grows as one zooms in.
  const width = () =>
    Number.parseFloat(rebellion.style.left) - Number.parseFloat(conquest.style.left);
  const framed = width();

  act(() => view.focus());
  fireEvent.keyDown(view, { key: "+" });
  expect(width()).toBeGreaterThan(framed);
  fireEvent.keyDown(view, { key: "-" });
  fireEvent.keyDown(view, { key: "-" });
  expect(width()).toBeLessThan(framed);
  fireEvent.keyDown(view, { key: "0" });
  expect(width()).toBeCloseTo(framed);

  fireEvent.click(screen.getByRole("button", { name: "Zoomer" }));
  expect(width()).toBeGreaterThan(framed);
  fireEvent.click(screen.getByRole("button", { name: "Tout voir" }));
  expect(width()).toBeCloseTo(framed);
});

test("?card= opens the timeline on that card's item, selected", async () => {
  await renderAt("/world/demo/world/timeline/tl1?card=robert");
  const robert = await screen.findByRole("button", { name: /^Robert Baratheon, / });
  await waitFor(() => expect(robert.getAttribute("aria-pressed")).toBe("true"));
  expect(await screen.findByRole("complementary", { name: "Élément sélectionné" })).toBeTruthy();
});

test("a double click on an item standing for a card opens the card", async () => {
  const router = await renderAt("/world/demo/world/timeline/tl1");
  fireEvent.doubleClick(await screen.findByRole("button", { name: /^Robert Baratheon, / }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world/card/robert"));
});

test("Add cards places the chosen cards on a track, undone as one", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  const add = await screen.findByRole("button", { name: "Ajouter" });
  await act(async () => {
    add.focus();
    fireEvent.keyDown(add, { key: "Enter" });
  });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Des fiches…" }));
  const dialog = await screen.findByRole("dialog", { name: "Ajouter des fiches" });
  expect(within(dialog).getByText("déjà sur la frise")).toBeTruthy();

  fireEvent.click(within(dialog).getByRole("checkbox", { name: /Robert Baratheon/ }));
  fireEvent.change(within(dialog).getByLabelText("Année"), { target: { value: "300" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Placer 1 fiche" }));

  await waitFor(() => expect(stored?.items).toHaveLength(4));
  const placed = stored?.items.find((item) => item.cardId === "robert" && item.id !== "crowned");
  expect(placed).toMatchObject({ trackId: "wars", title: "", start: 300 * YEAR, end: null });

  fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
  await waitFor(() => expect(stored?.items).toHaveLength(3));
});

test("the axis shows every item as a dot and a bubble, across tracks", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  const view = await screen.findByRole("application", { name: "Frise Histoire de Westeros" });
  expect(within(view).queryByRole("list", { name: "Guerres" })).toBeNull();
  for (const name of [/^Conquête d'Aegon, /, /^Rébellion de Robert, /, /^Robert Baratheon, /]) {
    expect(within(view).getByRole("button", { name })).toBeTruthy();
  }
  expect(screen.getByRole("radio", { name: "Axe" }).getAttribute("aria-checked")).toBe("true");
});

test("tags are added in the item card, then filter the timeline", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  fireEvent.click(await screen.findByRole("button", { name: /^Rébellion de Robert, / }));
  const editor = await screen.findByRole("complementary", { name: "Élément sélectionné" });
  fireEvent.click(within(editor).getByRole("button", { name: "Étiquettes" }));
  fireEvent.change(within(editor).getByLabelText("Nouvelle étiquette"), {
    target: { value: "Guerre" },
  });
  fireEvent.click(within(editor).getByRole("button", { name: "Ajouter" }));
  await waitFor(() =>
    expect(stored?.items.find((item) => item.id === "rebellion")?.tags).toEqual(["Guerre"]),
  );

  // The eye hides the item in the wiki.
  fireEvent.click(within(editor).getByRole("button", { name: "Masquer dans le wiki" }));
  await waitFor(() =>
    expect(stored?.items.find((item) => item.id === "rebellion")?.hidden).toBe(true),
  );

  fireEvent.click(screen.getByRole("button", { name: "Filtrer par étiquette" }));
  fireEvent.click(await screen.findByRole("checkbox", { name: "Guerre" }));
  const conquest = screen.getByRole("button", { name: /^Conquête d'Aegon, / });
  await waitFor(() => expect(conquest.parentElement?.className).toContain("opacity-30"));
  expect(
    screen.getByRole("button", { name: /^Rébellion de Robert, / }).parentElement?.className,
  ).not.toContain("opacity-30");
});

test("a card dropped from the sidebar becomes an event where it lands", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  await screen.findByRole("application", { name: "Frise Histoire de Westeros" });

  // jsdom lays nothing out: the drawing's box is at (0, 0).
  act(() => dropCard({ cardId: "robert", clientX: 0, clientY: 0 }));

  await waitFor(() => expect(stored?.items).toHaveLength(4));
  const placed = stored?.items.find((item) => item.cardId === "robert" && item.id !== "crowned");
  expect(placed).toMatchObject({ trackId: "wars", title: "", end: null, color: "red" });
  // It opens in its card, to be completed.
  expect(await screen.findByRole("complementary", { name: "Élément sélectionné" })).toBeTruthy();
});

test("while a card is dragged over it, the timeline shows where it would land", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  const view = await screen.findByRole("application", { name: "Frise Histoire de Westeros" });
  act(() => dragCard({ cardId: "robert", clientX: 0, clientY: 0 }));
  const guide = await waitFor(() => {
    const found = view.querySelector(".border-dashed");
    expect(found?.textContent).toMatch(/AC$/);
    return found;
  });
  expect(guide).toBeTruthy();
  act(() => dragCard(null));
  await waitFor(() => expect(view.querySelector(".border-dashed")).toBeNull());
});

test("a card dropped on an item links it to that item, which keeps its name", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  const view = await screen.findByRole("application", { name: "Frise Histoire de Westeros" });
  const rebellion = within(view).getByRole("button", { name: /^Rébellion de Robert, / });
  // jsdom lays nothing out: the point is over the rebellion's bubble.
  document.elementsFromPoint = () => [rebellion];
  try {
    act(() => dragCard({ cardId: "robert", clientX: 0, clientY: 0 }));
    await waitFor(() => expect(rebellion.className).toContain("ring-primary"));
    act(() => dropCard({ cardId: "robert", clientX: 0, clientY: 0 }));
    await waitFor(() =>
      expect(stored?.items.find((item) => item.id === "rebellion")?.cardId).toBe("robert"),
    );
    expect(stored?.items).toHaveLength(3);
    expect(stored?.items.find((item) => item.id === "rebellion")?.title).toBe(
      "Rébellion de Robert",
    );
  } finally {
    // @ts-expect-error jsdom has none
    delete document.elementsFromPoint;
    act(() => dragCard(null));
  }
});

test("an event's card lists who is alive then, with their age", async () => {
  // Robert's life on the timeline: 262 to 298.
  stored = {
    ...HISTORY,
    items: [
      ...HISTORY.items.filter((item) => item.id !== "crowned"),
      {
        id: "robert-life",
        trackId: "kings",
        cardId: "robert",
        title: "",
        color: "amber",
        description: "",
        start: 262 * YEAR,
        end: 298 * YEAR,
        precision: "year",
        life: true,
      },
    ],
  };
  await renderAt("/world/demo/world/timeline/tl1");
  fireEvent.click(await screen.findByRole("button", { name: /^Rébellion de Robert, / }));
  const editor = await screen.findByRole("complementary", { name: "Élément sélectionné" });
  const lives = within(editor).getByRole("list", { name: "Vivants à cette date" });
  const robert = within(lives).getByRole("button", { name: /Robert Baratheon/ });
  expect(robert.textContent).toContain("20 ans");
  fireEvent.click(robert);
  await waitFor(() =>
    expect(
      screen
        .getByRole("button", { name: /^Robert Baratheon, de 262 AC/ })
        .getAttribute("aria-pressed"),
    ).toBe("true"),
  );
});

test("the minimap shows the whole timeline and moves the view", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  const minimap = await screen.findByRole("slider", { name: "Mini-carte de la frise" });
  const before = Number(minimap.getAttribute("aria-valuenow"));
  expect(minimap.getAttribute("aria-valuetext")).toMatch(/AC$/);
  fireEvent.keyDown(minimap, { key: "ArrowRight" });
  await waitFor(() =>
    expect(Number(minimap.getAttribute("aria-valuenow"))).toBeGreaterThan(before),
  );
  fireEvent.keyDown(minimap, { key: "Home" });
  // The first item's day (two years before the Conquest) is now in the middle.
  await waitFor(() => expect(Number(minimap.getAttribute("aria-valuenow"))).toBe(-2 * YEAR));
});

test("« Lecture » tells the items in time order, moving on by itself", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  const view = await screen.findByRole("application", { name: "Frise Histoire de Westeros" });
  const pressed = (name: RegExp) =>
    within(view).getByRole("button", { name }).getAttribute("aria-pressed");

  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    fireEvent.click(screen.getByRole("button", { name: "Lecture : raconter la frise" }));
    const player = await screen.findByRole("toolbar", { name: "Lecture de la frise" });
    expect(within(player).getByText("1 / 3")).toBeTruthy();
    expect(pressed(/^Conquête d'Aegon, /)).toBe("true");

    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(within(player).getByText("2 / 3")).toBeTruthy();
    expect(pressed(/^Rébellion de Robert, /)).toBe("true");

    fireEvent.keyDown(document.body, { key: "ArrowLeft" });
    expect(within(player).getByText("1 / 3")).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("toolbar", { name: "Lecture de la frise" })).toBeNull();
    expect(screen.getByRole("toolbar", { name: "Outils de la frise" })).toBeTruthy();
  } finally {
    vi.useRealTimers();
  }
});

test("an arrow leads from an item to another; deleting one and undoing brings both back", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  const view = await screen.findByRole("application", { name: "Frise Histoire de Westeros" });
  fireEvent.click(within(view).getByRole("button", { name: /^Rébellion de Robert, / }));
  const editor = await screen.findByRole("complementary", { name: "Élément sélectionné" });
  fireEvent.click(within(editor).getByRole("button", { name: "Cause et effet" }));
  fireEvent.click(within(editor).getByRole("combobox", { name: "Relier à un élément" }));
  fireEvent.click(await screen.findByRole("option", { name: /^Robert Baratheon \(/ }));

  await waitFor(() =>
    expect(stored?.links).toEqual([expect.objectContaining({ from: "rebellion", to: "crowned" })]),
  );
  await waitFor(() => expect(view.querySelectorAll("svg path[marker-end]")).toHaveLength(1));
  expect(
    within(within(editor).getByRole("list", { name: "Mène à" })).getByText("Robert Baratheon"),
  ).toBeTruthy();

  // Deleting the crowning takes the arrow; undoing brings both back.
  fireEvent.keyDown(within(view).getByRole("button", { name: /^Robert Baratheon, / }), {
    key: "Delete",
  });
  await waitFor(() => expect(stored?.links).toHaveLength(0));
  fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
  await waitFor(() => expect(stored?.items.some((item) => item.id === "crowned")).toBe(true));
  await waitFor(() => expect(stored?.links).toHaveLength(1));
});

test("the item card's texts are saved when another item is selected without a blur (#614)", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  const view = await screen.findByRole("application", { name: "Frise Histoire de Westeros" });
  fireEvent.click(within(view).getByRole("button", { name: /^Rébellion de Robert, / }));
  const editor = await screen.findByRole("complementary", { name: "Élément sélectionné" });

  fireEvent.change(within(editor).getByLabelText("Nom"), {
    target: { value: "Rébellion de Robert Baratheon" },
  });
  fireEvent.change(within(editor).getByLabelText("Description"), {
    target: { value: "Le Trident." },
  });
  // No blur: the card goes away with the other item selected.
  fireEvent.click(within(view).getByRole("button", { name: /^Conquête d'Aegon, / }));

  await waitFor(() =>
    expect(stored?.items.find((item) => item.id === "rebellion")).toMatchObject({
      title: "Rébellion de Robert Baratheon",
      description: "Le Trident.",
    }),
  );
  // Sent once, as one change, which Ctrl+Z undoes.
  expect(calls.filter((call) => call.command === "save_timeline_item")).toHaveLength(1);
  fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
  await waitFor(() =>
    expect(stored?.items.find((item) => item.id === "rebellion")).toMatchObject({
      title: "Rébellion de Robert",
      description: "",
    }),
  );
});

test("a name typed in the item card is saved before the world closes (#614)", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  fireEvent.click(await screen.findByRole("button", { name: /^Rébellion de Robert, / }));
  const editor = await screen.findByRole("complementary", { name: "Élément sélectionné" });
  const name = within(editor).getByLabelText("Nom");

  fireEvent.change(name, { target: { value: "La Rébellion" } });
  await act(() => flushPendingSaves());
  expect(stored?.items.find((item) => item.id === "rebellion")?.title).toBe("La Rébellion");

  // Left after that: nothing more to send.
  fireEvent.blur(name);
  fireEvent.click(within(editor).getByRole("button", { name: "Fermer le détail" }));
  await waitFor(() =>
    expect(screen.queryByRole("complementary", { name: "Élément sélectionné" })).toBeNull(),
  );
  expect(calls.filter((call) => call.command === "save_timeline_item")).toHaveLength(1);
});

test("an item deleted from its card while its name is typed stays deleted (#614)", async () => {
  await renderAt("/world/demo/world/timeline/tl1");
  fireEvent.click(await screen.findByRole("button", { name: /^Rébellion de Robert, / }));
  const editor = await screen.findByRole("complementary", { name: "Élément sélectionné" });

  fireEvent.change(within(editor).getByLabelText("Nom"), { target: { value: "La Rébellion" } });
  // No blur: the card goes away with its item.
  fireEvent.click(within(editor).getByRole("button", { name: "Supprimer l'élément" }));

  await waitFor(() =>
    expect(screen.queryByRole("complementary", { name: "Élément sélectionné" })).toBeNull(),
  );
  await waitFor(() => expect(stored?.items.some((item) => item.id === "rebellion")).toBe(false));
  // Its name, saved on the way out, does not bring it back.
  await act(() => flushPendingSaves());
  expect(stored?.items.some((item) => item.id === "rebellion")).toBe(false);
  expect(calls.filter((call) => call.command === "save_timeline_item")).toHaveLength(0);
});

// --- The calendar view (ADR 0022) -------------------------------------------

/** The 1st of the 3rd month, 283 AC: a Sunday (101 940 days after a Monday). */
const MONTH3 = 283 * YEAR + 60;

function withDayItems() {
  stored = {
    ...HISTORY,
    items: [
      ...HISTORY.items,
      {
        id: "tourney",
        trackId: "kings",
        cardId: null,
        title: "Tournoi",
        color: "amber",
        description: "",
        start: MONTH3 + 9,
        end: null,
        precision: "day",
      },
      {
        id: "siege",
        trackId: "wars",
        cardId: null,
        title: "Siège",
        color: "red",
        description: "",
        start: MONTH3 + 5,
        end: MONTH3 + 12,
        precision: "day",
      },
    ],
  };
}

test("the calendar shows a month: day items in their cells, month and year items in bands", async () => {
  withDayItems();
  await renderAt(`/world/demo/world/timeline/tl1?view=calendar&at=${MONTH3}`);

  const grid = await screen.findByRole("grid", {
    name: "Calendrier de Histoire de Westeros : 3e mois 283 AC",
  });
  // Monday to Sunday by default, the full name for the screen reader.
  const headers = within(grid).getAllByRole("columnheader");
  expect(headers.map((header) => header.getAttribute("aria-label"))).toEqual([
    "Lundi",
    "Mardi",
    "Mercredi",
    "Jeudi",
    "Vendredi",
    "Samedi",
    "Dimanche",
  ]);
  // The 1st is a Sunday: six empty cells before it.
  const first = within(grid).getByRole("gridcell", { name: "1 du 3e mois 283 AC, Dimanche" });
  expect(first.getAttribute("tabindex")).toBe("0");
  // Dated to the month or the year: in the bands, never on the 1st.
  const month = screen.getByRole("group", { name: "Tout le mois" });
  expect(within(month).getByRole("button", { name: /^Robert Baratheon, / })).toBeTruthy();
  const year = screen.getByRole("group", { name: "Toute l'année" });
  expect(within(year).getByRole("button", { name: /^Rébellion de Robert, / })).toBeTruthy();
  // Dated to the day: in their cells, named in the cell's label.
  expect(
    within(grid).getByRole("gridcell", {
      name: "10 du 3e mois 283 AC, Mardi, 2 éléments : Siège, Tournoi",
    }),
  ).toBeTruthy();
  expect(
    within(grid).getByRole("gridcell", {
      name: "6 du 3e mois 283 AC, Vendredi, 1 élément : Siège",
    }),
  ).toBeTruthy();

  // A band's item opens in the item's card.
  fireEvent.click(within(month).getByRole("button", { name: /^Robert Baratheon, / }));
  expect(await screen.findByRole("complementary", { name: "Élément sélectionné" })).toBeTruthy();
});

test("the calendar's grid is driven by the keyboard, and the address follows", async () => {
  withDayItems();
  const router = await renderAt(`/world/demo/world/timeline/tl1?view=calendar&at=${MONTH3}`);
  const grid = await screen.findByRole("grid", { name: /3e mois 283 AC$/ });
  const first = within(grid).getByRole("gridcell", { name: /^1 du 3e mois/ });
  act(() => first.focus());

  fireEvent.keyDown(first, { key: "ArrowRight" });
  await waitFor(() => expect(router.state.location.search).toMatchObject({ at: MONTH3 + 1 }));
  expect(document.activeElement?.getAttribute("aria-label")).toMatch(/^2 du 3e mois 283 AC, Lundi/);
  // Up a week: back into the 2nd month.
  fireEvent.keyDown(document.activeElement as Element, { key: "ArrowUp" });
  await screen.findByRole("grid", { name: /2e mois 283 AC$/ });
  // Page down: the next month, the same day (the 25th).
  fireEvent.keyDown(document.activeElement as Element, { key: "PageDown" });
  await screen.findByRole("grid", { name: /3e mois 283 AC$/ });
  await waitFor(() => expect(router.state.location.search).toMatchObject({ at: MONTH3 + 24 }));
  // End: the last day of the week (a Sunday).
  fireEvent.keyDown(document.activeElement as Element, { key: "End" });
  await waitFor(() =>
    expect(document.activeElement?.getAttribute("aria-label")).toMatch(/Dimanche/),
  );

  // Enter on a day with items lists them.
  fireEvent.click(screen.getByRole("button", { name: "Mois suivant" }));
  await screen.findByRole("grid", { name: /4e mois 283 AC$/ });
  fireEvent.click(screen.getByRole("button", { name: "Mois précédent" }));
  const tenth = within(await screen.findByRole("grid", { name: /3e mois 283 AC$/ })).getByRole(
    "gridcell",
    { name: /^10 du 3e mois/ },
  );
  act(() => tenth.focus());
  fireEvent.keyDown(tenth, { key: "Enter" });
  const list = await screen.findByRole("dialog");
  fireEvent.click(within(list).getByRole("button", { name: /Tournoi/ }));
  expect(await screen.findByRole("complementary", { name: "Élément sélectionné" })).toBeTruthy();
});

test("Frise / Calendrier switches the view; week and year views", async () => {
  withDayItems();
  const router = await renderAt("/world/demo/world/timeline/tl1");
  fireEvent.click(await screen.findByRole("radio", { name: "Calendrier" }));
  await waitFor(() => expect(router.state.location.search).toMatchObject({ view: "calendar" }));
  expect(
    await screen.findByRole("grid", { name: /^Calendrier de Histoire de Westeros/ }),
  ).toBeTruthy();
  // The timeline's tools that make no sense here are gone.
  expect(screen.queryByRole("button", { name: "Zoomer" })).toBeNull();

  // The week of the 10th: one column per day, each named in full.
  router.navigate({
    to: "/world/$worldId/world/timeline/$timelineId",
    params: { worldId: "demo", timelineId: "tl1" },
    search: { view: "calendar", at: MONTH3 + 9 },
  });
  fireEvent.click(await screen.findByRole("radio", { name: "Semaine" }));
  const week = await screen.findByRole("grid", {
    name: "Calendrier de Histoire de Westeros : Du 9 du 3e mois 283 AC au 15 du 3e mois 283 AC",
  });
  expect(within(week).getByRole("columnheader", { name: "Mardi" }).textContent).toBe("Mardi");

  // The year: one small grid per month; a day opens its month.
  fireEvent.click(screen.getByRole("radio", { name: "Année" }));
  const third = await screen.findByRole("table", { name: "3e mois 283 AC" });
  expect(screen.getAllByRole("table")).toHaveLength(12);
  fireEvent.click(within(third).getByRole("cell", { name: /^10 du 3e mois 283 AC, Mardi, 2/ }));
  await screen.findByRole("grid", { name: /: 3e mois 283 AC$/ });
  expect(router.state.location.search).toMatchObject({ scale: "month", at: MONTH3 + 9 });

  // Back to the timeline.
  fireEvent.click(screen.getByRole("radio", { name: "Frise" }));
  expect(await screen.findByRole("application")).toBeTruthy();
  expect(router.state.location.search).not.toHaveProperty("view");
});

// --- Placing events from the calendar (#663) ---------------------------------

const saves = () =>
  calls
    .filter((call) => call.command === "save_timeline_item")
    .map((call) => (call.payload as { item: TimelineItem }).item);

/** A click on a cell, as the pointer makes it. */
function press(cell: Element, options: { shiftKey?: boolean } = {}) {
  fireEvent.pointerDown(cell, { button: 0, pointerId: 1, ...options });
  fireEvent.pointerUp(cell, { button: 0, pointerId: 1 });
}

test("a click on a day adds an event there, on the chosen track; the timeline has it", async () => {
  withDayItems();
  await renderAt(`/world/demo/world/timeline/tl1?view=calendar&at=${MONTH3}`);
  const grid = await screen.findByRole("grid", { name: /3e mois 283 AC$/ });
  press(within(grid).getByRole("gridcell", { name: /^20 du 3e mois/ }));

  const popover = await screen.findByRole("dialog");
  expect(within(popover).getByText("Le 20 du 3e mois 283 AC")).toBeTruthy();
  const name = within(popover).getByLabelText("Nouvel événement ce jour");
  await waitFor(() => expect(document.activeElement).toBe(name));
  fireEvent.change(name, { target: { value: "Noces pourpres" } });
  fireEvent.click(within(popover).getByRole("combobox", { name: "Piste" }));
  fireEvent.click(await screen.findByRole("option", { name: "Guerres" }));
  fireEvent.click(within(popover).getByRole("button", { name: "Ajouter" }));

  await waitFor(() =>
    expect(saves()).toContainEqual(
      expect.objectContaining({
        title: "Noces pourpres",
        trackId: "wars",
        color: "red",
        start: MONTH3 + 19,
        end: null,
        precision: "day",
      }),
    ),
  );
  expect(
    await within(grid).findByRole("gridcell", {
      name: /^20 du 3e mois 283 AC, .*: Noces pourpres$/,
    }),
  ).toBeTruthy();

  // The next one starts on the same track; Enter adds it.
  press(within(grid).getByRole("gridcell", { name: /^21 du 3e mois/ }));
  const next = await screen.findByRole("dialog");
  expect(within(next).getByRole("combobox", { name: "Piste" }).textContent).toBe("Guerres");
  const field = within(next).getByLabelText("Nouvel événement ce jour");
  fireEvent.change(field, { target: { value: "Banquet" } });
  fireEvent.submit(field);
  await waitFor(() =>
    expect(saves()).toContainEqual(
      expect.objectContaining({ title: "Banquet", trackId: "wars", start: MONTH3 + 20 }),
    ),
  );

  // The same item, on the timeline.
  fireEvent.click(screen.getByRole("radio", { name: "Frise" }));
  expect(await screen.findByRole("button", { name: /^Noces pourpres, / })).toBeTruthy();
});

test("Shift + click on a second day adds a period across the days", async () => {
  withDayItems();
  await renderAt(`/world/demo/world/timeline/tl1?view=calendar&at=${MONTH3 + 1}`);
  const grid = await screen.findByRole("grid", { name: /3e mois 283 AC$/ });
  press(within(grid).getByRole("gridcell", { name: /^5 du 3e mois/ }), { shiftKey: true });
  const popover = await screen.findByRole("dialog");
  expect(within(popover).getByText("Du 2 du 3e mois 283 AC au 5 du 3e mois 283 AC")).toBeTruthy();
  fireEvent.click(within(popover).getByRole("button", { name: "Ajouter" }));
  await waitFor(() =>
    expect(saves()).toContainEqual(
      expect.objectContaining({
        title: "Nouvelle période",
        start: MONTH3 + 1,
        end: MONTH3 + 4,
        precision: "day",
      }),
    ),
  );
});

test("an item is dragged to another day, keeps its length, and Ctrl+Z undoes it", async () => {
  withDayItems();
  await renderAt(`/world/demo/world/timeline/tl1?view=calendar&at=${MONTH3}`);
  const grid = await screen.findByRole("grid", { name: /3e mois 283 AC$/ });
  // The siege (6th to 13th) taken by its bar over the 10th, dropped on the 12th.
  // jsdom lays nothing out: the day under the pointer is given.
  const cell = (date: number) =>
    within(grid).getByRole("gridcell", { name: new RegExp(`^${date} du 3e mois`) });
  let under = cell(10);
  Object.assign(document, { elementsFromPoint: () => [under] });
  const bar = within(grid).getAllByRole("button", { name: /^Siège, / })[1] as HTMLElement;
  fireEvent.pointerDown(bar, { button: 0, pointerId: 1 });
  under = cell(12);
  fireEvent.pointerMove(under, { pointerId: 1 });
  // While it is dragged, the siege fades where it is and its name shows where it lands.
  await waitFor(() => expect(bar.className).toContain("opacity-30"));
  const ghosts = [...grid.querySelectorAll('[aria-hidden="true"]')].filter(
    (element) => element.textContent === "Siège" && element.className.includes("border-dashed"),
  );
  expect(ghosts.length).toBeGreaterThan(0);
  fireEvent.pointerUp(under, { pointerId: 1 });
  Reflect.deleteProperty(document, "elementsFromPoint");
  await waitFor(() =>
    expect(saves()).toContainEqual(
      expect.objectContaining({ id: "siege", start: MONTH3 + 7, end: MONTH3 + 14 }),
    ),
  );

  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true }));
  });
  await waitFor(() =>
    expect(stored?.items.find((item) => item.id === "siege")).toMatchObject({
      start: MONTH3 + 5,
      end: MONTH3 + 12,
    }),
  );
});

test("Alt + arrows move the selected item by a day or a week; with Shift, stretch its end", async () => {
  withDayItems();
  await renderAt(`/world/demo/world/timeline/tl1?view=calendar&at=${MONTH3 + 9}`);
  const grid = await screen.findByRole("grid", { name: /3e mois 283 AC$/ });
  fireEvent.click(within(grid).getByRole("button", { name: /^Tournoi, / }));
  const tenth = within(grid).getByRole("gridcell", { name: /^10 du 3e mois/ });
  act(() => tenth.focus());

  fireEvent.keyDown(tenth, { key: "ArrowRight", altKey: true });
  await waitFor(() =>
    expect(stored?.items.find((item) => item.id === "tourney")?.start).toBe(MONTH3 + 10),
  );
  // The focus follows the item.
  await waitFor(() =>
    expect(document.activeElement?.getAttribute("aria-label")).toMatch(/^11 du 3e mois/),
  );
  fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown", altKey: true });
  await waitFor(() =>
    expect(stored?.items.find((item) => item.id === "tourney")?.start).toBe(MONTH3 + 17),
  );
  // An event has no end to stretch.
  fireEvent.keyDown(document.activeElement as Element, {
    key: "ArrowRight",
    altKey: true,
    shiftKey: true,
  });
  expect(stored?.items.find((item) => item.id === "tourney")?.end).toBeNull();

  // A month item moves by a month, and stays dated to the month.
  fireEvent.click(
    within(screen.getByRole("group", { name: "Tout le mois" })).getByRole("button", {
      name: /^Robert Baratheon, /,
    }),
  );
  const day = within(await screen.findByRole("grid", { name: /3e mois 283 AC$/ })).getByRole(
    "gridcell",
    { name: /^18 du 3e mois/ },
  );
  act(() => day.focus());
  fireEvent.keyDown(day, { key: "ArrowRight", altKey: true });
  await waitFor(() =>
    expect(stored?.items.find((item) => item.id === "crowned")).toMatchObject({
      start: 283 * YEAR + 90,
      precision: "month",
    }),
  );
});

test("« Ajouter › Un événement » in the calendar puts it on the focused day", async () => {
  withDayItems();
  await renderAt(`/world/demo/world/timeline/tl1?view=calendar&at=${MONTH3 + 3}`);
  await screen.findByRole("grid", { name: /3e mois 283 AC$/ });
  const add = screen.getByRole("button", { name: "Ajouter" });
  await act(async () => {
    add.focus();
    fireEvent.keyDown(add, { key: "Enter" });
  });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Un événement" }));
  await waitFor(() =>
    expect(saves()).toContainEqual(
      expect.objectContaining({ start: MONTH3 + 3, end: null, precision: "day" }),
    ),
  );
});

// --- Card dates on the calendar (#664) ---------------------------------------

test("« Dates des fiches » shows the cards' dates of the month, read-only; off by default", async () => {
  withDayItems();
  const router = await renderAt(`/world/demo/world/timeline/tl1?view=calendar&at=${MONTH3}`);
  const grid = await screen.findByRole("grid", { name: /3e mois 283 AC$/ });
  // Off by default: nothing asked.
  expect(calls.some((call) => call.command === "card_dates_between")).toBe(false);
  mockIPC((command, payload) => {
    calls.push({ command, payload });
    switch (command) {
      case "current_world":
        return WORLD;
      case "list_card_types":
        return [];
      case "list_cards":
        return [ROBERT];
      case "get_timeline":
        return stored;
      case "card_dates_between":
        return [
          {
            cardId: "robert",
            cardTitle: "Robert Baratheon",
            typeId: null,
            propertyId: "birth",
            propertyLabel: "Naissance",
            date: { days: MONTH3 + 14, precision: "day" },
          },
          {
            cardId: "robert",
            cardTitle: "Robert Baratheon",
            typeId: null,
            propertyId: "crowning",
            propertyLabel: "Sacre",
            date: { days: MONTH3, precision: "month" },
          },
        ];
      default:
        return null;
    }
  });

  const toggle = screen.getByRole("button", { name: "Dates des fiches" });
  expect(toggle.getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(toggle);
  await waitFor(() =>
    expect(calls).toContainEqual({
      command: "card_dates_between",
      payload: { from: MONTH3, to: MONTH3 + 29 },
    }),
  );
  // A day's date in its cell, a month's date in « Tout le mois ».
  const date = await within(grid).findByRole("button", {
    name: "Robert Baratheon · Naissance, 15 du 3e mois 283 AC (date d'une fiche : ouvrir la fiche)",
  });
  expect(
    within(screen.getByRole("group", { name: "Tout le mois" })).getByRole("button", {
      name: /^Robert Baratheon · Sacre, /,
    }),
  ).toBeTruthy();
  expect(
    within(grid).getByRole("gridcell", {
      name: /^15 du 3e mois 283 AC, .*Robert Baratheon · Naissance/,
    }),
  ).toBeTruthy();

  // Read-only: a click opens the card, nothing is saved.
  fireEvent.click(date);
  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world/card/robert"));
  expect(calls.some((call) => call.command === "save_timeline_item")).toBe(false);
});
