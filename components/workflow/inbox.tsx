// The inbox column: search, a project filter, three sections and one row per
// root thread. Each row leads with a tile saying what kind of attention it
// wants (a question, a PR, a finished reply), then the title, the agent and
// project, and a PR badge when there is one. Right-clicking a row opens bb's
// own thread menu (pin, rename, archive…) with "Mark done" / "Reopen" added.
import { forwardRef, memo, useMemo } from "react";
import type { ReactNode } from "react";
import {
  experimental_ProviderIcon as ProviderIcon,
  experimental_ThreadActionsContextMenu as ThreadActionsContextMenu,
  experimental_ThreadStatusGlyph as ThreadStatusGlyph,
  experimental_useProviders as useProviders,
  experimental_useThreadActions as useThreadActions,
  ThreadTitle,
  type PluginSidebarThread,
  type PluginThreadActionTarget,
} from "@get-bb/plugin-sdk/app";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { Group, InboxItem, Reason } from "@/lib/inbox";
import type { PullRequest } from "@/lib/pull-requests";
import { relativeTime } from "@/lib/use-workflow";
import { PrHoverCard } from "./pr-hover";

export const GROUPS: ReadonlyArray<{ id: Group; title: string; empty: string }> = [
  { id: "needs-you", title: "Needs you", empty: "You're all caught up." },
  { id: "in-progress", title: "In progress", empty: "Nothing running." },
  { id: "done", title: "Done", empty: "Nothing closed out yet." },
  { id: "archived", title: "Archived", empty: "Nothing archived." },
];

export function actionTarget(thread: PluginSidebarThread): PluginThreadActionTarget {
  return {
    ...thread,
    environment: thread.environment?.id ? { id: thread.environment.id, path: thread.environment.path } : null,
  };
}

/**
 * bb's own Archive action for a thread (same confirmation and cleanup as its
 * thread menu), or null when the thread can't be archived (already archived).
 */
export function useArchiveAction(thread: PluginSidebarThread | undefined) {
  const actions = useThreadActions(thread ? actionTarget(thread) : PLACEHOLDER);
  if (!thread || thread.isArchived) return null;
  return actions.find((entry) => entry.pluginId === "bb--core" && /\/archive$/.test(entry.key))?.action ?? null;
}
const PLACEHOLDER = { id: "", projectId: "" } as unknown as PluginThreadActionTarget;

/** A tint for tiles and badges, from bb's own palette. */
const tint = (color: string) => `color-mix(in oklab, var(${color}) 16%, transparent)`;

export const PR_STATE: Record<string, { label: string; color: string; icon: string }> = {
  open: { label: "Open", color: "--success", icon: "GitPullRequest" },
  draft: { label: "Draft", color: "--muted-foreground", icon: "GitPullRequestDraft" },
  merged: { label: "Merged", color: "--pr-merged", icon: "GitMerge" },
  closed: { label: "Closed", color: "--destructive-text", icon: "GitPullRequestClosed" },
};
export const prState = (pr: PullRequest) => PR_STATE[pr.state] ?? PR_STATE.open!;

/** Why an item is here, as a tile (icon + color) and one short line. */
export function describeReason(reason: Reason): { icon: string; color: string; text: string } | null {
  switch (reason.kind) {
    case "question":
      return { icon: "MessageSquare", color: "--attention", text: "Waiting for your answer" };
    case "dispatcher-replied":
      return { icon: "MessageSquare", color: "--attention", text: "The dispatcher has a question" };
    case "pr-ready":
      return {
        icon: "GitPullRequest",
        color: "--success",
        text: reason.ready > 1 ? `${reason.ready} PRs ready for review` : "Ready for review",
      };
    case "finished":
      return reason.unread
        ? { icon: "CircleCheck", color: "--timeline-accent", text: "Finished with a new reply" }
        : { icon: "CircleCheck", color: "--muted-foreground", text: "Finished" };
    case "dispatching":
      return { icon: "workflow/send", color: "--muted-foreground", text: "Finding the right project and model" };
    case "working":
      return {
        icon: "Clock",
        color: "--timeline-accent",
        text: reason.subThreads > 0 ? `Working on ${reason.running} of ${reason.subThreads + 1} threads` : "Working",
      };
    case "background":
      return {
        icon: "Clock",
        color: "--timeline-accent",
        text: reason.commands > 1 ? `Running ${reason.commands} background commands` : "Running a background command",
      };
    case "done":
    case "archived":
      return null;
  }
}


