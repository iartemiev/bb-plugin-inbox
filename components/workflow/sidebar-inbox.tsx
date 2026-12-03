// Experiment: the Workflow inbox as bb's sidebar thread list, so it stays
// beside whatever you're looking at. bb shows it in place of its own list
// while this plugin is enabled; Settings → Appearance → Sidebar switches back.
//
// Rows open in the Workflow page by default, or in bb's own thread view (the
// header toggle). The page drops its own inbox column while this is on screen.
import { useEffect, useRef } from "react";
import { useBbNavigate, type PluginThreadListProps } from "@get-bb/plugin-sdk/app";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { sidebarInbox, useSidebarInbox } from "@/lib/sidebar-inbox";
import { useInbox, useInboxList, useNow } from "@/lib/use-workflow";
import type { InboxItem } from "@/lib/inbox";
import { InboxPane } from "./inbox";

const PANEL_PATH = "workflow";

export function SidebarInbox({ activeThreadId, onNavigate }: PluginThreadListProps) {
  const navigate = useBbNavigate();
  const now = useNow();
  const { items, archivedMore, setDone, projectName, loading } = useInbox();
  const list = useInboxList(items, projectName);
  const { view, openIn } = useSidebarInbox();
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => sidebarInbox.mount(), []);

  // Highlight what's open: the Workflow page's thread, else bb's own thread route.
  const openId = view || activeThreadId;
  const selected = openId
    ? (items.find((i) => i.thread.id === openId) ?? items.find((i) => i.descendants.some((d) => d.id === openId)))
    : undefined;

  const open = (threadId: string) => {
    if (openIn === "native") navigate.toThread(threadId);
    else navigate.toPluginPanel(PANEL_PATH, { subPath: threadId });
    onNavigate();
  };
  const compose = () => {
    navigate.toPluginPanel(PANEL_PATH, { subPath: "new" });
    onNavigate();
  };
  const markDone = (item: InboxItem, done: boolean) => void setDone(item.thread.id, done);

  const native = openIn === "native";
  return (
    <InboxPane
      items={list.visible}
      allItems={items}
      projectFilter={list.activeProject}
      onProjectFilterChange={list.setProjectFilter}
      query={list.query}
      onQueryChange={list.setQuery}
      searchRef={searchRef}
      selectedId={selected?.thread.id ?? null}
      projectName={projectName}
      now={now}
      collapsedGroups={list.collapsedGroups}
      onToggleGroup={list.toggleGroup}
      onSelect={open}
      onSetDone={markDone}
      onCompose={compose}
      composing={false}
      loading={loading}
      archivedMore={archivedMore}
      narrow
      headerActions={
        <span
          title={
            native
              ? "Threads open in bb's thread view. Click to open them in Workflow."
              : "Threads open in Workflow. Click to open them in bb's thread view."
          }
        >
          <Button
            variant="ghost"
            size="sm"
            onClick={() => sidebarInbox.setOpenIn(native ? "workflow" : "native")}
            aria-label={native ? "Threads open in bb's thread view" : "Threads open in Workflow"}
            className="w-8 px-0"
          >
            <Icon name={native ? "MessageSquare" : "ListTodo"} />
          </Button>
        </span>
      }
    />
  );
}
