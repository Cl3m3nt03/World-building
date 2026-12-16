/**
 * M11 scenarios (docs/roadmap/M11-frise.md, 11.7), the acceptance criteria
 * of docs/features/09-frise.md:
 * - the world's calendar set (an era, a renamed weekday, ADR 0022);
 * - a timeline made with an earliest date, two cards placed on it, one made a period;
 * - « Cité dans » of a card opens the timeline on its item;
 * - an item moved a year later, kept after reopening the world;
 * - the timeline shown as a calendar, its year items in « Toute l'année » (ADR 0022),
 *   an event added on a day there, found on the timeline, and a card's date
 *   shown by « Dates des fiches ».
 */

import {
  createCard,
  createWorld,
  currentWorldButton,
  openTab,
  openWorldSettings,
  sidebarItem,
} from "../helpers";

const WORLD = "Westeros";
const TIMELINE = "Nouvelle frise";
const YEAR = 360;

type Item = { cardId: string | null; start: number; end: number | null };
type Invoke = { invoke: (command: string, args?: object) => Promise<unknown> };

/** The timeline's items as saved by the Rust side, with their cards' names. */
const saved = () =>
  browser.execute(async (title) => {
    const internals = (window as unknown as { __TAURI_INTERNALS__: Invoke }).__TAURI_INTERNALS__;
    const tree = (await internals.invoke("document_tree")) as {
      documents: { id: string; title: string; kind: string }[];
    };
    const timeline = tree.documents.find(
      (candidate) => candidate.title === title && candidate.kind === "timeline",
    );
    if (!timeline) return null;
    const cards = (await internals.invoke("list_cards", { trashed: false })) as {
      id: string;
      title: string;
    }[];
    const { items } = (await internals.invoke("get_timeline", { id: timeline.id })) as {
      items: Item[];
    };
    return items.map((item) => ({
      ...item,
      card: cards.find((card) => card.id === item.cardId)?.title ?? null,
    }));
  }, TIMELINE);

/** The saved item standing for `card`, once it matches `check`. */
async function itemOf(card: string, check: (item: Item) => boolean, message: string) {
  let found: Item | undefined;
  await browser.waitUntil(
    async () => {
      found = (await saved())?.find((item) => item.card === card);
      return found !== undefined && check(found);
    },
    { timeoutMsg: message },
  );
  return found as Item;
}

/** A bubble of the axis view, by the start of its name. */
const bubble = (name: string) =>
  $(`//*[@role="application"]//button[starts-with(@aria-label, "${name}, ")]`);

const dialog = () => $('[role="dialog"]');

