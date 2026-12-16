/**
 * The world's own fonts (ADR 0020): imported, loaded, deleted.
 */

import path from "node:path";
import { createWorld, openWorldSettings } from "../helpers";

const WORLD = "Typographe";
/** A font of the repository (SIL OFL): the app also ships it, under another name. */
const FONT = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "src-tauri",
  "fonts",
  "SpaceMono-Regular.ttf",
);

/** The next file dialog answers `value` (src/lib/dialogs.ts). */
async function answerDialog(value: string[]) {
  await browser.execute((answer) => {
    const page = window as Window & { __bzE2eDialogAnswers?: string[][] };
    page.__bzE2eDialogAnswers = [...(page.__bzE2eDialogAnswers ?? []), answer];
  }, value);
}

/** The fonts of the world that the document holds, loaded. */
const loadedFonts = () =>
  browser.execute(() =>
    [...document.fonts]
      .filter((face) => face.family.replaceAll('"', "").startsWith("world:"))
      .map((face) => `${face.family.replaceAll('"', "")} ${face.status}`),
  );

async function openFonts() {
  await openWorldSettings(WORLD);
  await $('//*[@role="dialog"]//*[@role="tab"][normalize-space()="Polices"]').click();
  await $('//*[@role="dialog"]//h2[normalize-space()="Polices"]').waitForDisplayed();
}

describe("ADR 0020: the fonts of a world", () => {
  before(async () => {
    await $("h1=Mondes").waitForDisplayed({ timeout: 30_000 });
    await createWorld(WORLD);
  });

  it("imports a font file, which the world then shows", async () => {
    await openFonts();
    await $("p=Ce monde n'a pas encore de police à lui.").waitForDisplayed();
    await answerDialog([FONT]);
    await $('//*[@role="dialog"]//button[normalize-space()="Importer"]').click();
    await $("p=Police ajoutée au monde : Space Mono.").waitForDisplayed();
    await $('//*[@role="dialog"]//h3[normalize-space()="Space Mono"]').waitForDisplayed();
    // Given to the document as bytes: the CSP did not refuse it.
    await browser.waitUntil(
      async () => (await loadedFonts()).join() === "world:Space Mono loaded",
      {
        timeoutMsg: "the imported font was not loaded in the document",
      },
    );
  });

  it("refuses a file that is not a font", async () => {
    await answerDialog([path.resolve(import.meta.dirname, "..", "..", "package.json")]);
    await $('//*[@role="dialog"]//button[normalize-space()="Importer"]').click();
    await $('//*[@role="dialog"]//*[@role="alert"]').waitForDisplayed();
    await expect($('//*[@role="dialog"]//*[@role="alert"]')).toHaveText(
      expect.stringContaining("choisissez un fichier .ttf ou .otf"),
    );
  });

  it("deletes it, and the document no longer holds it", async () => {
    await $("aria/Supprimer la police Space Mono").click();
    const confirm = await $('//*[@role="dialog"][.//h2[contains(., "Supprimer « Space Mono »")]]');
    await confirm.waitForDisplayed();
    await confirm.$("button=Supprimer").click();
    await $("p=« Space Mono » a été supprimée du monde.").waitForDisplayed();
    await browser.waitUntil(async () => (await loadedFonts()).length === 0, {
      timeoutMsg: "the deleted font stayed in the document",
    });
    await browser.keys("Escape");
    await $('[role="dialog"]').waitForExist({ reverse: true });
  });
});
