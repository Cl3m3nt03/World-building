// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { clearMocks, mockConvertFileSrc, mockIPC } from "@tauri-apps/api/mocks";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createAppRouter } from "@/app/router";
import { useUiStore } from "@/app/stores/ui";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { AppSettings, Card, CardType, WorldInfo } from "@/lib/bindings";
import { flushPendingSaves } from "@/lib/pendingSaves";
import { createQueryClient } from "@/lib/query";

const WORLD: WorldInfo = {
  id: "demo",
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
  schemaVersion: 5,
  createdAt: "2026-09-27T10:00:00Z",
  lastOpenedAt: "2026-09-27T10:00:00Z",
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

function cardType(id: string, name: string, extra: Partial<CardType> = {}): CardType {
  return {
    id,
    parentId: null,
    name,
    icon: "user",
    color: "blue",
    guidedTemplate: [],
    orientation: "portrait",
    canvasFormat: "standard",
    templateOnCreate: true,
    sortOrder: 0,
    ...extra,
  };
}

const TYPES = [
  cardType("character", "Personnage"),
  cardType("place", "Lieu", { icon: "map-pin", color: "green", orientation: "landscape" }),
  cardType("city", "Ville", { parentId: "place", icon: "map-pin", color: "green" }),
  cardType("faction", "Faction", {
    guidedTemplate: [
      { title: "Objectifs", prompt: "Que veut cette faction ?" },
      { title: "Membres", prompt: "" },
    ],
  }),
  // A subtype without a template of its own: its type's.
  cardType("guild", "Guilde", { parentId: "faction" }),
  cardType("lore", "Lore", {
    guidedTemplate: [{ title: "Résumé", prompt: "" }],
    templateOnCreate: false,
  }),
];

type Call = { command: string; payload: unknown };
let calls: Call[];
let cards: Map<string, Card>;
/** Saved contents, by card id. */
let contents: Map<string, string>;
let contentSaveFails: boolean;
/** A command that fails, to check how its error shows. */
let mockFailure: string | null;

function newCard(id: string, title: string, typeId: string): Card {
  return {
    id,
    title,
    typeId,
    imageAssetId: null,
    imageFocus: { x: 50, y: 50 },
    aliases: [],
    createdAt: "2026-09-27T10:00:00Z",
    updatedAt: "2026-09-27T10:00:00Z",
    trashedAt: null,
  };
}

function update(id: string, change: Partial<Card>) {
  const card = { ...(cards.get(id) as Card), ...change };
  cards.set(id, card);
  return card;
}

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  mockConvertFileSrc("windows");
  useUiStore.setState({ focusCardTitle: null, cardTypesOpen: false });
  calls = [];
  cards = new Map([["aragorn", newCard("aragorn", "Aragorn", "character")]]);
  contents = new Map();
  contentSaveFails = false;
  mockFailure = null;
  mockIPC((command, payload) => {
    calls.push({ command, payload });
    if (command === mockFailure) throw { kind: "database", message: "locked" };
    const args = payload as Record<string, unknown>;
    switch (command) {
      case "current_world":
        return WORLD;
      case "get_sidebar_state":
        return {};
      case "get_settings":
        return SETTINGS;
      case "list_card_types":
        return TYPES;
      case "get_card":
        return cards.get(args.id as string);
      case "document_tree":
        return {
          folders: [],
          documents: [...cards.values()]
            .filter((card) => card.trashedAt === null)
            .map((card, index) => ({
              id: card.id,
              kind: "card",
              title: card.title,
              folderId: null,
              parentId: null,
              sortOrder: index,
              pinnedOrder: null,
              createdAt: card.createdAt,
              typeId: card.typeId,
              imageAssetId: null,
            })),
        };
      case "list_documents":
        // A map in the trash.
        return args.filter && (args.filter as { kind?: string; trashed?: boolean }).trashed === true
          ? [
              {
                id: "arda",
                kind: "map",
                title: "Arda",
                createdAt: "x",
                updatedAt: "x",
                openedAt: null,
                trashedAt: "x",
              },
            ]
          : [];
      case "list_cards":
        return [...cards.values()].filter((card) => (card.trashedAt !== null) === args.trashed);
      case "get_card_content":
        return contents.get(args.id as string) ?? "[]";
      case "set_card_content":
        if (contentSaveFails) throw new Error("disk full");
        contents.set(args.id as string, args.content as string);
        return null;
      case "create_card": {
        const card = newCard("new", args.title as string, args.typeId as string);
        cards.set(card.id, card);
        return card;
      }
      case "rename_document":
        update(args.id as string, { title: args.title as string });
        return {};
      case "set_card_type":
        return update(args.id as string, { typeId: args.typeId as string });
      case "set_card_aliases":
        return update(args.id as string, { aliases: args.aliases as string[] });
      case "trash_document":
        return {
          document: update(args.id as string, { trashedAt: "2026-09-27T11:00:00Z" }),
          undo: { place: { kind: "root" }, index: 0, children: [] },
        };
      case "undo_trash_document":
        return update(args.id as string, { trashedAt: null });
      case "restore_document":
        return update(args.id as string, { trashedAt: null });
      case "delete_document":
        cards.delete(args.id as string);
        return null;
      case "empty_trash": {
        const trashed = [...cards.values()].filter((card) => card.trashedAt !== null);
        for (const card of trashed) cards.delete(card.id);
        return trashed.length;
      }
      default:
        return undefined;
    }
  });
});

