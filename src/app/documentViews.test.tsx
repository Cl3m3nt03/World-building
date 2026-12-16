// @vitest-environment jsdom
import { QueryClient } from "@tanstack/react-query";
import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { DocumentKind } from "@/lib/bindings";
import { DOCUMENT_VIEWS } from "./documentViews";
import { renderAt, setUpWorld, tearDownWorld } from "./shell/tabs/testWorld";

const KINDS: DocumentKind[] = ["card", "map", "graph", "tree", "canvas", "timeline"];

test("every kind of document has its view: what it waits for, and its page", () => {
  expect(Object.keys(DOCUMENT_VIEWS).sort()).toEqual([...KINDS].sort());
  for (const kind of KINDS) {
    expect(typeof DOCUMENT_VIEWS[kind].load).toBe("function");
    expect(DOCUMENT_VIEWS[kind].Page).toBeTruthy();
  }
});

test("a view waits for its document's data, as the route did", async () => {
  const queryClient = new QueryClient();
  const ensure = vi.spyOn(queryClient, "ensureQueryData").mockResolvedValue(null);

  await DOCUMENT_VIEWS.card.load(queryClient, "aragorn");

  const keys = ensure.mock.calls.map(([options]) => JSON.stringify(options.queryKey));
  expect(keys).toHaveLength(6);
  expect(keys.some((key) => key.includes("aragorn"))).toBe(true);

  // A failure never blocks the page: it shows the error itself.
  ensure.mockRejectedValue(new Error("gone"));
  await expect(DOCUMENT_VIEWS.map.load(queryClient, "carte")).resolves.toBeUndefined();
});

test("a document's route loads and shows it through its view", async () => {
  setUpWorld();
  const load = vi.spyOn(DOCUMENT_VIEWS.card, "load");
  try {
    await renderAt("/world/demo/world/card/aragorn");
    expect(load).toHaveBeenCalledWith(expect.anything(), "aragorn");
    expect(((await screen.findByLabelText("Nom de la fiche")) as HTMLInputElement).value).toBe(
      "Aragorn",
    );
  } finally {
    tearDownWorld();
  }
});