/** A PR's state: its icon in the state's color. */
export function PrStateIcon({ pr, className }: { pr: PullRequest; className?: string }) {
  const state = prState(pr);
  return <Icon name={state.icon} fallback="GitPullRequest" className={cn("size-3 shrink-0", className)} style={{ color: `var(${state.color})` }} />;
}

/** "#7543 Draft" in the PR's state color. */
export function PrBadge({ pr, className }: { pr: PullRequest; className?: string }) {
  const state = prState(pr);
  return (
    <span
      className={cn("inline-flex h-5 shrink-0 items-center gap-1 rounded px-1.5 text-[11px] font-medium tabular-nums", className)}
      style={{ background: tint(state.color), color: `var(${state.color})` }}
    >
      <PrStateIcon pr={pr} />#{pr.number}
      <span className="font-normal opacity-90">{state.label}</span>
    </span>
  );
}

/**
 * A row's PRs in one badge. One PR: its number and state. Several: how many,
 * a dot per PR in its state's color, tinted by the most relevant one; the
 * tooltip lists them all.
 */
export function PrSummary({ prs, className }: { prs: readonly PullRequest[]; className?: string }) {
  const first = prs[0];
  if (!first) return null;
  if (prs.length === 1) return <PrBadge pr={first} className={className} />;
  const lead = prState(first);
  const counts = new Map<string, number>();
  for (const pr of prs) counts.set(prState(pr).label, (counts.get(prState(pr).label) ?? 0) + 1);
  const summary = [...counts].map(([label, n]) => `${n} ${label.toLowerCase()}`).join(", ");
  return (
    <span
      className={cn("inline-flex h-5 shrink-0 items-center gap-1.5 rounded px-1.5 text-[11px] font-medium tabular-nums", className)}
      style={{ background: tint(lead.color), color: `var(${lead.color})` }}
      aria-label={`${prs.length} pull requests: ${summary}`}
    >
      <PrStateIcon pr={first} />
      {prs.length} PRs
      <span aria-hidden className="flex items-center gap-[3px]">
        {prs.slice(0, 5).map((pr) => (
          <span key={pr.url} className="size-1.5 rounded-full" style={{ background: `var(${prState(pr).color})` }} />
        ))}
      </span>
    </span>
  );
}

/** The row's leading tile: what kind of attention, at a glance. Running work uses bb's own spinner. */
/** Done and archived items are quiet: grey tiles, muted titles, no reason line. */
const settled = (item: InboxItem) => item.group === "done" || item.group === "archived";

function Tile({ item }: { item: InboxItem }) {
  const reason = describeReason(item.reason);
  if (item.reason.kind === "working" || item.reason.kind === "dispatching" || item.reason.kind === "background") {
    return (
      <span title={reason?.text} className="flex size-8 items-center justify-center rounded-lg bg-[var(--surface-recessed)]">
        <ThreadStatusGlyph indicator={item.reason.kind === "background" ? "background-command" : "runtime"} />
      </span>
    );
  }
  const icon = reason?.icon ?? (item.group === "archived" ? "Archive" : "Check");
  const color = reason?.color ?? "--muted-foreground";
  return (
    <span
      title={reason?.text}
      className="flex size-8 items-center justify-center rounded-lg"
      style={{ background: settled(item) ? "var(--surface-recessed)" : tint(color) }}
    >
      <Icon
        name={icon}
        fallback="Circle"
        className="size-4"
        style={{ color: settled(item) ? "var(--muted-foreground)" : `var(${color})` }}
      />
    </span>
  );
}

