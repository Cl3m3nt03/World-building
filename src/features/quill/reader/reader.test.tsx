// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { clearMocks, mockConvertFileSrc, mockIPC } from "@tauri-apps/api/mocks";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { ExportFormat, StoryOutline, WorldFont } from "@/lib/bindings";
import { createQueryClient } from "@/lib/query";
import { readMode } from "../components/ModeBar";
import { BookText, blockTexts } from "./BookText";
import { ExportFont } from "./ExportFont";
import { fileName } from "./ExportPanel";
import { ReaderStyle } from "./ReaderStyle";
import { ReaderView } from "./ReaderView";
import { DEFAULT_READER, PAGE_THEMES, pageColors, readerFont, shownFont } from "./settings";

const doc = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Avant" }] },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Le roi " },
        { type: "mention", attrs: { id: "c1", label: "Aragorn" } },
        {
          type: "text",
          text: " revint",
          marks: [{ type: "bold" }, { type: "note", attrs: { noteId: "n1" } }],
        },
      ],
    },
    { type: "horizontalRule" },
    {
      type: "blockquote",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Fin" }] }],
    },
  ],
};

test("a chapter's text reads as a book: blocks numbered, mentions by name, notes unseen", () => {
  const { container } = render(<BookText doc={doc} />);
  expect(container.querySelector("h2")?.textContent).toBe("Avant");
  expect(container.querySelector("p")?.textContent).toBe("Le roi Aragorn revint");
  expect(container.querySelector("strong")?.textContent).toBe(" revint");
  expect([...container.querySelectorAll("[data-block]")].map((el) => el.tagName)).toEqual([
    "H2",
    "P",
    "HR",
    "BLOCKQUOTE",
  ]);
  expect(blockTexts(doc)).toEqual(["Avant", "Le roi  Aragorn  revint", "", "Fin"]);
});

test("a block keeps its alignment in the book; one without keeps the page's own", () => {
  const aligned = {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 2, textAlign: "center" },
        content: [{ type: "text", text: "Titre" }],
      },
      {
        type: "paragraph",
        attrs: { textAlign: "right" },
        content: [{ type: "text", text: "Signé" }],
      },
      { type: "paragraph", attrs: { textAlign: null }, content: [{ type: "text", text: "Rien" }] },
      {
        type: "paragraph",
        attrs: { textAlign: "sideways" },
        content: [{ type: "text", text: "Inconnu" }],
      },
    ],
  };
  const { container } = render(<BookText doc={aligned} />);
  const [title] = container.querySelectorAll("h3");
  const [right, none, unknown] = container.querySelectorAll("p");
  expect(title?.style.textAlign).toBe("center");
  expect(right?.style.textAlign).toBe("right");
  expect(none?.hasAttribute("style")).toBe(false);
  expect(unknown?.hasAttribute("style")).toBe(false);
  // The old text, without the attribute, is drawn as before.
  const old = render(<BookText doc={doc} />).container;
  expect(old.querySelector("[style*='text-align']")).toBeNull();
});

test("a page's colours: its theme's, or its background with a text that reads on it", () => {
  expect(pageColors(DEFAULT_READER)).toEqual(PAGE_THEMES.light);
  expect(pageColors({ ...DEFAULT_READER, background: "#1b2230" }).text).toBe(PAGE_THEMES.dark.text);
  expect(pageColors({ ...DEFAULT_READER, theme: "dark", background: "#ffffff" }).text).toBe(
    PAGE_THEMES.light.text,
  );
});

const RUNES: WorldFont = {
  family: "Runes",
  embedding: "installable",
  subsetting: true,
  pdf: "embedded",
  epub: "embedded",
  files: [],
};

