// @vitest-environment jsdom
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import i18next, { type TFunction } from "i18next";
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { customVariants } from "@/features/card-types/colors";
import { initI18n } from "@/i18n";
import type {
  Card,
  CardProperty,
  SiteFile,
  Timeline,
  WikiPage,
  WikiSettings,
  Map as WorldMap,
} from "@/lib/bindings";
import type { WikiLook } from "../theme";
import { exportWiki } from "./exportWiki";
import { assetFile } from "./site";

let t: TFunction;
beforeAll(async () => {
  await initI18n("fr");
  t = i18next.t.bind(i18next) as TFunction;
});

function card(id: string, title: string, imageAssetId: string | null = null): Card {
  return {
    id,
    title,
    typeId: "character",
    imageAssetId,
    imageFocus: { x: 50, y: 50 },
    aliases: [],
    createdAt: "2026-09-27T10:00:00Z",
    updatedAt: "2026-09-27T10:00:00Z",
    trashedAt: null,
  };
}

const IMAGE = `${"a".repeat(64)}.png`;
const BANNER = `${"b".repeat(64)}.png`;
const BACKGROUND = `${"c".repeat(64)}.png`;
const CARDS = [card("alvar", "Alvar", IMAGE), card("apex", "Apex"), card("ghost", "Guardian")];

const PAGES: WikiPage[] = [
  {
    id: "alvar",
    kind: "card",
    title: "Alvar",
    typeId: "character",
    imageAssetId: IMAGE,
    imageFocus: { x: 20, y: 10 },
    aliases: ["Le Gardien"],
  },
  {
    id: "apex",
    kind: "card",
    title: "Apex",
    typeId: "character",
    imageFocus: { x: 50, y: 50 },
    imageAssetId: null,
    aliases: [],
  },
  {
    id: "arda",
    kind: "map",
    title: "Arda",
    typeId: null,
    imageFocus: { x: 50, y: 50 },
    imageAssetId: null,
    aliases: [],
  },
  {
    id: "ages",
    kind: "timeline",
    title: "Les Âges",
    typeId: null,
    imageAssetId: null,
    imageFocus: { x: 50, y: 50 },
    aliases: [],
  },
];

/** A timeline page (M11): Apex's coming, a war, and a hidden secret. */
const AGES: Timeline = {
  bounds: { from: null, to: null },
  links: [{ id: "l1", from: "coming", to: "war" }],
  id: "ages",
  title: "Les Âges",
  tracks: [{ id: "t", name: "Histoire", color: "amber" }],
  items: [
    {
      id: "coming",
      trackId: "t",
      cardId: "apex",
      title: "",
      color: "blue",
      description: "Il descend des montagnes.",
      start: 12 * 360,
      end: null,
      precision: "year",
      tags: ["Gardiens"],
    },
    {
      id: "war",
      trackId: "t",
      cardId: null,
      title: "Guerre des Cristaux",
      color: "red",
      description: "",
      start: 20 * 360,
      end: 23 * 360,
      precision: "year",
    },
    {
      id: "secret",
      trackId: "t",
      cardId: null,
      title: "Le secret d'Alvar",
      color: "slate",
      description: "",
      start: 21 * 360,
      end: null,
      precision: "year",
      hidden: true,
    },
  ],
};

const SETTINGS: WikiSettings = {
  title: "Les Protecteurs",
  description: "Un monde.\n\nDeux paragraphes.",
  bannerAssetId: BANNER,
  bannerFocus: { x: 30, y: 85 },
  featured: ["alvar", "apex"],
  theme: { preset: "night" },
};

const ARDA: WorldMap = {
  id: "arda",
  title: "Arda",
  backgroundAssetId: BACKGROUND,
  width: 1000,
  height: 500,
  tiled: false,
  content: {
    layers: [{ id: "l1", name: "Calque", visible: true }],
    pins: [
      {
        id: "p1",
        layerId: "l1",
        cardId: "apex",
        x: 0.5,
        y: 0.5,
        icon: "",
        color: "",
        label: "",
        size: 1,
      },
      {
        id: "p2",
        layerId: "l1",
        cardId: "ghost",
        x: 0.2,
        y: 0.2,
        icon: "",
        color: "",
        label: "",
        size: 1,
      },
    ],
    zones: [
      {
        id: "z1",
        layerId: "l1",
        points: [
          [0.1, 0.1],
          [0.5, 0.1],
          [0.3, 0.5],
        ],
        label: "Mordor",
        labelStyle: { font: "serif", size: 18 },
        cardId: null,
        fillColor: "red",
        opacity: 0.5,
        pattern: "hatch",
        patternScale: 2,
      },
    ],
    texts: [],
  },
};

