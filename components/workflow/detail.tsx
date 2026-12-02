// The thread view: a header that says what this is and what you can do, and
// bb's own live chat. The thread's family (dispatcher, parents, sub-threads)
// is in the Threads tab of bb's side panel; the header button shows or hides it.
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  experimental_ProviderIcon as ProviderIcon,
  experimental_ThreadActionsMenu as ThreadActionsMenu,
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
import { useThreadsTab } from "@/lib/panel";
import type { Route } from "@/lib/contract";
import type { PullRequest } from "@/lib/pull-requests";
import { relativeTime, useNow } from "@/lib/use-workflow";
import { actionTarget, describeReason, prState, PrStateIcon } from "./inbox";

const STATUS: Record<Group, { label: string; dot: string }> = {
  dispatching: {
    label: "Dispatching",
    dot: "bg-[var(--timeline-accent)] animate-pulse",
  },
  "needs-you": { label: "Needs you", dot: "bg-[var(--attention)]" },
  "in-progress": {
    label: "In progress",
    dot: "bg-[var(--timeline-accent)] animate-pulse",
  },
  done: { label: "Done", dot: "bg-[var(--success)]" },
  archived: { label: "Archived", dot: "bg-muted-foreground" },
};

/** One labeled fact in the details grid. */
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <dt className="w-16 shrink-0 text-xs text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1.5 text-[13px] text-foreground">{children}</dd>
    </div>
  );
}

function FieldLink({ children, onClick, title }: { children: ReactNode; onClick: () => void; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="group inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded text-left transition-colors duration-150 hover:text-[var(--timeline-accent)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
    >
      {children}
      <Icon name="workflow/arrow-right" className="size-3 shrink-0 opacity-50 group-hover:opacity-100" />
    </button>
  );
}

/** How many PRs show before "Show all". */
const PR_PREVIEW = 3;