const InboxRow = memo(function InboxRow({
  item,
  selected,
  now,
  project,
  provider,
  onSelect,
  onSetDone,
}: {
  item: InboxItem;
  selected: boolean;
  now: number;
  project: string | undefined;
  provider: { id: string; logoUrl?: string | null; displayName?: string } | undefined;
  onSelect: (threadId: string) => void;
  onSetDone: (item: InboxItem, done: boolean) => void;
}) {
  const done = settled(item);
  const fresh = item.group === "needs-you" && (item.thread.isUnread || item.thread.hasPendingInteraction);
  const archive = useArchiveAction(item.thread);
  const doneAction = item.group === "done"
    ? { label: "Reopen", icon: "Inbox", run: () => onSetDone(item, false) }
    : item.group === "needs-you"
      ? { label: "Mark done", icon: "Check", run: () => onSetDone(item, true) }
      : null;

  return (
    <li role="presentation" className="group/row relative">
      <ThreadActionsContextMenu
        thread={actionTarget(item.thread)}
        inline={doneAction ? [{ key: "workflow-done", group: "1_state", action: doneAction }] : []}
      >
        <button
          type="button"
          role="option"
          aria-selected={selected}
          data-thread-id={item.thread.id}
          tabIndex={selected ? 0 : -1}
          onClick={() => onSelect(item.thread.id)}
          className={cn(
            "grid w-full cursor-pointer grid-cols-[2rem_minmax(0,1fr)] items-center gap-x-3 rounded-xl px-2.5 py-2.5 text-left",
            "transition-colors duration-150 hover:bg-state-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
            selected && "bg-state-active hover:bg-state-active",
          )}
        >
          <Tile item={item} />
          <span className="min-w-0">
            <span className="flex items-baseline gap-2">
              <span
                className={cn(
                  "min-w-0 flex-1 truncate text-[13.5px] leading-5",
                  fresh ? "font-semibold text-foreground" : done ? "text-muted-foreground" : "text-foreground",
                )}
              >
                <ThreadTitle threadId={item.thread.id} />
              </span>
              {fresh ? <span aria-label="New" className="size-1.5 shrink-0 self-center rounded-full bg-[var(--timeline-accent)]" /> : null}
              <span
                className={cn(
                  "shrink-0 text-[11px] tabular-nums text-muted-foreground",
                  archive && "pointer-fine:group-focus-within/row:invisible pointer-fine:group-hover/row:invisible",
                )}
              >
                {relativeTime(item.sortAt, now)}
              </span>
            </span>
            <span className="mt-1 flex min-w-0 items-center gap-1.5 text-xs leading-5 text-muted-foreground">
              {item.dispatchedBy ? (
                <span title="Dispatched from here" className="inline-flex shrink-0">
                  <Icon name="workflow/send" className="size-3 opacity-70" />
                </span>
              ) : null}
              {provider ? (
                <span title={provider.displayName ?? provider.id} className="inline-flex shrink-0">
                  <ProviderIcon providerKind="agent" provider={provider} aria-hidden className="size-3.5 opacity-80" />
                </span>
              ) : null}
              {project ? <span className="shrink-0">{project}</span> : null}
              {item.prs.length ? (
                <PrHoverCard prs={item.prs}>
                  <PrSummary prs={item.prs} />
                </PrHoverCard>
              ) : null}
            </span>
          </span>
        </button>
      </ThreadActionsContextMenu>
      {/* Over the row's time, on hover: a sibling of the row's button, since buttons can't nest. */}
      {archive ? (
        <button
          type="button"
          onClick={() => void archive.run()}
          aria-label="Archive"
          title="Archive"
          className="absolute right-1.5 top-1.5 flex size-7 pointer-coarse:hidden cursor-pointer items-center justify-center rounded-md text-muted-foreground opacity-0 transition-[opacity,color,background-color] duration-150 hover:bg-state-hover hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring group-hover/row:opacity-100"
        >
          <Icon name="Archive" className="size-3.5" />
        </button>
      ) : null}
    </li>
  );
});

function Section({
  title,
  count,
  more = false,
  collapsed,
  onToggle,
  children,
}: {
  title: string;
  count: number;
  /** The count is partial (more can load). */
  more?: boolean;
  collapsed: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="pb-3">
      <h2 className="sticky top-0 z-10 bg-[var(--surface-recessed-soft-solid)] px-2 pt-2">
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={onToggle}
          className="flex w-full cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <Icon name={collapsed ? "ChevronRight" : "ChevronDown"} className="size-3.5" />
          <span>{title}</span>
          {count > 0 ? (
            <span className="tabular-nums text-muted-foreground/70">
              {count}
              {more ? "+" : ""}
            </span>
          ) : null}
        </button>
      </h2>
      {collapsed ? null : children}
    </section>
  );
}

/**
 * Requests a dispatcher is still routing: a small strip above the sections,
 * only while there are any. Each opens the dispatcher's chat.
 */