afterEach(() => {
  cleanup();
  clearMocks();
  vi.restoreAllMocks();
});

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

const callsOf = (command: string) => calls.filter((call) => call.command === command);

/** Opens a Radix menu the keyboard way (Enter on its focused trigger). */
/** Opens a menu (Enter on its trigger) or the type picker (a popover, opened by a click). */
async function openMenu(trigger: HTMLElement) {
  await act(async () => {
    if (trigger.getAttribute("aria-haspopup") === "menu") {
      trigger.focus();
      fireEvent.keyDown(trigger, { key: "Enter" });
    } else {
      fireEvent.click(trigger);
    }
  });
}

test("the Card tile creates a card of the chosen type and opens it, title selected", async () => {
  const router = await renderAt("/world/demo/world");

  await openMenu(screen.getByRole("button", { name: "Fiche" }));
  await act(async () => {
    fireEvent.click(await screen.findByRole("option", { name: "Ville" }));
  });

  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world/card/new"));
  expect(callsOf("create_card")[0]?.payload).toEqual({ typeId: "city", title: "Ville sans nom" });
  const title = (await screen.findByLabelText("Nom de la fiche")) as HTMLInputElement;
  await waitFor(() => expect(document.activeElement).toBe(title));
  expect(title.value).toBe("Ville sans nom");
});

test("a card created from another card's page opens with its whole title selected", async () => {
  const router = await renderAt("/world/demo/world/card/aragorn");
  const previous = (await screen.findByLabelText("Nom de la fiche")) as HTMLInputElement;
  await waitFor(() => expect(previous.value).toBe("Aragorn"));

  await openMenu(screen.getByRole("button", { name: "Nouvelle fiche" }));
  await act(async () => {
    fireEvent.click(await screen.findByRole("option", { name: "Lieu" }));
  });

  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world/card/new"));
  const title = (await screen.findByLabelText("Nom de la fiche")) as HTMLInputElement;
  await waitFor(() => expect(document.activeElement).toBe(title));
  // A field of its own: the previous card's field, updated to the new title
  // after the selection, would leave the caret at the end (typing appended).
  expect(title).not.toBe(previous);
  expect(title.value).toBe("Lieu sans nom");
  expect([title.selectionStart, title.selectionEnd]).toEqual([0, title.value.length]);
});

test("the creation menu offers to make a new type", async () => {
  await renderAt("/world/demo/world");

  await openMenu(screen.getByRole("button", { name: "Fiche" }));
  await act(async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Nouveau type" }));
  });

  expect(useUiStore.getState().cardTypesOpen).toBe(true);
});

test("the type picker filters as typed and creates with Enter", async () => {
  await renderAt("/world/demo/world");
  await openMenu(screen.getByRole("button", { name: "Fiche" }));
  const search = await screen.findByRole("combobox", { name: "Rechercher un type" });
  await waitFor(() => expect(document.activeElement).toBe(search));
  fireEvent.change(search, { target: { value: "vil" } });
  // The subtype brings its type along; the first match is active.
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
    "Lieu",
    "Ville",
  ]);
  fireEvent.keyDown(search, { key: "ArrowDown" });
  await act(async () => {
    fireEvent.keyDown(search, { key: "Enter" });
  });
  await waitFor(() =>
    expect(callsOf("create_card")[0]?.payload).toEqual({ typeId: "city", title: "Ville sans nom" }),
  );
});

