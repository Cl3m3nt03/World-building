// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { documentKeys } from "@/features/cards";
import type { TreeDocument } from "@/lib/bindings";
import {
  DOCUMENTS,
  renderAt,
  setUpWorld,
  state,
  T1,
  T2,
  tab,
  tearDownWorld,
  world,
} from "./testWorld";

const T3 = "00000000-0000-4000-8000-000000000003";
const TEXT = JSON.stringify([
  { id: "t1", type: "text", doc: { type: "doc", content: [{ type: "paragraph" }] } },
]);

/** The live documents, as the Rust holds them; texts saved, by card. */
let live: TreeDocument[];
let texts: Record<string, string>;
let failSaves: boolean;

beforeEach(() => {
  setUpWorld();
  world.saved = {
    tabs: [
      { id: T1, document: "aragorn" },
      { id: T2, document: "boromir" },
      { id: T3, document: "gimli" },
    ],
    active: T2,
  };
  live = [...DOCUMENTS];
  texts = {};
  failSaves = false;
  world.extra = (command, args) => {
    switch (command) {
      case "document_tree":
        return { folders: [], documents: live };
      case "trash_document": {
        const trashed = live.find((document) => document.id === args.id);
        live = live.filter((document) => document.id !== args.id);
        return {
          document: { id: args.id, title: trashed?.title ?? "" },
          undo: { place: { kind: "root" }, index: 0, children: [] },
        };
      }
      case "undo_trash_document": {
        const back = DOCUMENTS.find((document) => document.id === args.id);
        if (back) live = [...live, back];
        return { id: args.id };
      }
      case "get_card_content":
        return texts[args.id as string] ?? TEXT;
      case "set_card_content":
        if (failSaves) throw new Error("disk full");
        texts[args.id as string] = args.content as string;
        return null;
      default:
        return undefined;
    }
  };
});
afterEach(tearDownWorld);

const documents = () => state().tabs.map((item) => item.document);
const row = (name: string) =>
  within(screen.getByRole("tree", { name: "Documents du monde" })).getByRole("treeitem", {
    name,
  });

async function openWorld() {
  const router = await renderAt("/world/demo/world/card/boromir");
  await screen.findByRole("tree", { name: "Documents du monde" });
  return router;
}

/** The text of the open card, once the card named `title` is the one shown. */
async function cardText(title: string) {
  await waitFor(() =>
    expect((screen.getByLabelText("Nom de la fiche") as HTMLInputElement).value).toBe(title),
  );
  return (await screen.findByRole("textbox", { name: "Bloc de texte 1" })).textContent;
}

async function typeInCard(text: string) {
  const dom = await screen.findByRole("textbox", { name: "Bloc de texte 1" });
  const editor = (dom as HTMLElement & { editor: Editor }).editor;
  act(() => {
    editor.commands.insertContent(text);
  });
}

test("trashing the open document closes its tab and shows its neighbour; « Annuler » brings it back", async () => {
  const router = await openWorld();
  row("Boromir").focus();

  fireEvent.keyDown(row("Boromir"), { key: "Delete" });

  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world/card/gimli"));
  expect(documents()).toEqual(["aragorn", "gimli"]);
  const notification = await screen.findByText("« Boromir » est dans la corbeille");
  fireEvent.click(
    within(notification.closest("li") as HTMLElement).getByRole("button", { name: "Annuler" }),
  );

  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/world/demo/world/card/boromir"),
  );
  expect(documents()).toEqual(["aragorn", "boromir", "gimli"]);
  expect(state().active).toBe(T2);
});

test("trashing a document in another tab closes that tab only", async () => {
  const router = await openWorld();
  row("Gimli").focus();

  fireEvent.keyDown(row("Gimli"), { key: "Delete" });

  await waitFor(() => expect(documents()).toEqual(["aragorn", "boromir"]));
  expect(router.state.location.pathname).toBe("/world/demo/world/card/boromir");
  expect(state().active).toBe(T2);
});

test("« Annuler » after showing another document brings the tab back without leaving it", async () => {
  const router = await openWorld();
  row("Boromir").focus();
  fireEvent.keyDown(row("Boromir"), { key: "Delete" });
  await waitFor(() => expect(documents()).toEqual(["aragorn", "gimli"]));
  fireEvent.click(tab("Aragorn"));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/world/demo/world/card/aragorn"),
  );

  const notification = await screen.findByText("« Boromir » est dans la corbeille");
  fireEvent.click(
    within(notification.closest("li") as HTMLElement).getByRole("button", { name: "Annuler" }),
  );

  await waitFor(() => expect(documents()).toEqual(["aragorn", "boromir", "gimli"]));
  expect(state().active).toBe(T1);
  expect(router.state.location.pathname).toBe("/world/demo/world/card/aragorn");
});

test("a document gone from the world another way loses its tab", async () => {
  const router = await openWorld();
  await waitFor(() => expect(row("Gimli")).toBeTruthy());

  // Its folder put in the trash, say: it leaves the live documents, and the
  // list is read again.
  live = live.filter((document) => document.id !== "gimli");
  await act(() =>
    router.options.context.queryClient.invalidateQueries({ queryKey: documentKeys.all() }),
  );

  await waitFor(() => expect(documents()).toEqual(["aragorn", "boromir"]));
  expect(router.state.location.pathname).toBe("/world/demo/world/card/boromir");
});

test("text typed just before switching tab is saved, and is there on coming back (#586)", async () => {
  const router = await openWorld();
  await typeInCard("Fils de Denethor");

  // At once: the editor leaves, and saves on its way out.
  fireEvent.click(tab("Aragorn"));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/world/demo/world/card/aragorn"),
  );
  await waitFor(() => expect(texts.boromir).toContain("Fils de Denethor"));

  fireEvent.click(tab("Boromir"));
  expect(await cardText("Boromir")).toBe("Fils de Denethor");
});

test("text typed just before Ctrl+W is saved, and Ctrl+Shift+T shows it", async () => {
  const router = await openWorld();
  await typeInCard("Capitaine de la Tour Blanche");

  await act(() => fireEvent.keyDown(window, { key: "w", ctrlKey: true }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/world/demo/world/card/gimli"));
  await waitFor(() => expect(texts.boromir).toContain("Capitaine de la Tour Blanche"));

  await act(() => fireEvent.keyDown(window, { key: "T", ctrlKey: true, shiftKey: true }));
  expect(await cardText("Boromir")).toBe("Capitaine de la Tour Blanche");
});

test("a save that fails once its tab is left says so, with a way back", async () => {
  const router = await openWorld();
  failSaves = true;
  await typeInCard("Perdu ?");

  fireEvent.click(tab("Gimli"));

  const message = await screen.findByText("Le texte de « Boromir » n'a pas pu être enregistré.");
  fireEvent.click(
    within(message.closest("li") as HTMLElement).getByRole("button", { name: "Rouvrir" }),
  );
  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/world/demo/world/card/boromir"),
  );
});
