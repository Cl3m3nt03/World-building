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
  Asset,
  WorldCalendar,
  WorldInfo,
  WorldPatch,
  WorldPreferences,
} from "@/lib/bindings";
import { flushPendingSaves } from "@/lib/pendingSaves";
import { createQueryClient } from "@/lib/query";

const IMAGE: Asset = {
  id: `${"a".repeat(64)}.png`,
  name: "Aldoria.png",
  kind: "image",
  mime: "image/png",
  size: 1024,
  width: 64,
  height: 64,
  createdAt: "2026-09-26T10:00:00Z",
};

const WORLD: WorldInfo = {
  id: "0b6c3f5e-8d1a-4c1b-9d4e-2f0a7b3c5d6e",
  name: "Aldoria",
  genre: "fantasy",
  tones: [],
  description: "",
  mainImage: null,
  mainImageFocus: { x: 50, y: 50 },
  theme: { kind: "default" },
  preferences: { entityDetection: true, autoMentionLinks: true, animateNewLinks: true },
  calendar: { eras: [], months: Array.from({ length: 12 }, () => ({ name: "", days: 30 })) },
  storageLimit: null,
  path: "C:\\Mondes\\Aldoria",
  schemaVersion: 6,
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

type Call = { command: string; payload: unknown };
let calls: Call[];
let world: WorldInfo | null;
let deleteFails: boolean;
/** Held: `update_world` answers when it resolves. */
let updateHeld: Promise<void> | null;

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  mockConvertFileSrc("windows");
  useUiStore.setState({ worldSettings: null, cardTypesOpen: false });
  calls = [];
  world = { ...WORLD };
  deleteFails = false;
  updateHeld = null;
  mockIPC((command, payload) => {
    calls.push({ command, payload });
    switch (command) {
      case "current_world":
        return world;
      case "get_settings":
        return SETTINGS;
      case "list_assets":
        return [IMAGE];
      case "list_card_types":
      case "recent_documents":
      case "count_cards_by_type":
      case "list_cards":
        return [];
      case "update_world": {
        const { patch } = payload as { patch: WorldPatch };
        if (world) {
          world = {
            ...world,
            name: patch.name ?? world.name,
            genre: patch.genre ?? world.genre,
            description: patch.description ?? world.description,
          };
        }
        return updateHeld ? updateHeld.then(() => world) : world;
      }
      case "set_world_main_image":
        if (world) world = { ...world, mainImage: (payload as { assetId: string | null }).assetId };
        return world;
      case "set_world_preferences":
        if (world)
          world = {
            ...world,
            preferences: (payload as { preferences: WorldPreferences }).preferences,
          };
        return world;
      case "set_world_calendar":
        if (world)
          world = { ...world, calendar: (payload as { calendar: WorldCalendar }).calendar };
        return world;
      case "delete_world":
        if (deleteFails) throw { code: "io", message: "recycle bin: access denied" };
        world = null;
        return SETTINGS;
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

/** The app on the world's Home tab, with the world settings open. */
async function renderSettings() {
  const queryClient = createQueryClient();
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: [`/world/${WORLD.id}/home`] }),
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
  act(() => useUiStore.getState().openWorldSettings());
  const dialog = await screen.findByRole("dialog", { name: "Réglages du monde" });
  return { router, dialog };
}

const updates = () => calls.filter((call) => call.command === "update_world");

test("the world island opens the world's card, which leads to the general section", async () => {
  await renderSettings();
  act(() => useUiStore.getState().closeWorldSettings());
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Monde courant : Aldoria" }));
  });
  const card = await screen.findByRole("dialog", { name: "Le monde Aldoria" });
  expect(within(card).getByRole("button", { name: "Thème" })).toBeTruthy();
  expect(within(card).getByRole("button", { name: "Tous les mondes" })).toBeTruthy();
  await act(async () => {
    fireEvent.click(within(card).getByRole("button", { name: "Réglages du monde" }));
  });

  const dialog = await screen.findByRole("dialog", { name: "Réglages du monde" });
  expect(within(dialog).getByRole("tab", { name: "Général" }).getAttribute("aria-selected")).toBe(
    "true",
  );
  expect(within(dialog).getByText("C:\\Mondes\\Aldoria")).toBeTruthy();
});

