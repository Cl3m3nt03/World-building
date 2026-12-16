import { afterEach, expect, test, vi } from "vitest";
import { wantsNewTab } from "./open";
import { NEW_TAB_REQUEST_MS, useDocumentTabs } from "./store";

afterEach(() => {
  vi.useRealTimers();
  useDocumentTabs.setState({ nextInNewTab: null });
});

test("a request for a new tab is for the next opening of that document only", () => {
  const { requestNewTab, takeNewTab } = useDocumentTabs.getState();
  requestNewTab("a");
  expect(takeNewTab("a")).toBe(true);
  expect(takeNewTab("a")).toBe(false);

  // Another document opened first: the request is dropped.
  requestNewTab("a");
  expect(takeNewTab("b")).toBe(false);
  expect(takeNewTab("a")).toBe(false);
});

test("a request whose navigation never came is forgotten", () => {
  vi.useFakeTimers();
  const { requestNewTab, takeNewTab } = useDocumentTabs.getState();
  requestNewTab("a");
  vi.advanceTimersByTime(NEW_TAB_REQUEST_MS + 1);
  expect(takeNewTab("a")).toBe(false);
});

test("Ctrl, ⌘ and the middle button ask for a new tab", () => {
  const click = { ctrlKey: false, metaKey: false, button: 0 };
  expect(wantsNewTab(click)).toBe(false);
  expect(wantsNewTab({ ...click, ctrlKey: true })).toBe(true);
  expect(wantsNewTab({ ...click, metaKey: true })).toBe(true);
  expect(wantsNewTab({ ...click, button: 1 })).toBe(true);
});
