// The thread view: a header that says what this is and what you can do, and
// bb's own live chat. The thread's family (dispatcher, parents, sub-threads)
// is in the Threads tab of bb's side panel; the header button shows or hides it.
import { useEffect, useMemo } from "react";
import type { ReactNode } from "react";
import {
  experimental_ThreadActionsMenu as ThreadActionsMenu,
  ThreadChat,
  ThreadTitle,
  useBbNavigate,
  useSdk,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { isBusy, type Group, type InboxItem, type Lineage } from "@/lib/inbox";
import { useThreadsTab } from "@/lib/panel";
import type { Route } from "../../server";
import { actionTarget, describeReason, PrBadge } from "./inbox";

const STATUS: Record<Group, { label: string; dot: string }> = {
  dispatching: { label: "Dispatching", dot: "bg-[var(--timeline-accent)] animate-pulse" },
  "needs-you": { label: "Needs you", dot: "bg-[var(--attention)]" },
  "in-progress": { label: "In progress", dot: "bg-[var(--timeline-accent)] animate-pulse" },
  done: { label: "Done", dot: "bg-[var(--success)]" },
  archived: { label: "Archived", dot: "bg-muted-foreground" },
};

function Chip({ icon, children, title }: { icon?: string; children: ReactNode; title?: string }) {
  return (
    <span
      title={title}
      className="inline-flex h-6 min-w-0 max-w-[18rem] items-center gap-1.5 rounded-md bg-[var(--surface-recessed)] px-2 text-xs text-muted-foreground"
    >
      {icon ? <Icon name={icon} fallback="Circle" className="size-3.5 shrink-0" /> : null}
      <span className="truncate">{children}</span>
    </span>
  );
}

function LinkChip({ icon, children, onClick, title }: { icon: string; children: ReactNode; onClick: () => void; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="inline-flex h-6 min-w-0 max-w-[18rem] cursor-pointer items-center gap-1.5 rounded-md bg-[var(--surface-recessed)] px-2 text-xs text-muted-foreground transition-colors duration-150 hover:bg-state-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
    >
      <Icon name={icon} fallback="Circle" className="size-3.5 shrink-0" />
      <span className="truncate">{children}</span>
      <Icon name="workflow/arrow-right" className="size-3 shrink-0 opacity-60" />
    </button>
  );
}

export function Detail({
  threadId,
  item,
  threadById,
  lineage,
  routes,
  projectName,
  inboxHidden,
  onShowInbox,
  onSetDone,
  onOpen,
  onClose,
  dispatcherLabel,
}: {
  /** The thread on screen: an inbox item, one of its sub-threads, or a dispatcher. */
  threadId: string;
  /** The inbox item it belongs to, if any. */
  item: InboxItem | null;
  threadById: ReadonlyMap<string, PluginSidebarThread>;
  lineage: Lineage;
  routes: readonly Route[];
  projectName: ReadonlyMap<string, string>;
  dispatcherLabel: string | null;
  inboxHidden: boolean;
  onShowInbox: () => void;
  onSetDone: (item: InboxItem, done: boolean) => void;
  /** Open another thread in this view. */
  onOpen: (threadId: string) => void;
  /** Close the thread and go back to the compose view. */
  onClose: () => void;
}) {
  const navigate = useBbNavigate();
  const sdk = useSdk();
  const threadsTab = useThreadsTab();
  const thread = threadById.get(threadId);
  const dispatcherIds = useMemo(() => new Set(routes.map((r) => r.dispatcherThreadId)), [routes]);
  const isRoot = item?.thread.id === threadId;
  const isDispatcher = dispatcherIds.has(threadId);
  const parentId = lineage.parentOf(threadId);
  // Reached from a dispatcher rather than a bb parent thread.
  const dispatchedBy = parentId && dispatcherIds.has(parentId) && !thread?.parentThreadId ? parentId : null;

  // Reading a reply here counts as reading it in bb. It doesn't close the item:
  // only "Mark done" or a reply does.
  const shouldMarkRead = !!thread && thread.isUnread && !isBusy(thread);
  useEffect(() => {
    if (!shouldMarkRead) return;
    const id = window.setTimeout(() => void sdk.threads.markRead({ threadId }).catch(() => {}), 1500);
    return () => window.clearTimeout(id);
  }, [sdk, threadId, shouldMarkRead]);

  const status = isRoot && item ? STATUS[item.group] : null;
  const reason = isRoot && item && item.group !== "done" ? describeReason(item.reason) : null;
  const pr = isRoot ? item?.pr : null;
  const branch = thread?.environment?.branchName;
  const project = thread ? projectName.get(thread.projectId) : undefined;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-start gap-3 border-b border-[var(--border-seam)] px-6 pb-3.5 pt-4">
        {inboxHidden ? (
          <Button variant="ghost" size="sm" onClick={onShowInbox} aria-label="Show inbox" className="-ml-2 mt-0.5 w-8 px-0">
            <Icon name="PanelLeft" />
          </Button>
        ) : null}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold leading-7 tracking-tight">
            <ThreadTitle threadId={threadId} />
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {status ? (
              <span className="inline-flex h-6 items-center gap-1.5 rounded-md bg-[var(--surface-recessed)] px-2 text-xs font-medium text-foreground">
                <span className={cn("size-1.5 rounded-full", status.dot)} />
                {status.label}
              </span>
            ) : null}
            {reason ? <Chip icon={reason.icon}>{reason.text}</Chip> : null}
            {thread?.parentThreadId ? (
              <LinkChip icon="GitBranch" onClick={() => onOpen(thread.parentThreadId!)} title="Open the parent thread">
                Sub-thread of <ThreadTitle threadId={thread.parentThreadId} />
              </LinkChip>
            ) : null}
            {isDispatcher ? <Chip icon="workflow/send">{dispatcherLabel ? `Dispatcher · ${dispatcherLabel}` : "Dispatcher"}</Chip> : null}
            {dispatchedBy ? (
              <LinkChip icon="workflow/send" onClick={() => onOpen(dispatchedBy)} title="Open the dispatcher that routed this">
                Dispatched · view dispatcher
              </LinkChip>
            ) : null}
            {!isDispatcher && project ? <Chip icon="Folder">{project}</Chip> : null}
            {branch && !isDispatcher ? (
              <Chip icon="GitBranch" title={branch}>
                {branch}
              </Chip>
            ) : null}
            {pr ? (
              <a href={pr.url} target="_blank" rel="noreferrer" className="rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                <PrBadge pr={pr} className="h-6 rounded-md px-2 text-xs" />
              </a>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
          {isRoot && item?.group === "needs-you" ? (
            <Button size="sm" onClick={() => onSetDone(item, true)} aria-keyshortcuts="Meta+Alt+E" className="gap-1.5">
              <Icon name="Check" />
              Mark done
            </Button>
          ) : isRoot && item?.group === "done" ? (
            <Button variant="outline" size="sm" onClick={() => onSetDone(item, false)}>
              Reopen
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" onClick={() => navigate.toThread(threadId)}>
            Open thread
          </Button>
          {thread ? (
            <ThreadActionsMenu
              thread={actionTarget(thread)}
              align="end"
              trigger={(props) => (
                <Button {...props} variant="ghost" size="sm" aria-label="Thread actions" className="w-8 px-0">
                  <Icon name="MoreHorizontal" />
                </Button>
              )}
            />
          ) : null}
          <Button
            variant={threadsTab.showing ? "secondary" : "ghost"}
            size="sm"
            onClick={threadsTab.toggle}
            aria-label={threadsTab.showing ? "Hide threads panel" : "Show threads panel"}
            aria-pressed={threadsTab.showing}
            className="w-8 px-0"
          >
            <Icon name="workflow/panel-right" />
          </Button>
          <span aria-hidden className="mx-0.5 h-5 w-px bg-[var(--border-seam)]" />
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close and go to New task" aria-keyshortcuts="Escape" className="w-8 px-0">
            <Icon name="X" />
          </Button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1">
          {/* bb's thread page centers its composer at reading width; an embedded
              chat doesn't, so match it here. */}
          <ThreadChat
            key={threadId}
            threadId={threadId}
            variant="full"
            className="[&_[data-app-composer]]:mx-auto [&_[data-app-composer]]:max-w-[728px]"
          />
        </div>
      </div>
    </div>
  );
}
