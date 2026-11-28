/**
 * M2 scenarios (docs/roadmap/M2-cartes-et-types.md, 2.14), after the
 * acceptance criteria of docs/features/01-cartes-et-types.md:
 * - a type property shows on the cards of the type, old and new;
 * - a link property and a mention each give a backlink on their target;
 * - a new card starts with its type's guided template, unless the type has
 *   "Apply the template on creation" off (V2-3.5);
 * - a guided template applied to a card with text loses nothing.
 */

import { createCard, createWorld, openCard, openTab } from "../helpers";

const WORLD = "Terre du Milieu";

const popover = () => $('[data-slot="popover-content"]');

/**
 * In the open types screen, adds a property to the selected type: its name,
 * then its kind in the small window (V2-3.6, as on a card).
 */
async function addTypeProperty(label: string, kind: string) {
  await $("button=Ajouter une propriété").click();
  const name = await popover().$("input");
  await name.waitForDisplayed();
  await name.setValue(label);
  await popover().$(`button=${kind}`).click();
  await popover().waitForExist({ reverse: true });
  await $(`aria/Modifier la propriété ${label}`).waitForDisplayed();
}

async function openTypes() {
  await openTab("Accueil");
  await $("button=Types").click();
  await $("aria/Nom du type").waitForDisplayed();
}

async function closeTypes() {
  await browser.keys("Escape");
  await $('[role="dialog"]').waitForExist({ reverse: true });
}

/** A section title in the open card's content. */
const contentHeading = (title: string) =>
  $(`//section[@aria-label="Contenu"]//h2[normalize-space()="${title}"]`);

/** "Cited in" entries of the open card, as their text. */
async function backlinks(): Promise<string[]> {
  const section = await $('section[aria-label="Cité dans"]');
  const texts: string[] = [];
  for (const link of await section.$$("a")) texts.push(await link.getText());
  return texts;
}