test("the export says before it runs what happens to the font, and which one replaces it", async () => {
  const cases: [string, Partial<WorldFont>, ExportFormat, RegExp][] = [
    ["lora", {}, "pdf", /^Lora, jointe au livre\.$/],
    ["lora", {}, "docx", /^Lora\. Word l'affiche si elle est installée/],
    ["world:Runes", {}, "pdf", /^Runes, jointe au livre\.$/],
    ["world:Runes", {}, "docx", /^Runes\. Word l'affiche/],
    [
      "world:Runes",
      { embedding: "previewAndPrint", epub: "named" },
      "epub",
      /^EB Garamond remplacera « Runes » dans l'ePub, sauf .* qu'à un PDF\.$/,
    ],
    [
      "world:Runes",
      { embedding: "restricted", pdf: "replaced", epub: "replaced" },
      "pdf",
      /^EB Garamond remplacera « Runes » dans ce livre : .* ne dit pas que son auteur autorise/,
    ],
    [
      "world:Runes",
      { subsetting: false, pdf: "replaced" },
      "pdf",
      /^EB Garamond remplacera « Runes » dans le PDF : .* de la joindre entière\. L'ePub, lui, la prend entière\.$/,
    ],
    ["world:Runes", { subsetting: false, pdf: "replaced" }, "epub", /^Runes, jointe au livre\.$/],
    ["world:Gone", {}, "epub", /^« Gone » n'est plus dans ce monde : EB Garamond prendra sa place/],
  ];
  for (const [font, changes, format, said] of cases) {
    mockIPC((command) => (command === "list_world_fonts" ? [{ ...RUNES, ...changes }] : null));
    render(
      <QueryClientProvider client={createQueryClient()}>
        <ExportFont font={font} format={format} />
      </QueryClientProvider>,
    );
    expect((await screen.findByRole("status")).textContent).toMatch(said);
    cleanup();
    clearMocks();
  }
});

test("the reading font is one of the app's, or the world's with EB Garamond behind it", () => {
  expect(readerFont("lora")).toContain("Lora");
  expect(readerFont("unknown")).toContain("Garamond");
  expect(readerFont("toString")).toContain("Garamond");
  expect(readerFont("world:Runes")).toBe(`"world:Runes", ${readerFont("garamond")}`);
  expect(shownFont("world:Runes")).toBe("world:Runes");
  expect(shownFont("lora")).toBe("lora");
  // A font of a newer app shows as the default one, in the picker too.
  expect(shownFont("comic")).toBe("garamond");
});

test("the Style tab picks a font of the world, and says when it is gone", async () => {
  mockConvertFileSrc("windows");
  mockIPC((command) =>
    command === "list_world_fonts" ? [{ ...RUNES, pdf: "replaced", epub: "replaced" }] : null,
  );
  const onChange = vi.fn();
  const show = (font: string) => (
    <QueryClientProvider client={createQueryClient()}>
      <ReaderStyle settings={{ ...DEFAULT_READER, font }} onChange={onChange} />
    </QueryClientProvider>
  );
  try {
    const view = render(show("garamond"));
    fireEvent.click(screen.getByRole("button", { name: "Police EB Garamond" }));
    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toContain(
      "Source Serif",
    );
    fireEvent.click(await screen.findByRole("option", { name: /Runes/ }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ font: "world:Runes" });
    view.rerender(show("world:Disparue"));
    expect(await screen.findByText(/« Disparue » n'est plus dans ce monde/)).toBeTruthy();
  } finally {
    cleanup();
    clearMocks();
  }
});

test("the mode of the writing space is read from the address", () => {
  expect(readMode("publish")).toBe("publish");
  expect(readMode("nope")).toBe("write");
  expect(readMode(undefined)).toBe("write");
});

test("an exported file is named after the story, without what Windows refuses", () => {
  expect(fileName("La Chute : le Roi?")).toBe("La Chute  le Roi");
  expect(fileName("  <>  ")).toBe("story");
});

/** The observers made, with what they watch. */
class FakeObserver {
  static all: FakeObserver[] = [];
  readonly targets = new Set<Element>();
  constructor(readonly notify: () => void) {
    FakeObserver.all.push(this);
  }
  observe(target: Element) {
    this.targets.add(target);
  }
  unobserve() {}
  disconnect() {
    this.targets.clear();
  }
}

test("the number of pages follows the text, not only the frame", async () => {
  vi.stubGlobal("ResizeObserver", FakeObserver);
  mockConvertFileSrc("windows");
  mockIPC((command) => (command === "get_draft" ? { content: JSON.stringify(doc) } : null));
  // The book as laid out: pages of 400 px, and a text two pages long.
  let long = 800;
  const width = vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(400);
  const flow = vi.spyOn(Element.prototype, "scrollWidth", "get").mockImplementation(() => long);
  const outline = {
    story: {
      id: "s",
      title: "Le Nord",
      bookStyle: { color: "#7a3b2e", finish: "cloth" },
      cover: { assetId: null, titlePosition: "middle" },
    },
    chapters: [
      {
        id: "c",
        title: "Le phare",
        headerAssetId: null,
        currentDraftId: "d",
        drafts: [{ id: "d" }],
      },
    ],
  } as unknown as StoryOutline;
  try {
    render(
      <QueryClientProvider client={createQueryClient()}>
        <TooltipProvider>
          <ReaderView
            outline={outline}
            settings={{ ...DEFAULT_READER, mode: "pages" }}
            template="web"
          />
        </TooltipProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Page 1 sur 2")).toBeTruthy();
    // A larger size, or a font just loaded: the chapter grows, the frame does not.
    const chapter = document.querySelector('[data-chapter="c"]') as Element;
    long = 1200;
    const watching = FakeObserver.all.filter((observer) => observer.targets.has(chapter));
    act(() => {
      for (const observer of watching) observer.notify();
    });
    expect(screen.getByText("Page 1 sur 3")).toBeTruthy();
  } finally {
    cleanup();
    clearMocks();
    width.mockRestore();
    flow.mockRestore();
    vi.unstubAllGlobals();
  }
});
