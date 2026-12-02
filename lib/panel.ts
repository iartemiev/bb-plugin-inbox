// The Threads tab in bb's side panel on the Workflow page, and a hook to
// show or hide it from the page.
import { experimental_useAppPanel as useAppPanel, experimental_usePanelTabs as usePanelTabs } from "@get-bb/plugin-sdk/app";

export const THREADS_TAB = {
  id: "threads",
  context: { kind: "nav-panel", panelId: "workflow" },
  availability: "fixed",
} as const;

/** Whether the Threads tab is showing, and a toggle for it. */
export function useThreadsTab() {
  const panel = useAppPanel();
  const { open, selectedKey, tabs } = usePanelTabs();
  const selected = tabs.find((t) => t.key === selectedKey);
  const showing =
    open && selected?.detail.kind === "plugin" && selected.detail.tab.id === THREADS_TAB.id;
  return { showing, toggle: () => panel.toggleTab({ tab: THREADS_TAB }) };
}
