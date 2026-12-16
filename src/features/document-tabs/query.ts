import { commands } from "@/lib/bindings";
import { unwrap } from "@/lib/ipc";

/**
 * Query key of the open world's saved tabs (ADR 0021). Read once when the
 * world opens; the store holds them after that, and saves them.
 */
export const documentTabsKey = () => ["documentTabs"] as const;

/** The saved tabs, loaded before the world's layout shows (its route's loader). */
export const documentTabsQuery = {
  queryKey: documentTabsKey(),
  queryFn: () => unwrap(commands.documentTabs()),
};
