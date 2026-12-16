import { createWorld, currentWorldButton } from "../helpers";

// V2-M2 (docs/roadmap/V2-M2-accueil.md): the start screen, the creation of a
// world, its Home, the world's card in the top bar and the search button.
// The specs run one after the other on the same BUILDERZ_HOME, so the worlds
// of the earlier specs are in the list too: these two are the latest opened.
const FIRST = "Atlas Un";
const SECOND = "Atlas Deux";

const backToWorlds = async () => {
  await $("button=Mondes").click();
  await $("h1=Mondes").waitForDisplayed();
};

describe("V2-M2: home and navigation", () => {
  before(async () => {
    await $("h1=Mondes").waitForDisplayed({ timeout: 30_000 });
  });

  it("creates a world with a genre tile and opens its Home on the world itself", async () => {
    await createWorld(FIRST, "Science-fiction");
    await expect($(`h1=Bienvenue dans ${FIRST}`)).toBeDisplayed();
    // No image yet: the header offers a cover, and the genre is said.
    await expect($("button=Ajouter une couverture")).toBeDisplayed();
    await expect($("p*=Science-fiction")).toBeDisplayed();
  });

  it("lays out its Home: a block taken out of its line, then the layout reset (#646)", async () => {
    await $("button=Modifier l'accueil").click();
    await $("button=Terminé").waitForDisplayed();
    await $('[aria-label="Disposition du bloc « Gérer »"]').click();
    await $('//*[@role="menuitem"][normalize-space()="Sortir de la ligne"]').click();
    // « Gérer » now has a line of its own, between the graph and the recent documents.
    const order = async () =>
      browser.execute(() =>
        Array.from(document.querySelectorAll("[data-home-line] h2")).map((h) => h.textContent),
      );
    await browser.waitUntil(
      async () => (await order()).join("|") === "Aperçu du graphe|Gérer|Documents récents",
      { timeoutMsg: "« Gérer » did not leave its line" },
    );
    // The border under a block sets its height in rows (#658).
    const height = await $('[aria-label="Hauteur du bloc « Gérer »"]');
    await height.click();
    await browser.keys("End");
    await expect(height).toHaveAttribute("aria-valuetext", "30 rangées");
    await $("button=Rétablir la disposition").click();
    await browser.waitUntil(
      async () =>
        (await order()).join("|") === "Aperçu du graphe|Gérer|Documents récents" &&
        (await browser.execute(() => document.querySelectorAll("[data-home-line]").length)) === 2,
      { timeoutMsg: "the layout was not reset" },
    );
    await $("button=Terminé").click();
    await $("button=Modifier l'accueil").waitForDisplayed();
  });

  it("carries a block with the keyboard into a free place (#657)", async () => {
    await $("button=Modifier l'accueil").click();
    await $("button=Terminé").waitForDisplayed();
    // A real click on the handle gives it the focus; Space, ↓, Space carry « Gérer » under itself.
    await $('[aria-label^="Déplacer le bloc « Gérer »"]').click();
    await browser.keys(" ");
    await browser.keys("ArrowDown");
    await browser.keys(" ");
    const lines = async () =>
      browser.execute(() =>
        Array.from(document.querySelectorAll("[data-home-line]")).map((line) =>
          Array.from(line.querySelectorAll("h2"))
            .map((h) => h.textContent)
            .join("+"),
        ),
      );
    await browser.waitUntil(
      async () => (await lines()).join("|") === "Aperçu du graphe|Documents récents+Gérer",
      { timeoutMsg: "« Gérer » did not go into the free place under it" },
    );
    await $("button=Rétablir la disposition").click();
    await $("button=Terminé").click();
    await $("button=Modifier l'accueil").waitForDisplayed();
  });

  it("adds the cards of a type to its Home (#648)", async () => {
    await $("button=Modifier l'accueil").click();
    await $("button=Ajouter un bloc").click();
    await $(`//*[@role="menuitem"][normalize-space()="Fiches d'un type"]`).click();
    await $('//*[@role="menuitem"][normalize-space()="Personnage"]').click();
    // Its count shows on the block (#659).
    await expect($('[aria-label="Nombre affiché dans « Personnage » : 8"]')).toBeDisplayed();
    // Its properties are picked in a dialog (#654); Escape leaves it unchanged.
    await $('[aria-label="Disposition du bloc « Personnage »"]').click();
    await $('//*[@role="menuitem"][normalize-space()="Propriétés montrées…"]').click();
    const dialog = await $('[role="dialog"]');
    await dialog.waitForDisplayed();
    await expect(dialog).toHaveText(expect.stringContaining("Propriétés montrées : Personnage"));
    await expect(dialog).toHaveText(expect.stringContaining("0 / 4 cochées"));
    await browser.keys("Escape");
    await dialog.waitForExist({ reverse: true });
    await $("button=Terminé").click();
    // No character yet: the block, named after its type, says so.
    await expect($("p=Aucune fiche « Personnage » pour l'instant.")).toBeDisplayed();
    await expect($("h2=Personnage")).toBeDisplayed();
  });

  it("asks for a name on the spot", async () => {
    await backToWorlds();
    await $("button=Créer un monde").click();
    await $("aria/Nom").waitForDisplayed();
    await $("button=Créer").click();
    await expect($("p=Donnez un nom à votre monde.")).toBeDisplayed();
    await expect($("aria/Nom")).toHaveAttribute("aria-invalid", "true");
    await browser.keys("Escape");
    await $('[role="dialog"]').waitForExist({ reverse: true });
  });

  it("puts the last opened world forward, the others in the grid", async () => {
    await createWorld(SECOND);
    await backToWorlds();
    const banner = await $(`aria/Ouvrir ${SECOND}`);
    await expect(banner).toHaveText(expect.stringContaining("Reprendre"));
    await expect($(`//ul//*[@aria-label="Ouvrir ${FIRST}"]`)).toBeDisplayed();
  });

  it("switches world from the world's card", async () => {
    await $(`aria/Ouvrir ${SECOND}`).click();
    await currentWorldButton(SECOND).waitForDisplayed();
    await currentWorldButton(SECOND).click();
    const card = await $(`[role="dialog"][aria-label="Le monde ${SECOND}"]`);
    await card.waitForDisplayed();
    await card.$(`button*=${FIRST}`).click();
    await currentWorldButton(FIRST).waitForDisplayed();
    await expect($(`h1=Bienvenue dans ${FIRST}`)).toBeDisplayed();
  });

  it("the search button opens the World tab with the search field focused", async () => {
    await $('button[aria-label="Rechercher"]').click();
    await expect(browser).toHaveUrl(expect.stringContaining("/world"));
    const search = await $('aside input[role="combobox"]');
    await search.waitForDisplayed();
    await browser.waitUntil(async () => (await search.isFocused()) === true, {
      timeoutMsg: "the search field did not take the focus",
    });
  });

  it("leaving the world puts the focus on the list's title", async () => {
    await backToWorlds();
    await browser.waitUntil(
      async () => (await browser.execute(() => document.activeElement?.tagName)) === "H1",
      { timeoutMsg: "the focus is not on the world list's title" },
    );
  });
});