const ALVAR_CONTENT = [
  {
    id: "b1",
    type: "text",
    doc: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Ami de " },
            { type: "mention", attrs: { id: "apex", label: "Apex" } },
            { type: "text", text: ", rival de " },
            { type: "mention", attrs: { id: "ghost", label: "Guardian" } },
            { type: "text", text: " ; gardien des cristaux." },
          ],
        },
      ],
    },
  },
  { id: "b2", type: "map", mapId: "arda" },
];

const PROPERTIES: CardProperty[] = [
  {
    definition: {
      id: "allies",
      owner: { on: "type", typeId: "character" },
      label: "Alliés",
      kind: "cards",
      targetTypeIds: [],
      relationTypeId: null,
      options: [],
      multiple: false,
      appliesToExisting: true,
      sortOrder: 0,
      createdAt: "2026-09-27T09:00:00Z",
    },
    value: { kind: "cards", value: ["apex", "ghost"] },
  },
  {
    definition: {
      id: "status",
      owner: { on: "type", typeId: "character" },
      label: "Statut",
      kind: "select",
      targetTypeIds: [],
      relationTypeId: null,
      options: [
        { id: "alive", label: "Vivant" },
        { id: "cursed", label: "Maudit" },
        { id: "hunted", label: "Traqué" },
      ],
      multiple: true,
      appliesToExisting: true,
      sortOrder: 1,
      createdAt: "2026-09-27T09:00:00Z",
    },
    value: { kind: "select", value: ["hunted", "alive"] },
  },
  {
    definition: {
      id: "birth",
      owner: { on: "type", typeId: "character" },
      label: "Naissance",
      kind: "date",
      targetTypeIds: [],
      relationTypeId: null,
      options: [],
      multiple: false,
      appliesToExisting: true,
      sortOrder: 2,
      createdAt: "2026-09-27T09:00:00Z",
    },
    // Year 12: 12 × 360 days.
    value: { kind: "date", value: { days: 4320, precision: "year" } },
  },
];

let written: SiteFile[];
let copied: string[];
let started: { parent: string; title: string } | null;

beforeEach(() => {
  written = [];
  copied = [];
  started = null;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(new Uint8Array([1, 2, 3]))),
  );
  mockIPC((command, payload) => {
    const args = payload as Record<string, unknown>;
    switch (command) {
      case "wiki_settings":
        return SETTINGS;
      case "wiki_pages":
        return PAGES;
      case "list_card_types":
        return [
          {
            id: "character",
            parentId: null,
            name: "Personnage",
            icon: "user",
            color: characterColor,
            guidedTemplate: [],
            orientation: "portrait",
            canvasFormat: "standard",
            sortOrder: 0,
          },
        ];
      case "list_cards":
        return CARDS;
      case "get_card":
        return CARDS.find((c) => c.id === args.id);
      case "get_card_content":
        return JSON.stringify(args.id === "alvar" ? ALVAR_CONTENT : []);
      case "card_properties":
        return args.cardId === "alvar" ? PROPERTIES : [];
      case "card_backlinks":
        return args.cardId === "apex"
          ? [
              {
                sourceId: "alvar",
                sourceKind: "card",
                sourceTitle: "Alvar",
                sourceTypeId: "character",
                storyId: null,
                storyTitle: null,
                via: [],
              },
              {
                sourceId: "ghost",
                sourceKind: "card",
                sourceTitle: "Guardian",
                sourceTypeId: "character",
                storyId: null,
                storyTitle: null,
                via: [],
              },
            ]
          : [];
      case "get_map":
        return ARDA;
      case "get_timeline":
        return AGES;
      case "current_world":
        return {
          calendar: {
            eras: [{ name: "Âge des Gardiens", abbreviation: "AG", startYear: 0 }],
            months: Array.from({ length: 12 }, () => ({ name: "", days: 30 })),
          },
        };
      case "start_wiki_export":
        started = args as { parent: string; title: string };
        return "C:/Sites/Les Protecteurs - wiki";
      case "write_wiki_export":
        written.push(...(args.files as SiteFile[]));
        return null;
      case "copy_wiki_export_assets":
        copied.push(...(args.ids as string[]));
        return (args.ids as string[]).length;
      default:
        return null;
    }
  });
});

afterEach(() => {
  characterColor = "blue";
  clearMocks();
  vi.unstubAllGlobals();
});

/** The colour of the « Personnage » type (a free colour in one test). */
let characterColor = "blue";

