// The detail pane: a header that says what this is and what you can do,
// a strip for sub-threads, and bb's own live chat underneath.
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  experimental_ThreadActionsMenu as ThreadActionsMenu,
  experimental_ThreadStatusGlyph as ThreadStatusGlyph,
  ThreadChat,
  ThreadTitle,
  useBbNavigate,
  useSdk,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { isBusy, type Group, type InboxItem } from "@/lib/inbox";
import { actionTarget, describeReason } from "./inbox";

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

function SubThreads({
  item,
  activeId,
  onOpen,
}: {
  item: InboxItem;
  activeId: string;
  onOpen: (threadId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const all = item.descendants;
  if (all.length === 0) return null;
  const running = all.filter(isBusy).length;
  const blocked = all.filter((t) => t.hasPendingInteraction).length;
  const summary = [
    `${all.length} sub-thread${all.length === 1 ? "" : "s"}`,
    running ? `${running} running` : null,
    blocked ? `${blocked} waiting on the root thread` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const rows: Array<{ thread: PluginSidebarThread; depth: number }> = [{ thread: item.thread, depth: 0 }];
  const byParent = new Map<string, PluginSidebarThread[]>();
  for (const t of all) byParent.set(t.parentThreadId!, [...(byParent.get(t.parentThreadId!) ?? []), t]);
  const walk = (id: string, depth: number) => {
    for (const child of byParent.get(id) ?? []) {
      rows.push({ thread: child, depth });
      walk(child.id, depth + 1);
    }
  };
  walk(item.thread.id, 1);

  return (
    <div className="border-b border-[var(--border-seam)] px-6 py-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex cursor-pointer items-center gap-1.5 rounded-sm py-0.5 text-xs text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <Icon name={open ? "ChevronDown" : "ChevronRight"} className="size-3.5" />
        {summary}
        {activeId !== item.thread.id ? <span className="text-foreground">· viewing a sub-thread</span> : null}
      </button>
      {open ? (
        <ul className="mt-1.5 flex max-w-xl flex-col gap-0.5 pb-1">
          {rows.map(({ thread, depth }) => (
            <li key={thread.id}>
              <button
                type="button"
                onClick={() => onOpen(thread.id)}
                aria-current={thread.id === activeId ? "true" : undefined}
                style={{ paddingLeft: `${0.5 + depth}rem` }}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2 rounded-md py-1.5 pr-2 text-left text-[13px] transition-colors duration-150 hover:bg-state-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                  thread.id === activeId && "bg-state-active hover:bg-state-active",
                )}
              >
                <ThreadStatusGlyph indicator={thread.indicator} size="compact" />
                <span className="min-w-0 flex-1 truncate">
                  <ThreadTitle threadId={thread.id} />
                </span>
                {depth === 0 ? <span className="text-xs text-muted-foreground">root</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function Detail({
  item,
  project,
  inboxHidden,
  onShowInbox,
  onSetDone,
  onClose,
  dispatcherLabel,
}: {
  dispatcherLabel: string | null;
  /** Close the thread and go back to the compose view. */
  onClose: () => void;
  item: InboxItem;
  project: string | undefined;
  inboxHidden: boolean;
  onShowInbox: () => void;
  onSetDone: (done: boolean) => void;
}) {
  const navigate = useBbNavigate();
  const sdk = useSdk();
  // Which thread of the tree the chat shows: the root unless you open a sub-thread.
  const [activeId, setActiveId] = useState(item.thread.id);
  useEffect(() => setActiveId(item.thread.id), [item.thread.id]);
  const active = [item.thread, ...item.descendants].find((t) => t.id === activeId) ?? item.thread;
  // The dispatcher that started this work, shown in place of the chat on request.
  const [showDispatcher, setShowDispatcher] = useState(false);
  useEffect(() => setShowDispatcher(false), [item.thread.id]);
  const chatId = showDispatcher && item.dispatchedBy ? item.dispatchedBy : active.id;

  // Reading a reply here counts as reading it in bb (the sidebar's unread dot
  // clears). It doesn't close the item: only "Mark done" or a reply does.
  const shouldMarkRead = active.isUnread && !isBusy(active);
  useEffect(() => {
    if (!shouldMarkRead) return;
    const id = window.setTimeout(() => void sdk.threads.markRead({ threadId: active.id }).catch(() => {}), 1500);
    return () => window.clearTimeout(id);
  }, [sdk, active.id, shouldMarkRead]);

  const status = STATUS[item.group];
  const reason = describeReason(item.reason);
  const pr = item.pr;
  const branch = item.thread.environment?.branchName;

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
            <ThreadTitle threadId={item.thread.id} />
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex h-6 items-center gap-1.5 rounded-md bg-[var(--surface-recessed)] px-2 text-xs font-medium text-foreground">
              <span className={cn("size-1.5 rounded-full", status.dot)} />
              {status.label}
            </span>
            {reason && item.group !== "done" ? <Chip icon={reason.icon}>{reason.text}</Chip> : null}
            {item.isDispatcher ? <Chip icon="workflow/send">{dispatcherLabel ? `Dispatcher · ${dispatcherLabel}` : "Dispatcher"}</Chip> : null}
            {item.dispatchedBy ? (
              <button
                type="button"
                aria-pressed={showDispatcher}
                onClick={() => setShowDispatcher((v) => !v)}
                title="See how the dispatcher routed this"
                className={cn(
                  "inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                  showDispatcher
                    ? "bg-state-active text-foreground"
                    : "bg-[var(--surface-recessed)] text-muted-foreground hover:bg-state-hover hover:text-foreground",
                )}
              >
                <Icon name="workflow/send" className="size-3.5" />
                Dispatched
                <span className="underline decoration-dotted underline-offset-2">view dispatcher</span>
              </button>
            ) : null}
            {!item.isDispatcher && project ? <Chip icon="Folder">{project}</Chip> : null}
            {branch ? (
              <Chip icon="GitBranch" title={branch}>
                {branch}
              </Chip>
            ) : null}
            {pr ? (
              <a
                href={pr.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-6 items-center gap-1.5 rounded-md bg-[var(--surface-recessed)] px-2 text-xs text-muted-foreground transition-colors duration-150 hover:bg-state-hover hover:text-foreground"
              >
                <Icon name="GitPullRequest" className="size-3.5" />
                PR #{pr.number}
                {pr.state !== "open" ? <span className="capitalize">· {pr.state}</span> : null}
              </a>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
          {item.group === "needs-you" ? (
            <Button size="sm" onClick={() => onSetDone(true)} aria-keyshortcuts="Meta+Alt+E" className="gap-1.5">
              <Icon name="Check" />
              Mark done
            </Button>
          ) : item.group === "done" ? (
            <Button variant="outline" size="sm" onClick={() => onSetDone(false)}>
              Reopen
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" onClick={() => navigate.toThread(active.id)}>
            Open thread
          </Button>
          <ThreadActionsMenu
            thread={actionTarget(item.thread)}
            align="end"
            trigger={(props) => (
              <Button {...props} variant="ghost" size="sm" aria-label="Thread actions" className="w-8 px-0">
                <Icon name="MoreHorizontal" />
              </Button>
            )}
          />
          <span aria-hidden className="mx-0.5 h-5 w-px bg-[var(--border-seam)]" />
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close and go to New task" aria-keyshortcuts="Escape" className="w-8 px-0">
            <Icon name="X" />
          </Button>
        </div>
      </header>
      {showDispatcher ? (
        <div className="flex items-center gap-2 border-b border-[var(--border-seam)] bg-[var(--surface-recessed)] px-6 py-2 text-xs text-muted-foreground">
          <Icon name="workflow/send" className="size-3.5" />
          <span className="flex-1">Viewing the dispatcher that routed this request.</span>
          <button
            type="button"
            onClick={() => setShowDispatcher(false)}
            className="cursor-pointer rounded-sm font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Back to the thread
          </button>
        </div>
      ) : (
        <SubThreads item={item} activeId={active.id} onOpen={setActiveId} />
      )}
      <div className="min-h-0 flex-1">
        {/* bb's thread page centers its composer at reading width; an embedded
            chat doesn't, so match it here. */}
        <ThreadChat
          key={chatId}
          threadId={chatId}
          variant="full"
          className="[&_[data-app-composer]]:mx-auto [&_[data-app-composer]]:max-w-[728px]"
        />
      </div>
    </div>
  );
}
