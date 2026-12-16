export {
  activate,
  activeTab,
  addEmptyTab,
  closeTab,
  type DocumentTab,
  MAX_TABS,
  NO_TABS,
  openDocument,
  readTabs,
  showHome,
  type TabsState,
  tabOf,
} from "./model";
export { documentTabsKey, documentTabsQuery } from "./query";
export { tabsState, useDocumentTabs } from "./store";
