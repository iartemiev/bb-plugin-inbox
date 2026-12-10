// Experiment: the Workflow inbox as bb's sidebar thread list, so it stays
// beside whatever you're looking at. bb shows it in place of its own list
// while this plugin is enabled; Settings → Appearance → Sidebar switches back.
//
// Rows open in the Workflow page by default, or in bb's own thread view
// (Settings → Workflow → Sidebar inbox). The page drops its own inbox column while this is on screen.
import { useEffect, useRef } from "react";
import { useBbNavigate, type PluginThreadListProps } from "@get-bb/plugin-sdk/app";
import { sidebarInbox, useSidebarInbox } from "@/lib/sidebar-inbox";
import { useInbox, useInboxList, useNow, workstreamPaneProps } from "@/lib/use-workflow";
import type { InboxItem } from "@/lib/inbox";
import { parseView, workstreamKey } from "@/lib/view";
import { InboxPane } from "./inbox";

const PANEL_PATH = "workflow";

export function SidebarInbox({ activeThreadId, onNavigate }: PluginThreadListProps) {
  const navigate = useBbNavigate();
  const now = useNow();
  const inbox = useInbox();
  const { items, archivedMore, setDone, projectName, loading } = inbox;
  const list = useInboxList(items, projectName, inbox.workstreams);
  const { view, openIn } = useSidebarInbox();
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => sidebarInbox.mount(), []);

  // Highlight what's open: the Workflow page's workstream or thread, else bb's own thread route.
  const openWorkstream = parseView(view).kind === "workstream" ? view : null;
  const openId = view || activeThreadId;
  const selected =
    openId && !openWorkstream
      ? (items.find((i) => i.thread.id === openId) ?? items.find((i) => i.descendants.some((d) => d.id === openId)))
      : undefined;

  const open = (threadId: string) => {
    if (openIn === "native") navigate.toThread(threadId);
    else navigate.toPluginPanel(PANEL_PATH, { subPath: threadId });
    onNavigate();
  };
  // bb's own thread view can't show a workstream, so these always open our page.
  const openWorkstreamView = (sectionId: string) => {
    navigate.toPluginPanel(PANEL_PATH, { subPath: workstreamKey(sectionId) });
    onNavigate();
  };
  const compose = () => {
    navigate.toPluginPanel(PANEL_PATH, { subPath: "new" });
    onNavigate();
  };
  const markDone = (item: InboxItem, done: boolean) => void setDone(item.thread.id, done);

  return (
    <InboxPane
      items={list.visible}
      allItems={items}
      projectFilter={list.activeProject}
      onProjectFilterChange={list.setProjectFilter}
      query={list.query}
      onQueryChange={list.setQuery}
      searchRef={searchRef}
      selectedId={openWorkstream ?? selected?.thread.id ?? null}
      projectName={projectName}
      now={now}
      collapsedGroups={list.collapsedGroups}
      onToggleGroup={list.toggleGroup}
      onSelect={open}
      onOpenWorkstream={openWorkstreamView}
      onSetDone={markDone}
      onCompose={compose}
      composing={false}
      loading={loading}
      archivedMore={archivedMore}
      {...workstreamPaneProps(inbox, list)}
      narrow
    />
  );
}