test("the card page renames the card as typed", async () => {
  await renderAt("/world/demo/world/card/aragorn");
  const title = await screen.findByLabelText("Nom de la fiche");

  fireEvent.change(title, { target: { value: "Aragorn II" } });
  fireEvent.blur(title);

  await waitFor(() =>
    expect(callsOf("rename_document")[0]?.payload).toEqual({ id: "aragorn", title: "Aragorn II" }),
  );
});

test("a title typed, then the card left before the pause and without a blur, is saved (#614)", async () => {
  const router = await renderAt("/world/demo/world/card/aragorn");
  const title = await screen.findByLabelText("Nom de la fiche");

  fireEvent.change(title, { target: { value: "Aragorn II" } });
  // No blur, and before the pause that saves: another page takes the field away.
  await act(() => router.navigate({ to: "/world/$worldId/world", params: { worldId: "demo" } }));

  await waitFor(() => expect(callsOf("rename_document")).toHaveLength(1));
  expect(callsOf("rename_document")[0]?.payload).toEqual({ id: "aragorn", title: "Aragorn II" });
});

test("a title saved on blur is not sent again when the card is left (#614)", async () => {
  const router = await renderAt("/world/demo/world/card/aragorn");
  const title = await screen.findByLabelText("Nom de la fiche");

  fireEvent.change(title, { target: { value: "Aragorn II" } });
  fireEvent.blur(title);
  await act(() => router.navigate({ to: "/world/$worldId/world", params: { worldId: "demo" } }));
  await act(() => flushPendingSaves());

  expect(callsOf("rename_document")).toHaveLength(1);
});

test("changes the type, adds and removes aliases", async () => {
  await renderAt("/world/demo/world/card/aragorn");

  await openMenu(await screen.findByRole("button", { name: "Type : Personnage. Changer le type" }));
  await act(async () => {
    fireEvent.click(await screen.findByRole("option", { name: "Ville" }));
  });
  expect(
    await screen.findByRole("button", { name: "Type : Lieu › Ville. Changer le type" }),
  ).toBeTruthy();

  const alias = screen.getByLabelText("Nouvel alias");
  fireEvent.change(alias, { target: { value: "Grands-Pas" } });
  fireEvent.click(screen.getByRole("button", { name: "Ajouter" }));
  expect(await screen.findByRole("button", { name: "Retirer l'alias Grands-Pas" })).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Retirer l'alias Grands-Pas" }));
  await waitFor(() => expect(callsOf("set_card_aliases")).toHaveLength(2));
  expect(callsOf("set_card_aliases").map((call) => call.payload)).toEqual([
    { id: "aragorn", aliases: ["Grands-Pas"] },
    { id: "aragorn", aliases: [] },
  ]);
});

test("the eye beside the type shows or hides the card in the wiki", async () => {
  await renderAt("/world/demo/world/card/aragorn");
  const eye = await screen.findByRole("button", { name: "Visible dans le wiki" });
  expect(eye.getAttribute("aria-pressed")).toBe("false");
  await act(async () => {
    fireEvent.click(eye);
  });
  expect(callsOf("set_wiki_visible")[0]?.payload).toEqual({ id: "aragorn", visible: true });
});

test("moving a card to the trash goes back to the empty workspace", async () => {
  const router = await renderAt("/world/demo/world/card/aragorn");

  await openMenu(await screen.findByRole("button", { name: "Actions de la fiche" }));
  await act(async () => {
    fireEvent.click(await screen.findByRole("menuitem", { name: "Mettre à la corbeille" }));
  });

  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world"));
  expect(callsOf("trash_document")[0]?.payload).toEqual({ id: "aragorn" });
});