/** The thread's PRs, one per line: state, number, title, and a link out. */
function PullRequestList({ prs }: { prs: readonly PullRequest[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? prs : prs.slice(0, PR_PREVIEW);
  return (
    <section aria-label="Pull requests" className="mt-3">
      <h3 className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
        Pull requests
        <span className="tabular-nums">{prs.length}</span>
      </h3>
      <ul className="-mx-2 flex flex-col">
        {shown.map((pr) => {
          const state = prState(pr);
          return (
            <li key={pr.url}>
              <a
                href={pr.url}
                target="_blank"
                rel="noreferrer"
                title={`Open #${pr.number} on GitHub`}
                className="group grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-2 rounded-md px-2 py-1 text-[13px] transition-colors duration-150 hover:bg-state-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <span
                  className="inline-flex h-5 w-[4.75rem] items-center gap-1 rounded px-1.5 text-[11px] font-medium"
                  style={{
                    background: `color-mix(in oklab, var(${state.color}) 16%, transparent)`,
                    color: `var(${state.color})`,
                  }}
                >
                  <PrStateIcon pr={pr} />
                  {state.label}
                </span>
                <span className="tabular-nums text-muted-foreground">#{pr.number}</span>
                <span className="truncate">{pr.title}</span>
                <Icon
                  name="ExternalLink"
                  fallback="workflow/arrow-right"
                  className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
                />
              </a>
            </li>
          );
        })}
      </ul>
      {prs.length > PR_PREVIEW ? (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className="mt-0.5 cursor-pointer rounded text-xs text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          {all ? "Show fewer" : `Show all ${prs.length}`}
        </button>
      ) : null}
    </section>
  );
}

export function Detail({
  threadId,
  item,
  threadById,
  lineage,
  routes,
  projectName,
  pullRequestsOf,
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
  /** The PRs one thread opened (not its sub-threads'). */
  pullRequestsOf: (threadId: string) => readonly PullRequest[];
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
  const { providers } = useProviders();
  const now = useNow();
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
  // The root speaks for its whole tree; a sub-thread for itself.
  const prs = isRoot && item ? item.prs : pullRequestsOf(threadId);
  const provider = thread ? providers.find((p) => p.id === thread.providerId) : undefined;
  const branch = thread?.environment?.branchName;
  const project = thread ? projectName.get(thread.projectId) : undefined;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="border-b border-[var(--border-seam)] px-6 pb-3.5 pt-4">
        {/* Title and actions share a row while there's room; the actions wrap below a narrow title. */}
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
          {inboxHidden ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={onShowInbox}
              aria-label="Show inbox"
              className="-ml-2 mt-0.5 w-8 px-0"
            >
              <Icon name="PanelLeft" />
            </Button>
          ) : null}
          <div className="min-w-[14rem] flex-1">
            <h2 className="line-clamp-2 text-lg font-semibold leading-7 tracking-tight">
              <ThreadTitle threadId={threadId} />
            </h2>
            {status || reason ? (
              <p className="mt-1 flex min-w-0 items-center gap-2 text-[13px]">
                {status ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 font-medium text-foreground">
                    <span className={cn("size-1.5 rounded-full", status.dot)} />
                    {status.label}
                  </span>
                ) : null}
                {reason ? (
                  <span className="inline-flex min-w-0 items-center gap-1.5 text-muted-foreground">
                    {status ? <span aria-hidden>·</span> : null}
                    <Icon
                      name={reason.icon}
                      fallback="Circle"
                      className="size-3.5 shrink-0"
                      style={{ color: `var(${reason.color})` }}
                    />
                    <span className="truncate">{reason.text}</span>
                  </span>
                ) : null}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
            {isRoot && item?.group === "needs-you" ? (
              <Button
                size="sm"
                onClick={() => onSetDone(item, true)}
                aria-keyshortcuts="Meta+Alt+E"
                className="gap-1.5"
              >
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
            <Button
              variant="ghost"
              size="sm"
              onClick={onClose}
              aria-label="Close and go to New task"
              aria-keyshortcuts="Escape"
              className="w-8 px-0"
            >
              <Icon name="X" />
            </Button>
          </div>
        </div>

        <dl className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-x-6 gap-y-1.5">
          {isDispatcher ? (
            <Field label="Role">
              <Icon name="workflow/send" className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">{dispatcherLabel ? `Dispatcher · ${dispatcherLabel}` : "Dispatcher"}</span>
            </Field>
          ) : null}
          {!isDispatcher && project ? (
            <Field label="Project">
              <Icon name="Folder" className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">{project}</span>
            </Field>
          ) : null}
          {!isDispatcher && branch ? (
            <Field label="Branch">
              <Icon name="GitBranch" className="size-3.5 shrink-0 text-muted-foreground" />
              <span title={branch} className="truncate font-mono text-[12px]">
                {branch}
              </span>
            </Field>
          ) : null}
          {thread ? (
            <Field label="Agent">
              <ProviderIcon
                providerKind="agent"
                provider={provider ?? { id: thread.providerId }}
                aria-hidden
                className="size-3.5 shrink-0"
              />
              <span className="truncate">{provider?.displayName ?? thread.providerId}</span>
            </Field>
          ) : null}
          {thread ? (
            <Field label="Started">
              <span title={new Date(thread.createdAt).toLocaleString()} className="tabular-nums">
                {relativeTime(thread.createdAt, now) === "now"
                  ? "just now"
                  : `${relativeTime(thread.createdAt, now)} ago`}
              </span>
            </Field>
          ) : null}
          {thread?.parentThreadId ? (
            <Field label="Parent">
              <FieldLink onClick={() => onOpen(thread.parentThreadId!)} title="Open the parent thread">
                <span className="truncate">
                  <ThreadTitle threadId={thread.parentThreadId} />
                </span>
              </FieldLink>
            </Field>
          ) : null}
          {dispatchedBy ? (
            <Field label="Routed by">
              <FieldLink onClick={() => onOpen(dispatchedBy)} title="Open the dispatcher that routed this">
                <Icon name="workflow/send" className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">Dispatcher</span>
              </FieldLink>
            </Field>
          ) : null}
        </dl>

        {prs.length > 0 ? <PullRequestList prs={prs} /> : null}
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
