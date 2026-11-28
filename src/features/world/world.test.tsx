// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { clearMocks, mockConvertFileSrc, mockIPC } from "@tauri-apps/api/mocks";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createAppRouter } from "@/app/router";
import { useUiStore } from "@/app/stores/ui";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { AppSettings, WorldInfo } from "@/lib/bindings";
import { createQueryClient } from "@/lib/query";

const ELDEFLEUR: WorldInfo = {
  id: "w-1",
  name: "Eldefleur",
  path: "C:/Worlds/Eldefleur",
  genre: "fantasy",
  tones: [],
  description: "",
  mainImage: null,
  mainImageFocus: { x: 50, y: 50 },
  theme: { kind: "default" },
  preferences: { entityDetection: true, autoMentionLinks: true, animateNewLinks: true },
  calendar: { eras: [], months: Array.from({ length: 12 }, () => ({ name: "", days: 30 })) },
  storageLimit: null,
  schemaVersion: 1,
  createdAt: "2026-09-20T10:00:00Z",
  lastOpenedAt: "2026-09-25T18:30:00Z",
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
  recentWorlds: [
    {
      path: ELDEFLEUR.path,
      name: ELDEFLEUR.name,
      id: "5f0c4ba6-1f55-4c0e-9d6c-3f1a2a8e6c11",
      genre: "scienceFiction",
      thumbnail: true,
      lastOpenedAt: ELDEFLEUR.lastOpenedAt,
      pinned: false,
    },
  ],
  defaultWorldsDir: null,
};

type Call = { command: string; payload: unknown };
let calls: Call[];
let openWorld: WorldInfo | null;
let missingPaths: string[];

beforeEach(() => {
  mockConvertFileSrc("windows");
  calls = [];
  openWorld = null;
  missingPaths = [];
  mockIPC((command, payload) => {
    calls.push({ command, payload });
    switch (command) {
      case "get_settings":
        return SETTINGS;
      case "current_world":
        return openWorld;
      case "open_world":
        openWorld = ELDEFLEUR;
        return ELDEFLEUR;
      case "create_world": {
        const { name } = payload as { name: string };
        openWorld = { ...ELDEFLEUR, id: "w-new", name };
        return openWorld;
      }
      case "missing_recent_worlds":
        return missingPaths;
      case "remove_recent_world":
        return { ...SETTINGS, recentWorlds: [] };
      case "relocate_recent_world":
        missingPaths = [];
        return {
          ...SETTINGS,
          recentWorlds: SETTINGS.recentWorlds.map((recent) => ({
            ...recent,
            path: (payload as { newPath: string }).newPath,
          })),
        };
      case "plugin:dialog|open":
        return "E:/Mondes/Eldefleur";
      case "default_worlds_dir":
        return "C:/Users/me/Documents/BuilderZ";
      default:
        return undefined;
    }
  });
});

afterEach(() => {
  cleanup();
  clearMocks();
  // The « New world » dialog lives in the UI store: closed for the next test.
  useUiStore.setState({ createWorldOpen: false });
});

async function renderStartScreen() {
  const queryClient = createQueryClient();
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: ["/"] }));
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

// The first test renders the whole router cold (every module imported): give it
// time on the slower CI machines.
test("lists the recent worlds and reopens one on click", { timeout: 20_000 }, async () => {
  const router = await renderStartScreen();

  const recent = await screen.findByRole("button", { name: "Ouvrir Eldefleur" });
  expect(recent.textContent).toContain("Science-fiction");
  expect(recent.querySelector("img")?.getAttribute("src")).toMatch(
    /^http:\/\/bzthumb\.localhost\/5f0c4ba6-1f55-4c0e-9d6c-3f1a2a8e6c11\?v=/,
  );

  await act(async () => {
    fireEvent.click(recent);
  });

  await waitFor(() => expect(router.state.location.pathname).toBe("/world/w-1/home"));
  expect(calls.find((call) => call.command === "open_world")?.payload).toMatchObject({
    path: ELDEFLEUR.path,
  });
});

test("creates a world in the default location and opens it", async () => {
  const router = await renderStartScreen();

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Créer un monde" }));
  });
  const location = await screen.findByLabelText("Emplacement");
  await waitFor(() =>
    expect((location as HTMLInputElement).value).toBe("C:/Users/me/Documents/BuilderZ"),
  );

  fireEvent.change(screen.getByLabelText("Nom"), { target: { value: "Terres du Nord" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Créer" }));
  });

  await waitFor(() => expect(router.state.location.pathname).toBe("/world/w-new/home"));
  expect(calls.find((call) => call.command === "create_world")?.payload).toMatchObject({
    parentDir: "C:/Users/me/Documents/BuilderZ",
    name: "Terres du Nord",
    genre: "fantasy",
    // No theme picked yet (ADR 0015): the default one.
    theme: null,
  });
});