test("the sections are reached with the up and down arrows", async () => {
  const { dialog } = await renderSettings();
  const general = within(dialog).getByRole("tab", { name: "Général" });

  act(() => general.focus());
  fireEvent.keyDown(general, { key: "ArrowDown" });

  // Radix moves the focus on the next tick.
  const types = within(dialog).getByRole("tab", { name: "Types" });
  await waitFor(() => expect(document.activeElement).toBe(types));
  await waitFor(() => expect(useUiStore.getState().worldSettings).toBe("types"));
});

test("saves the name after typing, without a button", async () => {
  await renderSettings();

  fireEvent.change(screen.getByLabelText("Nom"), { target: { value: "Aldoria II" } });

  await waitFor(() =>
    expect(updates()).toContainEqual({
      command: "update_world",
      payload: { patch: { name: "Aldoria II" } },
    }),
  );
});

test("never saves an empty name", async () => {
  await renderSettings();

  fireEvent.change(screen.getByLabelText("Nom"), { target: { value: "  " } });

  expect(screen.getByText(/Le nom ne peut pas être vide/)).toBeTruthy();
  await new Promise((resolve) => setTimeout(resolve, 700));
  expect(updates()).toHaveLength(0);
});

test("the name and description typed are saved before the world closes (#621)", async () => {
  await renderSettings();
  let release = () => {};
  updateHeld = new Promise((resolve) => {
    release = resolve;
  });

  fireEvent.change(screen.getByLabelText("Nom"), { target: { value: "Aldoria II" } });
  fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Un monde." } });
  // Closing waits for the save, also when it was already on its way.
  const closed = vi.fn();
  await act(async () => {
    void flushPendingSaves();
    void flushPendingSaves().then(closed);
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  expect(updates().map((call) => call.payload)).toEqual([
    { patch: { name: "Aldoria II", description: "Un monde." } },
  ]);
  expect(closed).not.toHaveBeenCalled();
  release();
  await waitFor(() => expect(closed).toHaveBeenCalled());
});

test("a description typed just before leaving the section is saved", async () => {
  await renderSettings();

  fireEvent.change(screen.getByLabelText("Description"), {
    target: { value: "Un royaume du nord." },
  });
  // Leaving right away: the pending change is saved without waiting.
  act(() => useUiStore.getState().openWorldSettings("types"));

  await waitFor(() =>
    expect(updates()).toContainEqual({
      command: "update_world",
      payload: { patch: { description: "Un royaume du nord." } },
    }),
  );
});

test("sets the main image through the picker, which becomes the backdrop", async () => {
  await renderSettings();

  fireEvent.click(screen.getByRole("button", { name: "Choisir une image" }));
  fireEvent.doubleClick(await screen.findByRole("option", { name: "Aldoria.png" }));

  await waitFor(() =>
    expect(calls).toContainEqual({
      command: "set_world_main_image",
      payload: { assetId: IMAGE.id },
    }),
  );
  await screen.findByRole("button", { name: "Changer d'image" });
  const backdrop = document.querySelector("div[aria-hidden] > img");
  expect(backdrop?.getAttribute("src")).toBe(`http://bzasset.localhost/${IMAGE.id}`);
});

test("the types and media sections lead to their screens", async () => {
  const { router, dialog } = await renderSettings();

  // Radix tabs are chosen on mouse down (and with the arrow keys).
  fireEvent.mouseDown(within(dialog).getByRole("tab", { name: "Types" }));
  fireEvent.click(await screen.findByRole("button", { name: "Gérer les types" }));
  expect(useUiStore.getState()).toMatchObject({ worldSettings: null, cardTypesOpen: true });

  act(() => useUiStore.setState({ cardTypesOpen: false, worldSettings: "media" }));
  const settings = await screen.findByRole("dialog", { name: "Réglages du monde" });
  expect(await within(settings).findByText("1 fichier")).toBeTruthy();
  fireEvent.click(within(settings).getByRole("button", { name: "Ouvrir la médiathèque" }));
  expect(useUiStore.getState().worldSettings).toBeNull();
  await waitFor(() => expect(router.state.location.pathname).toBe(`/world/${WORLD.id}/media`));
});

test("deleting the world asks for its name, then goes back to the world list", async () => {
  const { router } = await renderSettings();
  act(() => useUiStore.getState().openWorldSettings("preferences"));

  fireEvent.click(await screen.findByRole("button", { name: "Supprimer le monde" }));
  const confirm = await screen.findByRole("alertdialog", { name: "Supprimer « Aldoria » ?" });
  const submit = within(confirm).getByRole("button", { name: "Supprimer le monde" });
  const input = within(confirm).getByLabelText(/tapez le nom du monde/);

  fireEvent.change(input, { target: { value: "aldoria" } });
  expect(submit.hasAttribute("disabled")).toBe(true);
  fireEvent.change(input, { target: { value: "Aldoria " } });
  expect(submit.hasAttribute("disabled")).toBe(false);
  fireEvent.click(submit);

  await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  expect(calls.filter((call) => call.command === "delete_world")).toHaveLength(1);
  // The next world opens without the settings screen.
  expect(useUiStore.getState().worldSettings).toBeNull();
});

test("a failed deletion is said and the world stays open", async () => {
  deleteFails = true;
  const { router } = await renderSettings();
  act(() => useUiStore.getState().openWorldSettings("preferences"));

  fireEvent.click(await screen.findByRole("button", { name: "Supprimer le monde" }));
  const confirm = await screen.findByRole("alertdialog");
  fireEvent.change(within(confirm).getByLabelText(/tapez le nom du monde/), {
    target: { value: "Aldoria" },
  });
  fireEvent.click(within(confirm).getByRole("button", { name: "Supprimer le monde" }));

  expect(await within(confirm).findByRole("alert")).toBeTruthy();
  expect(router.state.location.pathname).toBe(`/world/${WORLD.id}/home`);
});

test("the writing preferences are all on by default and saved when switched", async () => {
  const { dialog } = await renderSettings();
  act(() => useUiStore.getState().openWorldSettings("preferences"));

  const autoLinks = await within(dialog).findByRole("switch", {
    name: "Liens automatiques des mentions",
  });
  for (const name of [
    "Détection d'entités",
    "Liens automatiques des mentions",
    "Animer les nouveaux liens",
  ]) {
    expect(within(dialog).getByRole("switch", { name }).getAttribute("aria-checked")).toBe("true");
  }

  fireEvent.click(autoLinks);

  await waitFor(() =>
    expect(calls).toContainEqual({
      command: "set_world_preferences",
      payload: {
        preferences: { entityDetection: true, autoMentionLinks: false, animateNewLinks: true },
      },
    }),
  );
  await waitFor(() => expect(autoLinks.getAttribute("aria-checked")).toBe("false"));
});

test("the calendar is edited, shown on an example date and saved once valid", async () => {
  const { dialog } = await renderSettings();
  act(() => useUiStore.getState().openWorldSettings("calendar"));

  // 298 × 360 + 71 days after a Monday: a Sunday, in the default week.
  expect(await within(dialog).findByText("Exemple : Dimanche 12 du 3e mois 298")).toBeTruthy();
  const save = within(dialog).getByRole("button", { name: "Enregistrer le calendrier" });
  expect(save.hasAttribute("disabled")).toBe(true);

  fireEvent.click(within(dialog).getByRole("button", { name: "Ajouter une ère" }));
  fireEvent.change(within(dialog).getByLabelText("Abréviation"), { target: { value: "DC" } });
  fireEvent.change(within(dialog).getByLabelText("Nom du mois 3"), {
    target: { value: "Lune de feu" },
  });
  expect(within(dialog).getByText("Exemple : Dimanche 12 Lune de feu 298 DC")).toBeTruthy();

  fireEvent.change(within(dialog).getByLabelText("Jours du mois 1"), { target: { value: "0" } });
  expect(within(dialog).getByText("Un mois compte de 1 à 400 jours.")).toBeTruthy();
  expect(save.hasAttribute("disabled")).toBe(true);
  fireEvent.change(within(dialog).getByLabelText("Jours du mois 1"), { target: { value: "31" } });

  fireEvent.click(save);
  await waitFor(() => {
    const call = calls.find((each) => each.command === "set_world_calendar");
    const calendar = (call?.payload as { calendar: WorldCalendar } | undefined)?.calendar;
    expect(calendar?.eras).toEqual([
      { name: "", abbreviation: "DC", startYear: 0, backwards: false },
    ]);
    expect(calendar?.months[0]?.days).toBe(31);
    expect(calendar?.months[2]?.name).toBe("Lune de feu");
    // The week was not touched: it stays absent (the default one).
    expect(calendar?.week ?? null).toBeNull();
  });
});

test("the week is renamed, resized and anchored, without moving a date", async () => {
  const { dialog } = await renderSettings();
  act(() => useUiStore.getState().openWorldSettings("calendar"));

  // The default week: Monday to Sunday, in the app's language.
  expect(await within(dialog).findByText("Semaine (7 jours)")).toBeTruthy();
  expect((within(dialog).getByLabelText("Nom du jour 1") as HTMLInputElement).value).toBe("Lundi");
  expect((within(dialog).getByLabelText("Nom du jour 7") as HTMLInputElement).value).toBe(
    "Dimanche",
  );
  const reset = within(dialog).getByRole("button", { name: "Du lundi au dimanche" });
  expect(reset.hasAttribute("disabled")).toBe(true);

  // Five days: the names after the fifth go, the example follows.
  fireEvent.click(within(dialog).getByRole("combobox", { name: "Jours par semaine" }));
  fireEvent.click(await screen.findByRole("option", { name: "5" }));
  expect(within(dialog).getByText("Semaine (5 jours)")).toBeTruthy();
  expect(within(dialog).queryByLabelText("Nom du jour 6")).toBeNull();
  fireEvent.change(within(dialog).getByLabelText("Nom du jour 3"), {
    target: { value: "Forgeron" },
  });
  fireEvent.change(within(dialog).getByLabelText("Nom du jour 2"), { target: { value: "" } });
  expect(within(dialog).getByLabelText("Nom du jour 2").getAttribute("placeholder")).toBe("Jour 2");

  // The example date (12 du 3e mois 298) is made a « Forgeron ».
  fireEvent.click(within(dialog).getByRole("combobox", { name: "Son jour de la semaine" }));
  fireEvent.click(await screen.findByRole("option", { name: "Forgeron" }));
  expect(within(dialog).getByText("Exemple : Forgeron 12 du 3e mois 298")).toBeTruthy();
  expect(reset.hasAttribute("disabled")).toBe(false);

  fireEvent.click(within(dialog).getByRole("button", { name: "Enregistrer le calendrier" }));
  await waitFor(() => {
    const call = calls.find((each) => each.command === "set_world_calendar");
    const calendar = (call?.payload as { calendar: WorldCalendar } | undefined)?.calendar;
    expect(calendar?.week?.days).toEqual(["Lundi", "", "Forgeron", "Jeudi", "Vendredi"]);
    // 107 351 days after the year 0's first day: (107 351 + dayZero) mod 5 = 2.
    expect((((107351 + (calendar?.week?.dayZero ?? -1)) % 5) + 5) % 5).toBe(2);
    // The months are untouched: no date moves.
    expect(calendar?.months).toEqual(WORLD.calendar.months);
  });
});