test("a card moved to the trash says so, and its notification undoes it and reopens the card (#604)", async () => {
  const router = await renderAt("/world/demo/world/card/aragorn");

  await openMenu(await screen.findByRole("button", { name: "Actions de la fiche" }));
  await act(async () => {
    fireEvent.click(await screen.findByRole("menuitem", { name: "Mettre à la corbeille" }));
  });
  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world"));

  // Nothing was asked first: the card is in the trash, and the notification says it.
  expect(screen.queryByRole("alertdialog")).toBeNull();
  const notification = (await screen.findByText("« Aragorn » est dans la corbeille")).closest(
    "li",
  ) as HTMLElement;
  // Reachable with F8, and named for what it does.
  expect(screen.getByRole("region", { name: "Notifications (F8)" })).toBeTruthy();
  const undo = within(notification).getByRole("button", { name: "Annuler" });
  // What screen readers hear in place of the button's label.
  expect(
    notification
      .querySelector("[data-radix-toast-announce-alt]")
      ?.getAttribute("data-radix-toast-announce-alt"),
  ).toBe("Annuler : sortir « Aragorn » de la corbeille");

  await act(async () => {
    fireEvent.click(undo);
  });
  await waitFor(() =>
    expect(callsOf("undo_trash_document")[0]?.payload).toEqual({
      id: "aragorn",
      undo: { place: { kind: "root" }, index: 0, children: [] },
    }),
  );
  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/world/demo/world/card/aragorn"),
  );
  expect(cards.get("aragorn")?.trashedAt).toBeNull();
});

test("an undo that fails says so in a notification (#604)", async () => {
  const router = await renderAt("/world/demo/world/card/aragorn");
  await openMenu(await screen.findByRole("button", { name: "Actions de la fiche" }));
  await act(async () => {
    fireEvent.click(await screen.findByRole("menuitem", { name: "Mettre à la corbeille" }));
  });
  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world"));
  const notification = (await screen.findByText("« Aragorn » est dans la corbeille")).closest(
    "li",
  ) as HTMLElement;

  mockFailure = "undo_trash_document";
  await act(async () => {
    fireEvent.click(within(notification).getByRole("button", { name: "Annuler" }));
  });

  expect(
    await screen.findByText(
      "« Aragorn » n'a pas pu sortir de la corbeille. Ouvrez la corbeille pour le restaurer.",
    ),
  ).toBeTruthy();
  expect(router.state.location.pathname).toBe("/world/demo/world");
});

test("the sidebar lists the cards and highlights the open one", async () => {
  cards.set("bree", newCard("bree", "Bree", "city"));
  const router = await renderAt("/world/demo/world/card/aragorn");

  const tree = await screen.findByRole("tree", { name: "Documents du monde" });
  const items = await waitFor(() => {
    const found = Array.from(tree.querySelectorAll<HTMLElement>("[role=treeitem]"));
    expect(found).toHaveLength(2);
    return found;
  });
  expect(items.map((item) => item.textContent)).toEqual(["Aragorn", "Bree"]);
  expect(items.map((item) => item.getAttribute("aria-selected"))).toEqual(["true", "false"]);

  await act(async () => {
    fireEvent.click(items[1] as HTMLElement);
  });
  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world/card/bree"));
});

test("a right click in the sidebar and the New card button open the creation menu", async () => {
  await renderAt("/world/demo/world");
  const sidebar = await screen.findByRole("complementary", { name: "Barre latérale" });

  await act(async () => {
    fireEvent.contextMenu(sidebar.querySelector("[role=tree], p") as HTMLElement);
  });
  expect(await screen.findByRole("menuitem", { name: "Personnage" })).toBeTruthy();
  await act(async () => {
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  });

  await openMenu(screen.getByRole("button", { name: "Nouvelle fiche" }));
  await act(async () => {
    fireEvent.click(await screen.findByRole("option", { name: "Lieu" }));
  });
  await waitFor(() =>
    expect(callsOf("create_card")[0]?.payload).toEqual({ typeId: "place", title: "Lieu sans nom" }),
  );
});