test("creates a world of the chosen genre", async () => {
  const router = await renderStartScreen();

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Créer un monde" }));
  });
  await waitFor(() =>
    expect((screen.getByLabelText("Emplacement") as HTMLInputElement).value).not.toBe(""),
  );
  fireEvent.change(screen.getByLabelText("Nom"), { target: { value: "Nébuleuse" } });

  const genres = screen.getByRole("radiogroup", { name: "Genre" });
  expect(screen.getByRole("radio", { name: "Fantasy" }).getAttribute("aria-checked")).toBe("true");
  const scienceFiction = screen.getByRole("radio", { name: "Science-fiction" });
  await act(async () => {
    fireEvent.click(scienceFiction);
  });
  expect(scienceFiction.getAttribute("aria-checked")).toBe("true");
  expect(genres.textContent).toContain("Romance");

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Créer" }));
  });

  await waitFor(() => expect(router.state.location.pathname).toBe("/world/w-new/home"));
  expect(calls.find((call) => call.command === "create_world")?.payload).toMatchObject({
    name: "Nébuleuse",
    genre: "scienceFiction",
  });
});

test("each navigation is announced and titles the window", async () => {
  const router = await renderStartScreen();
  await waitFor(() => expect(document.title).toBe("Mondes · Atlasaga"));
  await act(async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Ouvrir Eldefleur" }));
  });
  await waitFor(() => expect(router.state.location.pathname).toBe("/world/w-1/home"));
  // The polite announcer of the navigation (the Home's blocks have their own
  // live region, for moving them).
  await waitFor(() =>
    expect(
      screen
        .getAllByRole("status")
        .filter((status) => status.getAttribute("aria-live") === "polite")
        .map((status) => status.textContent),
    ).toEqual(["Page : Bienvenue dans Eldefleur"]),
  );
  expect(document.title).toBe("Bienvenue dans Eldefleur · Atlasaga");
  // The button clicked is gone: the focus is on the new page's title.
  expect(document.activeElement).toBe(
    screen.getByRole("heading", { name: "Bienvenue dans Eldefleur" }),
  );
});

test("asks for a name on the spot, and sends the id of the previewed atlas", async () => {
  await renderStartScreen();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Créer un monde" }));
  });
  await waitFor(() =>
    expect((screen.getByLabelText("Emplacement") as HTMLInputElement).value).not.toBe(""),
  );
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Créer" }));
  });
  const name = screen.getByLabelText("Nom");
  expect(name.getAttribute("aria-invalid")).toBe("true");
  expect(screen.getByText("Donnez un nom à votre monde.")).toBeDefined();
  expect(calls.some((call) => call.command === "create_world")).toBe(false);

  fireEvent.change(name, { target: { value: "Brume" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Créer" }));
  });
  const payload = calls.find((call) => call.command === "create_world")?.payload as {
    id: string;
  };
  expect(payload.id).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
});

test("after a world is created, the next one starts blank with a new id", async () => {
  const router = await renderStartScreen();
  const create = async (name: string) => {
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Créer un monde" }));
    });
    const field = (await screen.findByLabelText("Nom")) as HTMLInputElement;
    await waitFor(() =>
      expect((screen.getByLabelText("Emplacement") as HTMLInputElement).value).not.toBe(""),
    );
    expect(field.value).toBe("");
    fireEvent.change(field, { target: { value: name } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Créer" }));
    });
    await waitFor(() => expect(router.state.location.pathname).toBe("/world/w-new/home"));
  };
  await create("Brume");
  await act(async () => {
    await router.navigate({ to: "/" });
  });
  await create("Givre");
  const ids = calls
    .filter((call) => call.command === "create_world")
    .map((call) => (call.payload as { id: string }).id);
  expect(ids).toHaveLength(2);
  expect(ids[0]).not.toBe(ids[1]);
});