describe("M11: the timeline", () => {
  it("sets the world's calendar: an era from year 0", async () => {
    await createWorld(WORLD);
    await openTab("Monde");
    await createCard("Personnage", "Robert Baratheon");
    await createCard("Personnage", "Eddard Stark");

    await openWorldSettings(WORLD);
    await dialog().$('//*[@role="tab"][normalize-space()="Calendrier"]').click();
    await dialog().$("button=Ajouter une ère").click();
    await dialog().$("aria/Nom de l'ère").setValue("Après la Conquête");
    await dialog().$("aria/Abréviation").setValue("AC");
    await dialog().$("span*=Exemple : Dimanche 12 du 3e mois 298 AC").waitForDisplayed({
      timeoutMsg: "the example date did not use the era",
    });
    // The week: Monday to Sunday by default; its seventh day renamed.
    const sunday = dialog().$("aria/Nom du jour 7");
    await sunday.scrollIntoView();
    await sunday.clearValue();
    await sunday.setValue("Sabbat");
    await dialog().$("span*=Exemple : Sabbat 12 du 3e mois 298 AC").waitForDisplayed({
      timeoutMsg: "the example date did not use the weekday's name",
    });
    await dialog().$("button=Enregistrer le calendrier").click();
    await browser.waitUntil(
      async () =>
        browser.execute(async () => {
          const internals = (window as unknown as { __TAURI_INTERNALS__: Invoke })
            .__TAURI_INTERNALS__;
          const world = (await internals.invoke("current_world")) as {
            calendar: { eras: { abbreviation: string }[]; week?: { days: string[] } | null };
          };
          return (
            world.calendar.eras[0]?.abbreviation === "AC" &&
            world.calendar.week?.days[6] === "Sabbat"
          );
        }),
      { timeoutMsg: "the calendar was not saved" },
    );
    await browser.keys("Escape");
    await dialog().waitForExist({ reverse: true });
  });

  it("places two cards on a new timeline, and makes one a period", async () => {
    await $("aria/Nouveau document (carte, graphe, arbre, atelier, frise…)").click();
    await $('//*[@role="menuitem"][normalize-space()="Nouvelle frise"]').click();
    // The new timeline's dialog: its earliest date set (year 0 AC, #623).
    // Its first switch is « Date minimum » (the second, « Date maximum »).
    const earliest = dialog().$('[role="switch"]');
    await earliest.waitForDisplayed();
    await earliest.click();
    await browser.waitUntil(async () => (await earliest.getAttribute("aria-checked")) === "true", {
      timeoutMsg: "the earliest date was not switched on",
    });
    await dialog().$("button=Créer la frise").click();
    await $(`aria/Frise ${TIMELINE}`).waitForDisplayed({ timeoutMsg: "the timeline did not open" });
    await browser.waitUntil(
      async () =>
        browser.execute(async (title) => {
          const internals = (window as unknown as { __TAURI_INTERNALS__: Invoke })
            .__TAURI_INTERNALS__;
          const tree = (await internals.invoke("document_tree")) as {
            documents: { id: string; title: string; kind: string }[];
          };
          const made = tree.documents.find(
            (candidate) => candidate.title === title && candidate.kind === "timeline",
          );
          if (!made) return false;
          const { bounds } = (await internals.invoke("get_timeline", { id: made.id })) as {
            bounds: { from: { days: number } | null; to: unknown };
          };
          return bounds.from?.days === 0 && bounds.to === null;
        }, TIMELINE),
      { timeoutMsg: "the timeline's earliest date was not saved" },
    );

    await $("button=Ajouter").click();
    await $('//*[@role="menuitem"][normalize-space()="Des fiches…"]').click();
    await dialog().$("aria/Chercher une fiche").waitForDisplayed();
    await dialog().$('//label[contains(., "Robert Baratheon")]//input').click();
    await dialog().$('//label[contains(., "Eddard Stark")]//input').click();
    const year = await dialog().$("aria/Année");
    await year.clearValue();
    await year.setValue("283");
    await dialog().$("button=Placer 2 fiches").click();
    await itemOf("Robert Baratheon", (item) => item.start === 283 * YEAR, "Robert was not placed");
    await itemOf("Eddard Stark", (item) => item.start === 283 * YEAR, "Eddard was not placed");
    // The first placed item opened in its card: closed, so it hides no bubble.
    await $("aria/Fermer le détail").click();
    await $("aria/Élément sélectionné").waitForExist({ reverse: true });

    // Eddard becomes a period, from the item's card.
    await bubble("Eddard Stark").click();
    const card = await $("aria/Élément sélectionné");
    await card.$("button*=283 AC").click();
    await card.$('//*[@role="switch"]').click();
    await itemOf("Eddard Stark", (item) => item.end !== null, "Eddard did not become a period");
    await card.$("aria/Fermer le détail").click();
  });

  it("opens the timeline on a card's item from « Cité dans »", async () => {
    await bubble("Robert Baratheon").doubleClick();
    await browser.waitUntil(
      async () => (await $("aria/Nom de la fiche").getValue()) === "Robert Baratheon",
      { timeoutMsg: "the double click did not open Robert's card" },
    );
    const cited = await $("aria/Cité dans");
    await cited.scrollIntoView();
    await cited.$(`a*=${TIMELINE}`).click();
    await browser.waitUntil(
      async () => (await bubble("Robert Baratheon").getAttribute("aria-pressed")) === "true",
      { timeoutMsg: "the timeline did not open with Robert selected" },
    );
  });

  it("keeps an item moved a year later after reopening the world", async () => {
    // Alt + right arrow: one unit later, never finer than the date (a year).
    // The bubble takes the focus by script: the item card, open beside it in
    // the CI's small window, could catch a click.
    await browser.execute(
      (element) => (element as unknown as HTMLElement).focus(),
      await bubble("Robert Baratheon"),
    );
    await browser.keys(["Alt", "ArrowRight"]);
    await itemOf(
      "Robert Baratheon",
      (item) => item.start === 284 * YEAR,
      "Robert was not moved a year later",
    );

    await $("button=Mondes").click();
    await $("h1=Mondes").waitForDisplayed();
    await $(`aria/Ouvrir ${WORLD}`).click();
    await currentWorldButton(WORLD).waitForDisplayed();
    await openTab("Monde");
    await sidebarItem(TIMELINE).click();
    await $("aria/Robert Baratheon, 284 AC").waitForDisplayed({
      timeoutMsg: "the move was not kept",
    });
    await itemOf("Robert Baratheon", (item) => item.start === 284 * YEAR, "the move was lost");
  });

  it("shows the timeline as a calendar, year items in « Toute l'année »", async () => {
    await $('//*[@role="radio"][normalize-space()="Calendrier"]').click();
    await $('//*[@role="grid"][starts-with(@aria-label, "Calendrier de ")]').waitForDisplayed({
      timeoutMsg: "the calendar did not show",
    });
    // To the year 284 AC: its first month, Robert dated to the year in the band.
    await $("button=Aller à une date").click();
    const year = await $('[role="dialog"]').$("aria/Année");
    await year.clearValue();
    await year.setValue("284");
    await $('[role="dialog"]').$("button=Y aller").click();
    await $(`aria/Calendrier de ${TIMELINE} : 1er mois 284 AC`).waitForDisplayed({
      timeoutMsg: "the calendar did not go to 284 AC",
    });
    const band = await $("aria/Toute l'année");
    const robert = await band.$("aria/Robert Baratheon, 284 AC");
    await robert.waitForDisplayed({ timeoutMsg: "Robert was not in « Toute l'année »" });
    // Never on the first day of the year: its cell has no item.
    await $(
      '//*[@role="gridcell"][starts-with(@aria-label, "1 du 1er mois 284 AC, ")]',
    ).waitForExist();
    const first = await $(
      '//*[@role="gridcell"][starts-with(@aria-label, "1 du 1er mois 284 AC, ")]',
    ).getAttribute("aria-label");
    expect(first).not.toContain("élément");
    await robert.click();
    await $("aria/Élément sélectionné").waitForDisplayed({
      timeoutMsg: "the band's item did not open in its card",
    });
    await $("aria/Fermer le détail").click();

    // A click on a day adds an event there (#663), and the timeline has it.
    const day = '//*[@role="gridcell"][starts-with(@aria-label, "15 du 1er mois 284 AC, ")]';
    await $(day).click();
    const name = await $('[role="dialog"]').$("aria/Nouvel événement ce jour");
    await name.waitForDisplayed({ timeoutMsg: "the day did not open its « Ajouter »" });
    await name.setValue("Tournoi");
    await $('[role="dialog"]').$("button=Ajouter").click();
    await $(`${day}[contains(@aria-label, "Tournoi")]`).waitForExist({
      timeoutMsg: "the new event is not on its day",
    });

    // The cards' dates (#664): Robert's coronation, set by script on his card,
    // shows on its day once « Dates des fiches » is on; it is not an item.
    await browser.execute(
      async (days) => {
        const internals = (window as unknown as { __TAURI_INTERNALS__: Invoke })
          .__TAURI_INTERNALS__;
        const cards = (await internals.invoke("list_cards", { trashed: false })) as {
          id: string;
          title: string;
        }[];
        const robert = cards.find((card) => card.title === "Robert Baratheon");
        if (!robert) return;
        const property = (await internals.invoke("create_property", {
          owner: { on: "card", cardId: robert.id },
          label: "Sacre",
          kind: "date",
        })) as { id: string };
        await internals.invoke("set_property_value", {
          cardId: robert.id,
          propertyId: property.id,
          value: { kind: "date", value: { days, precision: "day" } },
        });
      },
      284 * YEAR + 19,
    );
    await $("aria/Dates des fiches").click();
    await $(
      "aria/Robert Baratheon · Sacre, 20 du 1er mois 284 AC (date d'une fiche : ouvrir la fiche)",
    ).waitForExist({ timeoutMsg: "the card's date is not on the calendar" });
    expect((await saved())?.some((item) => item.start === 284 * YEAR + 19)).toBe(false);

    await $('//*[@role="radio"][normalize-space()="Frise"]').click();
    await $("aria/Robert Baratheon, 284 AC").waitForDisplayed({
      timeoutMsg: "the timeline did not come back",
    });
    await $("aria/Tournoi, 15 du 1er mois 284 AC").waitForExist({
      timeoutMsg: "the event made in the calendar is not on the timeline",
    });
  });
});
