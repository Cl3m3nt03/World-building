// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { clearMocks, mockConvertFileSrc, mockIPC } from "@tauri-apps/api/mocks";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { AssetUsage, WorldFont, WorldFontFile } from "@/lib/bindings";
import * as dialogs from "@/lib/dialogs";
import { createQueryClient } from "@/lib/query";
import { FontPicker } from "./components/FontPicker";
import { FontsSection } from "./components/FontsSection";
import { keepWorldFonts, loadWorldFont } from "./fontFaces";
import { cssString, customFontStack, parseFont } from "./fontRef";
import { useWorldFontFaces } from "./hooks/useWorldFonts";

function file(id: string, changes: Partial<WorldFontFile> = {}): WorldFontFile {
  return {
    assetId: `${id.repeat(64)}.ttf`,
    name: `${id}.ttf`,
    size: 2048,
    styleName: "Regular",
    style: "normal",
    weightMin: 400,
    weightMax: 400,
    embedding: "installable",
    subsetting: true,
    copyright: "Copyright 2024 Atelier",
    licence: "SIL Open Font License",
    licenceUrl: "https://openfontlicense.org",
    replaced: false,
    ...changes,
  };
}

const RUNES: WorldFont = {
  family: "Runes du Nord",
  embedding: "installable",
  subsetting: true,
  pdf: "embedded",
  epub: "embedded",
  files: [
    file("a"),
    file("b", { styleName: "Bold", weightMin: 700, weightMax: 700 }),
    file("c", { styleName: "Regular", replaced: true }),
  ],
};
const PLUME: WorldFont = {
  family: "Plume",
  embedding: "restricted",
  subsetting: true,
  pdf: "replaced",
  epub: "replaced",
  files: [file("d", { weightMin: 300, weightMax: 900, embedding: "restricted" })],
};

/** The faces given to the document, and the bytes asked for. */
let faces: Set<FakeFace>;
let fetched: string[];
let refused: string | null;

class FakeFace {
  constructor(
    readonly family: string,
    readonly source: ArrayBuffer,
    readonly descriptors: { style: string; weight: string },
  ) {}
  async load() {
    if (this.descriptors.weight === refused) throw new Error("rejected by the sanitizer");
    return this;
  }
}

let fonts: WorldFont[];
let usages: AssetUsage[];
let calls: { command: string; payload: unknown }[];
let importFails: boolean;

beforeEach(() => {
  faces = new Set();
  fetched = [];
  refused = null;
  fonts = [PLUME, RUNES];
  usages = [];
  calls = [];
  importFails = false;
  mockConvertFileSrc("windows");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("FontFace", FakeFace);
  vi.stubGlobal("fetch", async (url: string) => {
    fetched.push(url);
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
  });
  Object.defineProperty(document, "fonts", { configurable: true, value: faces });
  mockIPC((command, payload) => {
    calls.push({ command, payload });
    if (command === "list_world_fonts") return fonts;
    if (command === "asset_usages") return usages;
    if (command === "current_world") return null;
    if (command === "delete_asset") {
      const { id } = payload as { id: string };
      fonts = fonts
        .map((font) => ({ ...font, files: font.files.filter((each) => each.assetId !== id) }))
        .filter((font) => font.files.length > 0);
      return null;
    }
    if (command === "import_world_font") {
      if (importFails) throw { code: "font_format_unsupported", message: "WOFF2" };
      const added: WorldFont = { ...RUNES, family: "Nouvelle", files: [file("e")] };
      fonts = [...fonts, added];
      return { asset: {}, family: "Nouvelle", created: true };
    }
    return null;
  });
});

afterEach(() => {
  keepWorldFonts([]);
  cleanup();
  clearMocks();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, "fonts");
});

function show(children: ReactNode) {
  const queryClient = createQueryClient();
  render(<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>);
  return queryClient;
}

const weights = () => [...faces].map((face) => face.descriptors.weight).sort();

// --- References --------------------------------------------------------------

test("a reference says where the font comes from", () => {
  expect(parseFont("cinzel")).toEqual({ origin: "shipped", key: "cinzel" });
  expect(parseFont("world:Runes: du Nord")).toEqual({ origin: "world", family: "Runes: du Nord" });
  expect(parseFont("system:Segoe UI")).toEqual({ origin: "system", family: "Segoe UI" });
});

test("the place's font stays behind the chosen one, and a name cannot leave its quotes", () => {
  expect(customFontStack("cinzel", "serif")).toBeNull();
  expect(customFontStack("world:Plume", '"Alegreya", serif')).toBe(
    '"world:Plume", "Alegreya", serif',
  );
  expect(customFontStack("system:Segoe UI", "serif")).toBe('"Segoe UI", serif');
  expect(cssString('a"; } body { color: red; \\')).toBe('"a\\"; } body { color: red; \\\\"');
  expect(cssString("a\nb")).toBe('"a b"');
});

// --- Loading -----------------------------------------------------------------