describe("M2: cards, properties, links and templates", () => {
  it("creates a world", async () => {
    await $("h1=Mondes").waitForDisplayed({ timeout: 30_000 });
    await createWorld(WORLD);
  });

  it("shows a type property on the cards of the type, created before and after it", async () => {
    await openTab("Monde");
    await createCard("Personnage", "Frodon");
    // A new card starts with the sections of its type's template (V2-3.5).
    for (const heading of ["Passé", "Personnalité", "Apparence"]) {
      await contentHeading(heading).waitForDisplayed();
    }

    await openTypes();
    await addTypeProperty("Âge", "Nombre");
    // "Apply the changes to all the cards of this type?" Yes: Frodon too.
    await $("button=Oui").click();
    await $("button=Oui").waitForExist({ reverse: true });
    await closeTypes();

    await openTab("Monde");
    await createCard("Personnage", "Sam");
    await createCard("Personnage", "Merry");
    for (const title of ["Frodon", "Sam", "Merry"]) {
      await openCard(title);
      await expect($('input[aria-label="Âge"]')).toBeDisplayed();
    }
  });

  it("gives a backlink to the target of a link property and of a mention", async () => {
    await openTypes();
    await addTypeProperty("Lieu de naissance", "N'importe quelle fiche");
    await $("button=Oui").click();
    // Characters created from now on start empty.
    const onCreate = await $(
      '//button[@role="switch"][@id=//label[normalize-space()="Appliquer le modèle à la création"]/@for]',
    );
    await expect(onCreate).toHaveAttribute("aria-checked", "true");
    await onCreate.click();
    await expect(onCreate).toHaveAttribute("aria-checked", "false");
    await closeTypes();

    await openTab("Monde");
    await createCard("Lieu", "Gondor");
    await createCard("Personnage", "Boromir");
    await createCard("Personnage", "Aragorn");

    // Link property: pick Gondor with the keyboard.
    await $("aria/Choisir une fiche pour Lieu de naissance").click();
    const search = await $('input[role="combobox"]');
    await search.waitForDisplayed();
    await browser.keys("Gond");
    await $('//*[@role="option"][normalize-space()="Gondor"]').waitForDisplayed();
    await browser.keys("Enter");
    await $('section[aria-label="Propriétés"]').$("a=Gondor").waitForDisplayed();

    // Mention: "@Boro" in a text block, picked with Enter.
    await $("button*=Commencez à écrire").click();
    await $("aria/Bloc de texte 1").waitForDisplayed();
    await browser.keys("Ami de ");
    await browser.keys("@Boro");
    await $('//*[@role="option"][contains(normalize-space(), "Boromir")]').waitForDisplayed();
    await browser.keys("Enter");
    await $("aria/Ouvrir la fiche Boromir").waitForDisplayed();

    await openCard("Gondor");
    await browser.waitUntil(
      async () =>
        (await backlinks()).some(
          (text) => text.includes("Aragorn") && text.includes("Lieu de naissance"),
        ),
      {
        timeoutMsg: "Gondor does not list Aragorn in its backlinks",
      },
    );

    await openCard("Boromir");
    await browser.waitUntil(
      async () =>
        (await backlinks()).some((text) => text.includes("Aragorn") && text.includes("mention")),
      {
        timeoutMsg: "Boromir does not list Aragorn's mention in its backlinks",
      },
    );
  });

  it("applies a guided template to a card with text without losing anything", async () => {
    await openCard("Aragorn");
    await $("aria/Actions de la fiche").click();
    await $(
      '//*[@role="menuitem"][normalize-space()="Appliquer le modèle « Personnage »"]',
    ).click();

    for (const heading of ["Passé", "Personnalité", "Apparence"]) {
      await $(
        `//section[@aria-label="Contenu"]//h2[normalize-space()="${heading}"]`,
      ).waitForDisplayed();
    }
    // The text written before is still there, first.
    await expect($("aria/Bloc de texte 1")).toHaveText(expect.stringContaining("Ami de"));

    // And kept after leaving the card and coming back.
    await openCard("Gondor");
    await openCard("Aragorn");
    await $(
      '//section[@aria-label="Contenu"]//h2[normalize-space()="Apparence"]',
    ).waitForDisplayed();
    await expect($("aria/Bloc de texte 1")).toHaveText(expect.stringContaining("Ami de"));
  });

  it("gives a long help question its own height", async () => {
    await openTypes();
    await $('//*[@role="dialog"]//button[starts-with(normalize-space(), "Lieu")]').click();
    await $("aria/Question d'aide de la section 1").setValue(
      "Une question d'aide bien plus longue qu'une ligne ".repeat(6),
    );
    await browser.pause(800);
    await closeTypes();

    await openTab("Monde");
    await createCard("Lieu", "Rohan");
    await contentHeading("Géographie").waitForDisplayed();
    const height = await browser.execute(
      () => document.querySelector(".card-text p.is-empty")?.getBoundingClientRect().height ?? 0,
    );
    expect(height).toBeGreaterThan(40);
  });

  it("keeps a custom colour picked for a type (#587)", async () => {
    await openTypes();
    await $('//*[@role="dialog"]//button[starts-with(normalize-space(), "Lieu")]').click();
    // The system colour picker is not part of the page: drag then close it
    // the way it reports to the page, `input` events then `change`.
    await browser.execute(() => {
      const input = document.querySelector<HTMLInputElement>('[role="dialog"] input[type="color"]');
      if (!input) throw new Error("no custom colour");
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      for (const color of ["#1e70aa", "#1e80aa", "#1e90aa"]) {
        setValue?.call(input, color);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await $("aria/Couleur personnalisée (#1e90aa)").waitForExist();
    await closeTypes();

    await openTypes();
    await $('//*[@role="dialog"]//button[starts-with(normalize-space(), "Lieu")]').click();
    await $("aria/Couleur personnalisée (#1e90aa)").waitForExist();
    await closeTypes();
  });
});