async function run(look?: WikiLook, typeColors: Record<string, string> = {}) {
  const steps: string[] = [];
  const dir = await exportWiki({
    parent: "C:/Sites",
    worldName: "Eldefleur",
    t,
    language: "fr",
    typeColors: { "--bz-type-blue": "#7aa7f5", ...typeColors },
    ...(look ? { look } : {}),
    onProgress: ({ step }) => steps.push(step),
  });
  return { dir, steps };
}

const file = (path: string) => written.find((candidate) => candidate.path === path)?.content ?? "";

test("writes the home page, a page per page, the search, styles and fonts, then the images", async () => {
  const { dir, steps } = await run();
  expect(dir).toBe("C:/Sites/Les Protecteurs - wiki");
  expect(started).toEqual({ parent: "C:/Sites", title: "Les Protecteurs" });
  expect(written.map((f) => f.path).sort()).toEqual([
    "favicon.svg",
    "fonts.css",
    "index.html",
    "pages/ages.html",
    "pages/alvar.html",
    "pages/apex.html",
    "pages/arda.html",
    "search.js",
    "site.js",
    "style.css",
  ]);
  expect(copied.sort()).toEqual([BANNER, BACKGROUND, IMAGE].sort());
  expect(steps).toContain("read");
  expect(steps.at(-1)).toBe("assets");
});

test("the site's favicon is the app's icon, in every page", async () => {
  await run();
  expect(file("favicon.svg")).toMatch(
    /^<svg [^>]*><image href="data:image\/png;base64,[A-Za-z0-9+/=]+"/,
  );
  expect(file("index.html")).toContain(
    '<link rel="icon" type="image/svg+xml" href="favicon.svg"/>',
  );
  expect(file("pages/arda.html")).toContain('href="../favicon.svg"');
});

test("no dead link: every link leads to a file of the site", async () => {
  await run();
  const pages = new Set([
    ...written.map((f) => f.path),
    ...copied.map((id) => `assets/${assetFile(id)}`),
  ]);
  for (const { path, content } of written.filter((f) => f.path.endsWith(".html"))) {
    const base = path.startsWith("pages/") ? "../" : "";
    for (const [, target] of content.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (!target) continue;
      const relative = target.startsWith(base) ? target.slice(base.length) : target;
      expect(pages.has(relative), `${path} → ${target}`).toBe(true);
    }
  }
});

test("the card page: mentions and links to pages, names only otherwise, « Cité dans » pages only", async () => {
  await run();
  const alvar = file("pages/alvar.html");
  expect(alvar).toContain('<a class="mention" href="../pages/apex.html">Apex</a>');
  expect(alvar).toContain('<span class="mention-plain">Guardian</span>');
  expect(alvar).toContain("Alliés");
  expect(alvar).toContain(`src="../assets/${"a".repeat(16)}.png"`);
  // The map block draws Arda, linked to its page.
  expect(alvar).toContain('href="../pages/arda.html"');
  const apex = file("pages/apex.html");
  expect(apex).toContain('href="../pages/alvar.html">Alvar</a>');
  expect(apex).not.toContain("Guardian");
});

test("the home page and the map page", async () => {
  await run();
  const home = file("index.html");
  expect(home).toContain("<h1>Les Protecteurs</h1>");
  expect(home).toContain("<p>Deux paragraphes.</p>");
  expect(home).toContain(`src="assets/${"b".repeat(16)}.png"`);
  expect(home).toContain('href="pages/alvar.html"');
  const arda = file("pages/arda.html");
  expect(arda).toContain('<a class="pin" href="../pages/apex.html"');
  expect(arda).toMatch(/<span class="pin"[^>]*>.*Guardian/);
});

test("a zone's fill pattern is drawn at its scale on the map page (#625)", async () => {
  await run();
  const arda = file("pages/arda.html");
  // The map is 1000 px wide, the size the site's patterns are made for: the zone's scale.
  expect(arda).toContain('viewBox="0 0 1000 500"');
  expect(arda).toMatch(/<pattern id="bz-pattern-hatch-red-200"[^>]*patternTransform="scale\(2\)"/);
  expect(arda).toContain("url(#bz-pattern-hatch-red-200)");
  expect(arda).toContain('points="100,50 500,50 300,250"');
});