test("loads the files of a font once, without the replaced ones", async () => {
  await loadWorldFont(RUNES);
  await loadWorldFont(RUNES);
  expect(fetched).toHaveLength(2);
  expect(weights()).toEqual(["400", "700"]);
  expect([...faces][0]?.family).toBe("world:Runes du Nord");
  await loadWorldFont(PLUME);
  expect(weights()).toEqual(["300 900", "400", "700"]);
});

test("a font deleted from the world leaves the document", async () => {
  await Promise.all([loadWorldFont(RUNES), loadWorldFont(PLUME)]);
  keepWorldFonts([PLUME]);
  expect(weights()).toEqual(["300 900"]);
  // Deleted while it was loading: never shown.
  const loading = loadWorldFont(RUNES);
  keepWorldFonts([PLUME]);
  await loading;
  expect(weights()).toEqual(["300 900"]);
});

test("the fonts of a world leave with it", async () => {
  const Root = () => {
    useWorldFontFaces();
    return null;
  };
  const queryClient = show(<Root />);
  await act(() => loadWorldFont(RUNES));
  expect(faces.size).toBe(2);
  await act(async () => {
    queryClient.setQueryData(["world", "current"], { id: "another" });
  });
  await waitFor(() => expect(faces.size).toBe(0));
});

// --- Picker ------------------------------------------------------------------

const SHIPPED = [
  { value: "alegreya", name: "Alegreya", family: '"Alegreya Variable", serif' },
  { value: "cinzel", name: "Cinzel", family: '"Cinzel Variable", serif' },
];

