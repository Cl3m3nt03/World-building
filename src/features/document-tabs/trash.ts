import { closeTab, reopenTab, tabOf } from "./model";
import { tabsState, useDocumentTabs } from "./store";

/**
 * A document went to the trash (ADR 0021, rule 12): its tab closes, kept
 * with its place for the notification's « Annuler » (#604). Whether it was
 * the active tab.
 */
export function closeTrashedTab(document: string): boolean {
  const store = useDocumentTabs.getState();
  const { tabs, active } = tabsState();
  const index = tabs.findIndex((tab) => tab.document === document);
  const tab = tabs[index];
  if (!tab) return false;
  const wasActive = tab.id === active;
  store.update((state) => closeTab(state, tab.id));
  const successor = wasActive ? tabsState().active : undefined;
  store.keepTrashed(document, { tab, index, successor });
  return wasActive;
}

/**
 * « Annuler »: the document's tab back at its place. Active again if it
 * was and nothing else was shown since (the tab that took its place, or
 * World's home, is still active). Nothing if it had no tab, or if it has
 * one again.
 */
export function restoreTrashedTab(document: string): void {
  const store = useDocumentTabs.getState();
  const kept = store.takeTrashed(document);
  if (!kept) return;
  store.update((state) => {
    const { state: next, full } = reopenTab(state, kept);
    if (full) return state;
    const shownSince = kept.successor === undefined || state.active !== kept.successor;
    return shownSince ? { ...next, active: state.active } : next;
  });
}

/**
 * Shows the active tab, or World's home with none: what is left after a
 * document was taken away. `fallback` when no shell is there to do it.
 */
export function showActiveTab(fallback: () => void): void {
  const shower = useDocumentTabs.getState().shower;
  if (shower) shower();
  else fallback();
}

/**
 * Whether a document taken out of the trash by « Annuler » shows again: its
 * tab is active again (nothing else was shown since), or, without a tab, the
 * page left is still World's home (`onWorldHome`).
 */
export function showsAgainAfterUndo(document: string, onWorldHome: boolean): boolean {
  const state = tabsState();
  const tab = tabOf(state, document);
  return tab ? tab.id === state.active : onWorldHome;
}
