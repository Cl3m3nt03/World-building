/**
 * ADR 0021, step 1 (#666): the document tabs in the top bar. A document
 * opens in the active tab, « + » opens an empty one, going back to World
 * finds the active tab, and the tabs come back when the world is reopened.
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

  it("opens a document in the active tab", async () => {
    await strip().waitForDisplayed();
    await browser.waitUntil(async () => (await tabNames()).join("|") === "Fondcombe", {
      timeoutMsg: "the created card did not fill the active tab",
    });
    await openCard("Elrond");
    await browser.waitUntil(async () => (await tabNames()).join("|") === "Elrond", {
      timeoutMsg: "the card did not open in the active tab",
    });
    expect(await selectedTab()).toBe("Elrond");
  });

  it("« + » opens an empty tab, which the next document fills", async () => {
    await $("aria/Ouvrir un nouvel onglet").click();
    await browser.waitUntil(async () => (await selectedTab()) === "Nouvel onglet", {
      timeoutMsg: "« + » did not open an empty tab",
    });
    await $("p=Commencer avec…").waitForDisplayed();
    await sidebarItem("Fondcombe").click();
    await browser.waitUntil(async () => (await tabNames()).join("|") === "Elrond|Fondcombe", {
      timeoutMsg: "the document did not fill the empty tab",
    });
  });

  it("switches tabs with a click, and back to World finds the active tab", async () => {
    await $('//*[@role="tab"][@aria-label="Elrond"]').click();
    await browser.waitUntil(async () => (await $("aria/Nom de la fiche").getValue()) === "Elrond");
    await openTab("Accueil");
    await openTab("Monde");
    await browser.waitUntil(async () => (await $("aria/Nom de la fiche").getValue()) === "Elrond", {
      timeoutMsg: "back to World did not show the active tab",
    });
    expect(await selectedTab()).toBe("Elrond");
  });

  it("brings the tabs back when the world is reopened", async () => {
    await $("button=Mondes").click();
    await $("h1=Mondes").waitForDisplayed();
    await $(`aria/Ouvrir ${WORLD}`).click();
    await strip().waitForDisplayed();
    await browser.waitUntil(async () => (await tabNames()).join("|") === "Elrond|Fondcombe", {
      timeoutMsg: "the tabs did not come back",
    });
    await openTab("Monde");
    await browser.waitUntil(async () => (await $("aria/Nom de la fiche").getValue()) === "Elrond", {
      timeoutMsg: "the active tab did not come back",
    });
  });
});