function Picker({ start, onChange }: { start: string; onChange?: (value: string) => void }) {
  const [value, setValue] = useState(start);
  return (
    <FontPicker
      label="Police des titres"
      value={value}
      shipped={SHIPPED}
      fallback="serif"
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

async function openPicker(name: RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
  const search = await screen.findByRole("combobox", { name: "Rechercher une police" });
  await screen.findByRole("option", { name: /Runes du Nord/ });
  return search;
}

const activeName = (search: HTMLElement) =>
  document.getElementById(search.getAttribute("aria-activedescendant") ?? "")?.textContent;

test("lists the fonts by origin, each in its own font, and marks the one in use", async () => {
  show(<Picker start="cinzel" />);
  const search = await openPicker(/Police des titres Cinzel/);
  const list = screen.getByRole("listbox", { name: "Police des titres" });
  const groups = within(list).getAllByRole("group");
  expect(
    groups
      .map((group) => group.getAttribute("aria-labelledby"))
      .map((id) => document.getElementById(id ?? "")?.textContent),
  ).toEqual(["Atlasaga", "Ce monde"]);
  expect(within(list).getByRole("option", { selected: true }).textContent).toBe("Cinzel");
  expect(activeName(search)).toBe("Cinzel");
  const plume = within(list).getByRole("option", { name: /Plume/ });
  expect(plume.textContent).toContain("Dans l'app seulement");
  expect(within(plume).getByText("Plume").style.fontFamily).toBe('"world:Plume", serif');
  await waitFor(() => expect(faces.size).toBe(3));
});

test("is used with the keyboard alone", async () => {
  const onChange = vi.fn();
  show(<Picker start="alegreya" onChange={onChange} />);
  const search = await openPicker(/Alegreya/);
  fireEvent.keyDown(search, { key: "End" });
  expect(activeName(search)).toBe("Runes du Nord");
  expect(screen.getByText("Aperçu de Runes du Nord")).toBeTruthy();
  fireEvent.keyDown(search, { key: "ArrowDown" });
  expect(activeName(search)).toBe("Runes du Nord");
  fireEvent.keyDown(search, { key: "Home" });
  fireEvent.keyDown(search, { key: "ArrowDown" });
  expect(activeName(search)).toBe("Cinzel");
  // Without accents nor case, from the top of what is left.
  fireEvent.change(search, { target: { value: "PLÜ" } });
  expect(activeName(search)).toContain("Plume");
  fireEvent.keyDown(search, { key: "Enter" });
  expect(onChange).toHaveBeenCalledExactlyOnceWith("world:Plume");
  await screen.findByRole("button", { name: /Police des titres Plume/ });
  expect(screen.queryByRole("listbox")).toBeNull();
});

test("closes without a fault where scrollIntoView answers a promise (WebView2)", async () => {
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  Element.prototype.scrollIntoView = vi.fn(() => Promise.resolve()) as never;
  try {
    const onChange = vi.fn();
    show(<Picker start="alegreya" onChange={onChange} />);
    const search = await openPicker(/Alegreya/);
    fireEvent.keyDown(search, { key: "End" });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onChange).toHaveBeenCalledExactlyOnceWith("world:Runes du Nord");
    expect(await screen.findByRole("button", { name: /Police des titres Runes/ })).toBeTruthy();
    expect(errors).not.toHaveBeenCalled();
  } finally {
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  }
});

test("says when nothing matches, and Enter then does nothing", async () => {
  const onChange = vi.fn();
  show(<Picker start="alegreya" onChange={onChange} />);
  const search = await openPicker(/Alegreya/);
  fireEvent.change(search, { target: { value: "zzz" } });
  expect(screen.getByRole("status").textContent).toBe("Aucune police ne correspond à « zzz ».");
  expect(search.getAttribute("aria-activedescendant")).toBeNull();
  fireEvent.keyDown(search, { key: "Enter" });
  expect(onChange).not.toHaveBeenCalled();
});

test("a font deleted since is said where it is chosen", async () => {
  show(<Picker start="world:Disparue" />);
  const button = await screen.findByRole("button", { name: /Disparue/ });
  await waitFor(() => expect(button.getAttribute("aria-describedby")).not.toBeNull());
  expect(document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
    "« Disparue » n'est plus dans ce monde : la police par défaut s'affiche à sa place.",
  );
});

test("a font the browser refuses is said too", async () => {
  refused = "300 900";
  show(<Picker start="world:Plume" />);
  expect(await screen.findByText(/« Plume » ne peut pas être affichée/)).toBeTruthy();
});

test("a font added from the picker is chosen at once", async () => {
  vi.spyOn(dialogs, "openDialog").mockResolvedValue(["C:\\Polices\\nouvelle.ttf"]);
  const onChange = vi.fn();
  show(<Picker start="alegreya" onChange={onChange} />);
  await openPicker(/Alegreya/);
  fireEvent.click(screen.getByRole("button", { name: "Ajouter une police au monde…" }));
  await waitFor(() => expect(onChange).toHaveBeenCalledExactlyOnceWith("world:Nouvelle"));
});

// --- Section -----------------------------------------------------------------

test("shows each font with its styles, its rights, its licence and its uses", async () => {
  usages = [{ kind: "wikiFont" }, { kind: "storyFont", storyId: "s", storyTitle: "Le Nord" }];
  show(<FontsSection />);
  const list = await screen.findByRole("list", { name: "Ce monde" });
  const styles = within(list).getByRole("list", { name: "Styles de Runes du Nord" });
  expect(
    within(styles)
      .getAllByRole("listitem")
      .map((item) => item.textContent),
  ).toEqual(["Regular · 400", "Bold · 700", "Regular · 400Remplacé"]);
  expect(within(list).getByText("Regular · 300 à 900")).toBeTruthy();
  expect(within(list).getByText(/Dans vos exports .* une autre police la remplacera/)).toBeTruthy();
  // The same notice in three files is shown once.
  expect(within(list).getAllByText("SIL Open Font License")).toHaveLength(2);
  await waitFor(() =>
    expect(
      within(list).getAllByText(/police du wiki et police de lecture de l'histoire « Le Nord »/),
    ).toHaveLength(2),
  );
});

test("imports files one by one and says which were refused", async () => {
  vi.spyOn(dialogs, "openDialog").mockResolvedValue(["C:\\Polices\\web.ttf"]);
  importFails = true;
  show(<FontsSection />);
  fireEvent.click(await screen.findByRole("button", { name: "Importer" }));
  expect(await screen.findByText("web.ttf")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toContain("choisissez un fichier .ttf ou .otf");

  importFails = false;
  fireEvent.click(screen.getByRole("button", { name: "Importer" }));
  expect(await screen.findByText("Police ajoutée au monde : Nouvelle.")).toBeTruthy();
  expect(screen.queryByText("web.ttf")).toBeNull();
  expect(await screen.findByRole("heading", { name: "Nouvelle" })).toBeTruthy();
});

test("deletes a whole font after saying where it is used", async () => {
  usages = [{ kind: "mapFont", mapId: "m", mapTitle: "Royaume", inTrash: false }];
  show(<FontsSection />);
  fireEvent.click(await screen.findByRole("button", { name: "Supprimer la police Runes du Nord" }));
  const dialog = await screen.findByRole("dialog", { name: "Supprimer « Runes du Nord » ?" });
  expect((await within(dialog).findByRole("alert")).textContent).toContain(
    "police de textes de la carte « Royaume »",
  );
  fireEvent.click(within(dialog).getByRole("button", { name: "Supprimer quand même" }));
  expect(await screen.findByText("« Runes du Nord » a été supprimée du monde.")).toBeTruthy();
  const deleted = calls.filter((call) => call.command === "delete_asset");
  expect(deleted.map((call) => (call.payload as { id: string }).id)).toEqual(
    RUNES.files.map((each) => each.assetId),
  );
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Runes du Nord" })).toBeNull());
});

test("a replaced file is deleted without a warning", async () => {
  usages = [{ kind: "wikiFont" }];
  show(<FontsSection />);
  const buttons = await screen.findAllByRole("button", {
    name: "Supprimer Regular · 400 de Runes du Nord",
  });
  fireEvent.click(buttons[1] as HTMLElement);
  const dialog = await screen.findByRole("dialog");
  const confirm = within(dialog).getByRole("button", { name: "Supprimer" });
  await waitFor(() => expect(confirm.hasAttribute("disabled")).toBe(false));
  expect(within(dialog).queryByRole("alert")).toBeNull();
  fireEvent.click(confirm);
  await waitFor(() =>
    expect(calls).toContainEqual({ command: "delete_asset", payload: { id: file("c").assetId } }),
  );
});