test("the search index has names, aliases and text; the styles have the theme", async () => {
  await run();
  const index = file("search.js");
  expect(index.startsWith("window.BZ_SEARCH = ")).toBe(true);
  const data = JSON.parse(index.slice("window.BZ_SEARCH = ".length).replace(/;\s*$/, ""));
  expect(data.pages[0]).toMatchObject({ u: "pages/alvar.html", t: "Alvar", a: ["Le Gardien"] });
  expect(data.pages[0].x).toContain("Ami de Apex, rival de Guardian ; gardien des cristaux.");
  const style = file("style.css");
  expect(style).toContain("--wiki-background: #14161f;");
  expect(style).toContain("--bz-type-blue: #7aa7f5;");
  expect(style).toContain("--scheme: dark;");
  const fonts = file("fonts.css");
  expect(fonts).toContain('font-family: "Cinzel Variable"');
  expect(fonts).toContain('font-family: "Lora Variable"');
  expect(fonts).toContain("data:font/woff2;base64,AQID");
  // The OFL notice of the fonts it embeds, with their copyright.
  expect(fonts).toContain("Cinzel Variable: Copyright 2020 The Cinzel Project Authors");
  expect(fonts).toContain("Lora Variable: Copyright 2011 The Lora Project Authors");
  expect(fonts).toContain("SIL OPEN FONT LICENSE Version 1.1");
  expect(fonts).not.toContain("Inter Variable:");
});

describe("the Atlas theme in the site", () => {
  beforeEach(() => {
    SETTINGS.theme = { preset: "atlas" };
  });
  afterEach(() => {
    SETTINGS.theme = { preset: "night" };
  });

  test("without the mode shown, is light Vellum, with its fonts inside", async () => {
    await run();
    const style = file("style.css");
    expect(style).toContain("--scheme: light;");
    expect(style).toContain("--wiki-background: #f2e9d4;");
    const fonts = file("fonts.css");
    expect(fonts).toContain('font-family: "Alegreya Variable"');
    expect(fonts).toContain('font-family: "Alegreya Sans"');
    expect(fonts).toContain("font-weight: 400;");
    expect(fonts).toContain("font-weight: 700;");
    // No network: every font is inside the CSS.
    expect(fonts).not.toMatch(/url\((?!data:)/);
  });

  test("keeps the mode shown and the world's theme when exporting", async () => {
    await run({
      world: {
        kind: "custom",
        background: null,
        accent: "#4fd6f0",
        material: "coldGlass",
        headingFont: "oxanium",
      },
      mode: "dark",
    });
    const style = file("style.css");
    expect(style).toContain("--scheme: dark;");
    expect(style).toContain("--wiki-background: #060b11;");
    expect(style).toContain("--wiki-accent: #4fd6f0;");
    expect(file("fonts.css")).toContain('font-family: "Oxanium Variable"');
  });
});

test("images are named as the Rust side copies them", () => {
  expect(assetFile(`0123456789abcdef${"f".repeat(48)}.webp`)).toBe("0123456789abcdef.webp");
  expect(assetFile("e".repeat(64))).toBe("eeeeeeeeeeeeeeee");
});

test("the timeline page: drawn without script, its chronicle, hidden items left out", async () => {
  await run();
  const ages = file("pages/ages.html");
  expect(ages).toContain("<h1>Les Âges</h1>");
  expect(ages).toContain('class="timeline"');
  // An item standing for a card with a page links to it, under the card's name.
  expect(ages).toContain('<a class="bubble"');
  expect(ages).toContain('href="../pages/apex.html">Apex</a>');
  // Choices by their labels, in the property's order; a date in the world's calendar.
  expect(file("pages/alvar.html")).toContain("<dd>Vivant, Traqué</dd>");
  expect(file("pages/alvar.html")).toContain("<dd>12 AG</dd>");
  // Dates in the world's calendar.
  expect(ages).toContain("12 AG");
  expect(ages).toContain("20 AG – 23 AG");
  expect(ages).toContain("Âge des Gardiens");
  expect(ages).toContain("Gardiens</li>");
  expect(ages).not.toContain("Le secret d&#x27;Alvar");
  expect(ages).not.toContain("<script>");
  // Cause and effect, in the chronicle.
  expect(ages).toContain("Mène à : Guerre des Cristaux");
  expect(file("index.html")).toContain('href="pages/ages.html"');
});

test("a free type colour keeps its variant for the mode the site was exported in", async () => {
  characterColor = "#3366cc";
  const { light, dark } = customVariants("#3366cc");
  await run(undefined, { "--bz-scheme-dark": "1" });
  expect(file("style.css")).toContain("--bz-scheme-dark: 1;");
  const page = file("pages/alvar.html");
  expect(page).toContain(
    `color-mix(in srgb, ${dark} calc(var(--bz-scheme-dark, 0) * 100%), ${light})`,
  );
});

test("the banner and the featured images keep their chosen part (#587)", async () => {
  await run();
  const home = file("index.html");
  expect(home).toMatch(/<img class="banner" src="[^"]+" alt="" style="object-position:30% 85%"\/>/);
  // Alvar's image, in the slideshow and its tile.
  expect(home.match(/object-position:20% 10%/g)).toHaveLength(2);
});
