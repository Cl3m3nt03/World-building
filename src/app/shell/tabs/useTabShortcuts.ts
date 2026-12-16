import { useEffect } from "react";
import { useDocumentTabs } from "@/features/document-tabs";
import { useTabActions } from "./useTabActions";

/** A modal dialog is open: the page under it keeps its keys to itself. */
function dialogOpen(): boolean {
  return (
    document.querySelector(
      '[data-slot="dialog-content"][data-state="open"], [role="alertdialog"]',
    ) !== null
  );
}

/**
 * The keyboard of the document tabs (ADR 0021, rule 9), in World only:
 * - Ctrl+W closes the active tab;
 * - Ctrl+Shift+T reopens the last closed one;
 * - Ctrl+Tab and Ctrl+Shift+Tab, Ctrl+PageDown and Ctrl+PageUp: the next
 *   and previous tab, round.
 * Listened in capture, like Ctrl+K, to come before an editor; the letters
 * are read on `event.key`, so they follow the keyboard's layout (AZERTY).
 */
export function useTabShortcuts(enabled: boolean) {
  const { close, reopen, cycle } = useTabActions();
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || dialogOpen()) return;
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      let run: (() => void) | undefined;
      if (key === "Tab") run = () => cycle(event.shiftKey ? -1 : 1);
      else if (key === "PageDown" && !event.shiftKey) run = () => cycle(1);
      else if (key === "PageUp" && !event.shiftKey) run = () => cycle(-1);
      else if (key === "w" && !event.shiftKey) {
        run = () => {
          const active = useDocumentTabs.getState().active;
          if (active) close(active, { inWorld: true });
        };
      } else if (key === "t" && event.shiftKey) run = reopen;
      if (!run) return;
      event.preventDefault();
      event.stopPropagation();
      run();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [enabled, close, reopen, cycle]);
}
