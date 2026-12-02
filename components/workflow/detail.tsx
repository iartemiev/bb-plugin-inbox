// The thread view: a header that says what this is and what you can do, bb's
// own live chat, and, on the right, a panel you can show or hide with the
// thread's family: the dispatcher that started it, its parents, and every
// sub-thread. Any thread in that panel opens right here.
import { useEffect, useMemo } from "react";
import type { ReactNode } from "react";
import {
  experimental_ProviderIcon as ProviderIcon,
  experimental_ThreadActionsMenu as ThreadActionsMenu,
  experimental_ThreadStatusGlyph as ThreadStatusGlyph,
  experimental_useProviders as useProviders,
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
import { usePersistentState } from "@/lib/use-workflow";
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

/**
 * The thread's family as a tree, from the top (usually the dispatcher) down
 * through every sub-thread. The open thread is highlighted and the path to it
 * is marked; anything here opens in place.
 */
function ThreadPanel({
  threadId,
  threadById,
  lineage,
  dispatcherIds,
  onOpen,
  onHide,
}: {
  threadId: string;
  threadById: ReadonlyMap<string, PluginSidebarThread>;
  lineage: Lineage;
  dispatcherIds: ReadonlySet<string>;
  onOpen: (threadId: string) => void;
  onHide: () => void;
}) {
  const { providers } = useProviders();
  const { top, path } = useMemo(() => {
    const chain = [threadId];
    for (let up = lineage.parentOf(threadId); up && !chain.includes(up); up = lineage.parentOf(up)) chain.unshift(up);
    return { top: chain[0]!, path: new Set(chain) };
  }, [threadId, lineage]);

  const rows: Array<{ id: string; depth: number }> = [];
  const walk = (id: string, depth: number) => {
    rows.push({ id, depth });
    for (const child of lineage.childrenOf(id)) walk(child, depth + 1);
  };
  walk(top, 0);
  const running = rows.filter((r) => {
    const t = threadById.get(r.id);
    return t && isBusy(t);
  }).length;

  return (
    <aside aria-label="Threads" className="flex w-72 shrink-0 flex-col border-l border-[var(--border-seam)] bg-[var(--surface-recessed-soft-solid)]">
      <header className="flex items-center gap-2 px-4 pb-2 pt-3.5">
        <h3 className="text-[13px] font-semibold">Threads</h3>
        <span className="text-xs tabular-nums text-muted-foreground">
          {rows.length}
          {running ? ` · ${running} running` : ""}
        </span>
        <Button variant="ghost" size="sm" onClick={onHide} aria-label="Hide threads panel" className="ml-auto w-7 px-0">
          <Icon name="X" />
        </Button>
      </header>
      <ul role="tree" aria-label="Thread family" className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {rows.map(({ id, depth }) => {
          const thread = threadById.get(id);
          const current = id === threadId;
          const onPath = path.has(id) && !current;
          const dispatcher = dispatcherIds.has(id);
          const provider = thread ? providers.find((p) => p.id === thread.providerId) : undefined;
          return (
            <li key={id} role="treeitem" aria-current={current ? "page" : undefined} aria-level={depth + 1}>
              <button
                type="button"
                onClick={() => onOpen(id)}
                className={cn(
                  "relative flex w-full cursor-pointer items-start gap-2 rounded-lg py-1.5 pr-2 text-left transition-colors duration-150 hover:bg-state-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                  current && "bg-state-active hover:bg-state-active",
                )}
                style={{ paddingLeft: `${0.5 + depth * 0.875}rem` }}
              >
                {/* Guides: a line for each level above this one. */}
                {Array.from({ length: depth }, (_, level) => (
                  <span
                    key={level}
                    aria-hidden
                    className="absolute inset-y-0 w-px bg-[var(--border-seam)]"
                    style={{ left: `${0.5 + level * 0.875 + 0.4375}rem` }}
                  />
                ))}
                <span className="relative z-10 mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-[var(--surface-recessed-soft-solid)]">
                  {thread ? (
                    <ThreadStatusGlyph indicator={thread.indicator} size="compact" />
                  ) : (
                    <span className="size-1.5 rounded-full bg-muted-foreground/50" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "line-clamp-2 text-[13px] leading-5",
                      current ? "font-medium text-foreground" : onPath ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {thread || dispatcher ? <ThreadTitle threadId={id} /> : <span className="italic">Deleted thread</span>}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                    {dispatcher ? (
                      <>
                        <Icon name="workflow/send" className="size-3" />
                        Dispatcher
                      </>
                    ) : thread ? (
                      <>
                        <ProviderIcon providerKind="agent" provider={provider ?? { id: thread.providerId }} aria-hidden className="size-3" />
                        {provider?.displayName ?? thread.providerId}
                      </>
                    ) : null}
                    {thread?.isArchived ? <span>· archived</span> : null}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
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
  const [panelOpen, setPanelOpen] = usePersistentState("thread-panel", true);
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
            variant={panelOpen ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setPanelOpen((open) => !open)}
            aria-label={panelOpen ? "Hide threads panel" : "Show threads panel"}
            aria-pressed={panelOpen}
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
        {panelOpen ? (
          <ThreadPanel
            threadId={threadId}
            threadById={threadById}
            lineage={lineage}
            dispatcherIds={dispatcherIds}
            onOpen={onOpen}
            onHide={() => setPanelOpen(false)}
          />
        ) : null}
      </div>
    </div>
  );
}
