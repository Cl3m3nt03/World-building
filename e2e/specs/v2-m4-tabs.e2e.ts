/**
 * ADR 0021, step 1 (#666, #667): the document tabs in the top bar. A new
 * document opens in a tab of its own, one already open activates its tab,
 * « + » opens an empty tab, the document menu opens in a new tab, going back
 * to World finds the active tab, and the tabs come back with the world.
 */

import { createCard, createWorld, openCard, openTab, sidebarItem } from "../helpers";

const WORLD = "Onglets";

const strip = () => $('//*[@role="tablist"][@aria-label="Documents ouverts"]');
/** The names of the tabs, in the strip's order. */
const tabNames = () =>
  browser.execute(() =>
    [
      ...document.querySelectorAll('[role="tablist"][aria-label="Documents ouverts"] [role="tab"]'),
    ].map((tab) => tab.getAttribute("aria-label")),
  );
const selectedTab = () =>
  browser.execute(
    () =>
      document
        .querySelector(
          '[role="tablist"][aria-label="Documents ouverts"] [role="tab"][aria-selected="true"]',
        )
        ?.getAttribute("aria-label") ?? null,
  );

describe("ADR 0021: document tabs", () => {
  before(async () => {
    await $("h1=Mondes").waitForDisplayed({ timeout: 30_000 });
    await createWorld(WORLD);
    await openTab("Monde");
    await createCard("Personnage", "Elrond");
    await createCard("Personnage", "Fondcombe");
  });

  it("opens a new document in a new tab", async () => {
    await strip().waitForDisplayed();
    await browser.waitUntil(async () => (await tabNames()).join("|") === "Elrond|Fondcombe", {
      timeoutMsg: "the new cards did not open in tabs of their own",
    });
    expect(await selectedTab()).toBe("Fondcombe");
  });

  it("switches tabs with a click; a document with a tab activates it", async () => {
    await $('//*[@role="tab"][@aria-label="Elrond"]').click();
    await browser.waitUntil(async () => (await $("aria/Nom de la fiche").getValue()) === "Elrond");
    await openCard("Fondcombe");
    expect(await tabNames()).toEqual(["Elrond", "Fondcombe"]);
    expect(await selectedTab()).toBe("Fondcombe");
  });

  it("« + » opens an empty tab, which the next document fills", async () => {
    await $("aria/Ouvrir un nouvel onglet").click();
    await browser.waitUntil(async () => (await selectedTab()) === "Nouvel onglet", {
      timeoutMsg: "« + » did not open an empty tab",
    });
    await $("p=Commencer avec…").waitForDisplayed();
    await createCard("Personnage", "Galadriel");
    await browser.waitUntil(
      async () => (await tabNames()).join("|") === "Elrond|Fondcombe|Galadriel",
      { timeoutMsg: "the new card did not fill the empty tab" },
    );
  });

  it("closes a tab with Delete and opens a document in a new tab from its menu", async () => {
    await browser.execute(() =>
      document.querySelector<HTMLElement>('[role="tab"][aria-label="Fondcombe"]')?.focus(),
    );
    await browser.keys("Delete");
    await browser.waitUntil(async () => (await tabNames()).join("|") === "Elrond|Galadriel", {
      timeoutMsg: "Delete did not close the tab",
    });
    await sidebarItem("Fondcombe").click({ button: "right" });
    await $(
      '//*[@role="menuitem"][starts-with(normalize-space(), "Ouvrir dans un nouvel onglet")]',
    ).click();
    await browser.waitUntil(
      async () => (await tabNames()).join("|") === "Elrond|Galadriel|Fondcombe",
      { timeoutMsg: "« Ouvrir dans un nouvel onglet » did not open a tab" },
    );
    expect(await selectedTab()).toBe("Fondcombe");
  });

  it("back to World finds the active tab", async () => {
    await openTab("Accueil");
    await openTab("Monde");
    await browser.waitUntil(
      async () => (await $("aria/Nom de la fiche").getValue()) === "Fondcombe",
      { timeoutMsg: "back to World did not show the active tab" },
    );
  });

  it("closes with Ctrl+W, reopens with Ctrl+Shift+T and goes round with Ctrl+Tab (#668)", async () => {
    await browser.keys(["Control", "w"]);
    await browser.waitUntil(async () => (await tabNames()).join("|") === "Elrond|Galadriel", {
      timeoutMsg: "Ctrl+W did not close the active tab",
    });
    expect(await selectedTab()).toBe("Galadriel");
    await browser.keys(["Control", "Shift", "t"]);
    await browser.waitUntil(
      async () => (await tabNames()).join("|") === "Elrond|Galadriel|Fondcombe",
      { timeoutMsg: "Ctrl+Shift+T did not reopen the tab at its place" },
    );
    expect(await selectedTab()).toBe("Fondcombe");
    await browser.keys(["Control", "Tab"]);
    await browser.waitUntil(async () => (await selectedTab()) === "Elrond", {
      timeoutMsg: "Ctrl+Tab did not go round to the first tab",
    });
    await browser.keys(["Control", "Shift", "Tab"]);
    await browser.waitUntil(async () => (await selectedTab()) === "Fondcombe", {
      timeoutMsg: "Ctrl+Shift+Tab did not go back",
    });
  });

  it("closes the tab of a trashed document; « Annuler » puts it back (#669)", async () => {
    await sidebarItem("Galadriel").click({ button: "right" });
    await $(
      '//*[@role="menuitem"][starts-with(normalize-space(), "Mettre à la corbeille")]',
    ).click();
    await browser.waitUntil(async () => (await tabNames()).join("|") === "Elrond|Fondcombe", {
      timeoutMsg: "the trashed document kept its tab",
    });
    await $(
      '//li[.//*[normalize-space()="« Galadriel » est dans la corbeille"]]//button[normalize-space()="Annuler"]',
    ).click();
    await browser.waitUntil(
      async () => (await tabNames()).join("|") === "Elrond|Galadriel|Fondcombe",
      { timeoutMsg: "« Annuler » did not bring the tab back at its place" },
    );
    expect(await selectedTab()).toBe("Fondcombe");
  });

  it("brings the tabs back when the world is reopened", async () => {
    await $("button=Mondes").click();
    await $("h1=Mondes").waitForDisplayed();
    await $(`aria/Ouvrir ${WORLD}`).click();
    await strip().waitForDisplayed();
    await browser.waitUntil(
      async () => (await tabNames()).join("|") === "Elrond|Galadriel|Fondcombe",
      { timeoutMsg: "the tabs did not come back" },
    );
    await openTab("Monde");
    await browser.waitUntil(
      async () => (await $("aria/Nom de la fiche").getValue()) === "Fondcombe",
      { timeoutMsg: "the active tab did not come back" },
    );
  });
});
