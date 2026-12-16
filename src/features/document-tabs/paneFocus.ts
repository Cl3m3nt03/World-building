import { createContext, useCallback, useContext, useRef } from "react";

/**
 * Whether the document shown here is in the active pane (ADR 0021, step 2).
 * Outside a side by side there is one document, so it always is.
 */
export const PaneActiveContext = createContext(true);

/**
 * Whether this document's pane is the active one, now: for the keys an
 * editor listens to on `window` (Ctrl+Z, Delete, Escape…), which only the
 * active pane's editor acts on. A stable function, safe in any effect.
 */
export function useIsActivePane(): () => boolean {
  const active = useContext(PaneActiveContext);
  const ref = useRef(active);
  ref.current = active;
  return useCallback(() => ref.current, []);
}