test("tones are chosen beside the genre, six at most", async () => {
  await renderStartScreen();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Créer un monde" }));
  });
  await waitFor(() =>
    expect((screen.getByLabelText("Emplacement") as HTMLInputElement).value).not.toBe(""),
  );
  fireEvent.change(screen.getByLabelText("Nom"), { target: { value: "Cendres" } });
  // Folded at first, as the choice is optional; the focus follows when unfolded.
  fireEvent.click(screen.getByRole("button", { name: "Ajouter des tonalités" }));
  const tones = screen.getByRole("group", { name: "Tonalités" });
  expect(document.activeElement).toBe(within(tones).getAllByRole("button")[0]);
  for (const name of ["Grimdark", "Mythologie", "Épique", "Horreur", "Survie", "Mystère"]) {
    fireEvent.click(within(tones).getByRole("button", { name }));
  }
  expect(within(tones).getByRole("button", { name: "Grimdark" }).getAttribute("aria-pressed")).toBe(
    "true",
  );
  // Six chosen: the others wait.
  expect((within(tones).getByRole("button", { name: "Cozy" }) as HTMLButtonElement).disabled).toBe(
    true,
  );
  fireEvent.click(within(tones).getByRole("button", { name: "Mystère" }));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Créer" }));
  });
  expect(calls.find((call) => call.command === "create_world")?.payload).toMatchObject({
    tones: ["grimdark", "mythology", "epic", "horror", "survival"],
  });
});

test("says under the location when its folder already holds something", async () => {
  mockIPC((command) => {
    if (command === "get_settings") return SETTINGS;
    if (command === "default_worlds_dir") return "C:/Users/me/Documents/BuilderZ";
    if (command === "create_world") {
      throw { code: "world_already_exists", message: "C:/Users/me/Documents/BuilderZ/Brume" };
    }
    return null;
  });
  await renderStartScreen();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Créer un monde" }));
  });
  const location = await screen.findByLabelText("Emplacement");
  await waitFor(() => expect((location as HTMLInputElement).value).not.toBe(""));
  fireEvent.change(screen.getByLabelText("Nom"), { target: { value: "Brume" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Créer" }));
  });
  await waitFor(() => expect(location.getAttribute("aria-invalid")).toBe("true"));
  expect(location.getAttribute("aria-describedby")).toBeTruthy();
  expect(screen.getByText(/Ce dossier n'est pas vide/)).toBeDefined();
});

test("shows a translated error when a world cannot be opened", async () => {
  mockIPC((command) => {
    if (command === "get_settings") return SETTINGS;
    if (command === "open_world") {
      throw { code: "world_invalid", message: "world.json is missing" };
    }
    return null;
  });
  await renderStartScreen();

  await act(async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Ouvrir Eldefleur" }));
  });

  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("n'est pas un monde Atlasaga valide");
});

test("a world whose folder moved is flagged and can be relocated", async () => {
  missingPaths = [ELDEFLEUR.path];
  await renderStartScreen();

  const card = await screen.findByRole("button", { name: "Relocaliser Eldefleur" });
  expect(card.textContent).toContain("Introuvable");

  await act(async () => {
    fireEvent.click(card);
  });

  await waitFor(() =>
    expect(calls.find((call) => call.command === "relocate_recent_world")?.payload).toEqual({
      oldPath: ELDEFLEUR.path,
      newPath: "E:/Mondes/Eldefleur",
    }),
  );
  expect(await screen.findByRole("button", { name: "Ouvrir Eldefleur" })).toBeTruthy();
});

test("relocating onto another world's folder explains it and keeps the list", async () => {
  missingPaths = [ELDEFLEUR.path];
  mockIPC((command) => {
    if (command === "get_settings") return SETTINGS;
    if (command === "missing_recent_worlds") return missingPaths;
    if (command === "plugin:dialog|open") return "E:/Mondes/Autre";
    if (command === "relocate_recent_world") {
      throw { code: "wrong_world", message: "E:/Mondes/Autre" };
    }
    return null;
  });
  await renderStartScreen();

  await act(async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Relocaliser Eldefleur" }));
  });

  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("Ce dossier contient un autre monde");
  expect(alert.textContent).toContain("E:/Mondes/Autre");
  expect(screen.getByRole("button", { name: "Relocaliser Eldefleur" })).toBeTruthy();
});

test("removing a world from the list asks for confirmation first", async () => {
  await renderStartScreen();

  await act(async () => {
    fireEvent.pointerDown(await screen.findByRole("button", { name: "Actions pour Eldefleur" }), {
      button: 0,
      pointerType: "mouse",
    });
  });
  await act(async () => {
    fireEvent.click(await screen.findByRole("menuitem", { name: "Retirer de la liste" }));
  });

  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toContain("son dossier et tout son contenu restent sur le disque");
  expect(calls.some((call) => call.command === "remove_recent_world")).toBe(false);

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Retirer de la liste" }));
  });

  expect(calls.find((call) => call.command === "remove_recent_world")?.payload).toEqual({
    path: ELDEFLEUR.path,
  });
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "Ouvrir Eldefleur" })).toBeNull(),
  );
});