function Dispatching({
  items,
  selectedId,
  now,
  onSelect,
}: {
  items: readonly InboxItem[];
  selectedId: string | null;
  now: number;
  onSelect: (threadId: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <section aria-label="Dispatching" className="mx-3 mb-2 mt-1 rounded-xl border border-[var(--border-seam)] bg-background/50 p-1">
      <h2 className="flex items-center gap-1.5 px-2 pb-0.5 pt-1.5 text-[11px] font-medium text-muted-foreground">
        <Icon name="workflow/send" className="size-3" />
        Dispatching
      </h2>
      <ul className="flex flex-col">
        {items.map((item) => (
          <li key={item.thread.id}>
            <button
              type="button"
              data-thread-id={item.thread.id}
              aria-current={item.thread.id === selectedId ? "true" : undefined}
              onClick={() => onSelect(item.thread.id)}
              className={cn(
                "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors duration-150 hover:bg-state-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                item.thread.id === selectedId && "bg-state-active hover:bg-state-active",
              )}
            >
              <span className="flex size-4 shrink-0 items-center justify-center">
                <ThreadStatusGlyph indicator="runtime" size="compact" />
              </span>
              <span className="min-w-0 flex-1 truncate text-[13px]">
                <ThreadTitle threadId={item.thread.id} />
              </span>
              <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{relativeTime(item.sortAt, now)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Project chips under the search: "All" plus each project that has items. */
function ProjectFilter({
  projects,
  value,
  onChange,
}: {
  projects: ReadonlyArray<{ id: string; name: string; count: number }>;
  value: string | null;
  onChange: (projectId: string | null) => void;
}) {
  if (projects.length < 2) return null;
  const chip = (active: boolean) =>
    cn(
      "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
      active
        ? "border-transparent bg-foreground text-background"
        : "border-[var(--border-seam)] text-muted-foreground hover:bg-state-hover hover:text-foreground",
    );
  return (
    <div role="group" aria-label="Filter by project" className="flex gap-1.5 overflow-x-auto px-3 pb-2 [scrollbar-width:none]">
      <button type="button" aria-pressed={value === null} onClick={() => onChange(null)} className={chip(value === null)}>
        All
      </button>
      {projects.map((p) => (
        <button
          key={p.id}
          type="button"
          aria-pressed={value === p.id}
          onClick={() => onChange(value === p.id ? null : p.id)}
          className={chip(value === p.id)}
        >
          {p.name}
          <span className="tabular-nums opacity-60">{p.count}</span>
        </button>
      ))}
    </div>
  );
}

export const InboxPane = forwardRef<
  HTMLDivElement,
  {
    items: readonly InboxItem[];
    allItems: readonly InboxItem[];
    query: string;
    onQueryChange: (query: string) => void;
    searchRef: React.RefObject<HTMLInputElement | null>;
    projectFilter: string | null;
    onProjectFilterChange: (projectId: string | null) => void;
    selectedId: string | null;
    projectName: ReadonlyMap<string, string>;
    now: number;
    collapsedGroups: readonly Group[];
    onToggleGroup: (group: Group) => void;
    onSelect: (threadId: string) => void;
    onSetDone: (item: InboxItem, done: boolean) => void;
    onCompose: () => void;
    composing: boolean;
    /** Hide the inbox; absent on phones, where it's its own screen. */
    onCollapse?: () => void;
    /** Narrow placement (bb's sidebar): an icon-only New task. */
    narrow?: boolean;
    /** Extra controls at the end of the header. */
    headerActions?: ReactNode;
    loading: boolean;
    /** More archived threads to load, or null when all are here. */
    archivedMore: { loading: boolean; load: () => void } | null;
  }
>(function InboxPane(props, ref) {
  const { items, query, selectedId, projectName, now } = props;
  const { providers } = useProviders();
  const providerById = useMemo(() => new Map(providers.map((p) => [p.id, p])), [providers]);
  const byGroup = useMemo(() => {
    const by: Record<Group, InboxItem[]> = { dispatching: [], "needs-you": [], "in-progress": [], done: [], archived: [] };
    for (const item of items) by[item.group].push(item);
    return by;
  }, [items]);
  const projects = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of props.allItems) if (item.group !== "archived") counts.set(item.thread.projectId, (counts.get(item.thread.projectId) ?? 0) + 1);
    return [...counts]
      .map(([id, count]) => ({ id, name: projectName.get(id) ?? "Project", count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [props.allItems, projectName]);
  const needs = byGroup["needs-you"].length;
  const filtering = query.trim().length > 0 || props.projectFilter !== null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className={cn("flex items-center gap-2 px-4 pb-2.5 pt-3.5", props.narrow && "px-3 pt-1.5")}>
        <h1 className="text-[15px] font-semibold">Inbox</h1>
        {needs > 0 ? (
          <span
            className="rounded-full px-2 py-0.5 text-xs font-medium tabular-nums"
            style={{ background: tint("--attention"), color: "var(--attention)" }}
          >
            {needs} need{needs === 1 ? "s" : ""} you
          </span>
        ) : null}
        <div className="ml-auto flex items-center gap-1">
          {props.narrow ? (
            <Button
              variant={props.composing ? "secondary" : "ghost"}
              size="sm"
              onClick={props.onCompose}
              aria-label="New task"
              className="w-8 px-0"
            >
              <Icon name="Plus" />
            </Button>
          ) : (
            <Button
              variant={props.composing ? "secondary" : "ghost"}
              size="sm"
              onClick={props.onCompose}
              className="gap-1.5"
            >
              <Icon name="Plus" />
              New task
            </Button>
          )}
          {props.headerActions}
          {props.onCollapse ? (
            <Button variant="ghost" size="sm" onClick={props.onCollapse} aria-label="Hide inbox" className="w-8 px-0">
              <Icon name="PanelLeft" />
            </Button>
          ) : null}
        </div>
      </header>

      <div className="px-3 pb-2">
        <label className="flex h-8 items-center gap-2 rounded-lg border border-[var(--border-seam)] bg-background/70 px-2.5 text-sm transition-colors duration-150 focus-within:border-[var(--input)]">
          <Icon name="Search" className="size-3.5 shrink-0 text-muted-foreground" />
          <input
            ref={props.searchRef}
            value={query}
            onChange={(event) => props.onQueryChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                props.onQueryChange("");
                event.currentTarget.blur();
              }
            }}
            placeholder="Search title, branch or PR"
            aria-label="Search the inbox"
            className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
          />
          {query ? (
            <button
              type="button"
              onClick={() => props.onQueryChange("")}
              aria-label="Clear search"
              className="cursor-pointer rounded-sm text-muted-foreground hover:text-foreground"
            >
              <Icon name="X" className="size-3.5" />
            </button>
          ) : null}
        </label>
      </div>
      <ProjectFilter projects={projects} value={props.projectFilter} onChange={props.onProjectFilterChange} />

      <div ref={ref} className="min-h-0 flex-1 overflow-y-auto pb-6">
        <Dispatching items={byGroup.dispatching} selectedId={selectedId} now={now} onSelect={props.onSelect} />
        {filtering && items.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted-foreground">Nothing matches.</p>
        ) : (
          GROUPS.map((group) => {
            const list = byGroup[group.id];
            if (filtering && list.length === 0) return null;
            const collapsed = !query.trim() && props.collapsedGroups.includes(group.id);
            return (
              <Section
                key={group.id}
                title={group.title}
                count={list.length}
                more={group.id === "archived" && !!props.archivedMore}
                collapsed={collapsed}
                onToggle={() => props.onToggleGroup(group.id)}
              >
                {list.length === 0 ? (
                  <p className="px-5 pb-2 pt-0.5 text-xs text-muted-foreground/80">
                    {props.loading ? "Loading…" : group.empty}
                  </p>
                ) : (
                  <ul role="listbox" aria-label={group.title} className="flex flex-col gap-0.5 px-2">
                    {list.map((item) => (
                      <InboxRow
                        key={item.thread.id}
                        item={item}
                        selected={item.thread.id === selectedId}
                        now={now}
                        project={projectName.get(item.thread.projectId)}
                        provider={providerById.get(item.thread.providerId) ?? { id: item.thread.providerId }}
                        onSelect={props.onSelect}
                        onSetDone={props.onSetDone}
                      />
                    ))}
                  </ul>
                )}
                {group.id === "archived" && props.archivedMore ? (
                  <button
                    type="button"
                    disabled={props.archivedMore.loading}
                    onClick={props.archivedMore.load}
                    className="mx-4 mt-1 cursor-pointer rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors duration-150 hover:bg-state-hover hover:text-foreground disabled:cursor-default focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    {props.archivedMore.loading ? "Loading…" : "Load more"}
                  </button>
                ) : null}
              </Section>
            );
          })
        )}
      </div>
    </div>
  );
});