test("the trash restores, deletes for good and empties after confirmation", async () => {
  cards.set("gollum", { ...newCard("gollum", "Gollum", "character"), trashedAt: "x" });
  cards.set("saruman", { ...newCard("saruman", "Saroumane", "character"), trashedAt: "x" });
  cards.set("smaug", { ...newCard("smaug", "Smaug", "character"), trashedAt: "x" });
  await renderAt("/world/demo/world");

  fireEvent.click(await screen.findByRole("button", { name: "Corbeille" }));
  fireEvent.click(await screen.findByRole("button", { name: "Restaurer Gollum" }));
  await waitFor(() => expect(callsOf("restore_document")[0]?.payload).toEqual({ id: "gollum" }));

  // Deleting one item for good asks first (#604); cancelling keeps it, with the focus back.
  const deleteSaruman = screen.getByRole("button", { name: "Supprimer définitivement Saroumane" });
  fireEvent.click(deleteSaruman);
  expect((await screen.findByRole("alert")).textContent).toBe(
    "Supprimer « Saroumane » définitivement ?",
  );
  const cancel = screen.getByRole("button", { name: "Annuler" });
  expect(document.activeElement).toBe(cancel);
  fireEvent.click(cancel);
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Supprimer définitivement Saroumane" }),
    ),
  );
  expect(callsOf("delete_document")).toHaveLength(0);

  fireEvent.click(screen.getByRole("button", { name: "Supprimer définitivement Saroumane" }));
  fireEvent.click(await screen.findByRole("button", { name: "Supprimer" }));
  await waitFor(() => expect(callsOf("delete_document")[0]?.payload).toEqual({ id: "saruman" }));

  await screen.findByRole("button", { name: "Restaurer Smaug" });
  await waitFor(() => expect(screen.queryByText("Saroumane")).toBeNull());
  // A trashed map is listed too, and restored like a card (#195).
  fireEvent.click(screen.getByRole("button", { name: "Restaurer Arda" }));
  await waitFor(() => expect(callsOf("restore_document")[1]?.payload).toEqual({ id: "arda" }));
  fireEvent.click(screen.getByRole("button", { name: "Vider la corbeille" }));
  expect((await screen.findByRole("alert")).textContent).toBe(
    "Supprimer définitivement les 2 éléments de la corbeille ?",
  );
  fireEvent.click(screen.getByRole("button", { name: "Vider définitivement" }));
  await waitFor(() => expect(callsOf("empty_trash")).toHaveLength(1));
});

/** Creates a card of `type` from the World "Card" tile and waits for it to open. */
async function createFromTile(type: string) {
  const router = await renderAt("/world/demo/world");
  await openMenu(screen.getByRole("button", { name: "Fiche" }));
  await act(async () => {
    fireEvent.click(await screen.findByRole("option", { name: type }));
  });
  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world/card/new"));
}

/** Section titles of the saved content of the new card. */
function savedHeadings(): string[] {
  const blocks = JSON.parse(contents.get("new") ?? "[]") as {
    doc?: { content?: { type: string; content?: { text: string }[] }[] };
  }[];
  return blocks.flatMap((block) =>
    (block.doc?.content ?? [])
      .filter((node) => node.type === "heading")
      .map((node) => (node.content ?? []).map((child) => child.text).join("")),
  );
}

test("a new card starts with its type's template, saved before it opens", async () => {
  await createFromTile("Faction");

  // Saved once, right after the creation and before the card opened.
  const order = calls.map((call) => call.command);
  expect(order.indexOf("set_card_content")).toBeGreaterThan(order.indexOf("create_card"));
  expect(callsOf("set_card_content")).toHaveLength(1);
  expect(savedHeadings()).toEqual(["Objectifs", "Membres"]);
  expect(await screen.findByRole("heading", { level: 2, name: "Objectifs" })).toBeTruthy();
  expect(screen.getByRole("heading", { level: 2, name: "Membres" })).toBeTruthy();
  // The title keeps the focus, selected to be typed over.
  const title = (await screen.findByLabelText("Nom de la fiche")) as HTMLInputElement;
  await waitFor(() => expect(document.activeElement).toBe(title));
});

test("a subtype without a template of its own starts with its type's", async () => {
  await createFromTile("Guilde");
  await waitFor(() => expect(savedHeadings()).toEqual(["Objectifs", "Membres"]));
});

test("a type with the template on creation off gives an empty card", async () => {
  await createFromTile("Lore");
  await screen.findByLabelText("Nom de la fiche");
  expect(callsOf("set_card_content")).toHaveLength(0);
});

test("a type without a template gives an empty card", async () => {
  await createFromTile("Personnage");
  await screen.findByLabelText("Nom de la fiche");
  expect(callsOf("set_card_content")).toHaveLength(0);
});

test("the card still opens when its template cannot be saved", async () => {
  contentSaveFails = true;
  await createFromTile("Faction");
  expect(callsOf("set_card_content")).toHaveLength(1);
  expect(vi.mocked(console.warn)).toHaveBeenCalledWith(
    "Cannot apply the template to the new card",
    expect.anything(),
  );
});
