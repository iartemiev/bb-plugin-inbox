// Sorts bb's threads into the Workflow inbox. It is pure, so the rules live in
// one place:
//
// - Only root threads are items. Sub-threads roll up under their root and
//   never ask for the user on their own. Their parent handles them.
// - "Dispatching": a dispatcher still deciding where your request goes. It
//   stands in for the work until it starts a thread; then its workers replace
//   it (and the server archives it), unless it stopped to ask you something.
// - "In progress": anything in the tree is running, or a dispatcher is still
//   deciding.
// - "Needs you": the root waits on a question or approval, or nothing in its
//   tree is running and you haven't closed it out. Looking at it doesn't
//   change that; only acting on it does.
// - "Done": you marked it done, or every PR it opened merged or closed, and
//   there's no unread reply since. A new reply always brings it back to Needs
//   you, so a settled PR or an old "done" can't hide a new question.
//   Sub-threads' blockers stay with their parent: it handles them and tells
//   you if it needs you.
//
// - "Archived": archived roots (dispatchers end up here once they hand off).
//   Loaded a page at a time; the section starts collapsed.
//
// Acting means replying (it goes back to In progress), marking it done, or
// archiving it.
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import type { Route } from "./contract";
import type { PullRequest } from "./pull-requests";

export type Group = "dispatching" | "needs-you" | "in-progress" | "done" | "archived";

export type Reason =
  | { kind: "question" }
  | { kind: "pr-ready"; pr: PullRequest; ready: number }
  | { kind: "finished"; unread: boolean }
  | { kind: "dispatching" }
  | { kind: "dispatcher-replied" }
  | { kind: "working"; subThreads: number; running: number }
  | { kind: "done"; pr: PullRequest | null }
  | { kind: "archived" };

export interface InboxItem {
  thread: PluginSidebarThread;
  descendants: readonly PluginSidebarThread[];
  group: Group;
  reason: Reason;
  /** True while the item is a dispatcher that hasn't started any work yet. */
  isDispatcher: boolean;
  /** For work a dispatcher started: that dispatcher's thread id. */
  dispatchedBy: string | null;
  /** Every PR the tree opened, most relevant first (open, draft, merged, closed). */
  prs: readonly PullRequest[];
  /** The most relevant of them, whatever its state. */
  pr: PullRequest | null;
  /** When the item last changed in a way worth sorting by. */
  sortAt: number;
}

const BUSY = new Set(["starting", "active", "stopping", "pending"]);
export const isBusy = (t: PluginSidebarThread) => BUSY.has(t.status);

/** Where PRs come from: bb's PR for each environment's branch, and every PR each thread opened. */
export interface PullRequestSources {
  byEnvironment: ReadonlyMap<string, PullRequest>;
  byThread: ReadonlyMap<string, readonly PullRequest[]>;
}

const PR_RANK: Record<string, number> = { open: 0, draft: 1, merged: 2, closed: 3 };

/** Every PR in a tree, once each: ready for review first, then drafts, then settled ones, newest first within each. */
export function treePullRequests(tree: readonly PluginSidebarThread[], sources: PullRequestSources): PullRequest[] {
  const byUrl = new Map<string, PullRequest>();
  for (const t of tree) {
    for (const pr of sources.byThread.get(t.id) ?? []) byUrl.set(pr.url, pr);
    // bb's own read is fresher for its environment's PR. Without our settle
    // time, its last update on GitHub stands in.
    const env = t.environment?.id ? sources.byEnvironment.get(t.environment.id) : undefined;
    if (env) {
      const ours = byUrl.get(env.url);
      const settledAt = ours?.settledAt ?? (isSettled(env) && env.updatedAt ? Date.parse(env.updatedAt) : undefined);
      byUrl.set(env.url, { ...ours, ...env, settledAt });
    }
  }
  return [...byUrl.values()].sort((a, b) => (PR_RANK[a.state] ?? 4) - (PR_RANK[b.state] ?? 4) || b.number - a.number);
}

const isSettled = (pr: PullRequest) => pr.state === "merged" || pr.state === "closed";

export function buildInbox(
  threads: readonly PluginSidebarThread[],
  routes: readonly Route[],
  sources: PullRequestSources,
  done: Readonly<Record<string, number>>,
  /** When you last messaged each thread (ms), where known. */
  lastUserMessageAt: ReadonlyMap<string, number> = new Map(),
): InboxItem[] {
  const children = new Map<string, PluginSidebarThread[]>();
  for (const t of threads) {
    if (!t.parentThreadId) continue;
    const list = children.get(t.parentThreadId) ?? [];
    list.push(t);
    children.set(t.parentThreadId, list);
  }
  const descendantsOf = (id: string): PluginSidebarThread[] => {
    const out: PluginSidebarThread[] = [];
    const stack = [...(children.get(id) ?? [])];
    while (stack.length) {
      const next = stack.pop()!;
      out.push(next);
      stack.push(...(children.get(next.id) ?? []));
    }
    return out;
  };

  const routeByDispatcher = new Map(routes.map((r) => [r.dispatcherThreadId, r]));
  const dispatcherOf = new Map(routes.flatMap((r) => r.workerThreadIds.map((w) => [w, r.dispatcherThreadId] as const)));
  const items: InboxItem[] = [];

  for (const thread of threads) {
    if (thread.parentThreadId) continue;
    const dispatch = routeByDispatcher.get(thread.id);
    // Hidden threads stay out unless they are our dispatchers.
    if (thread.isHidden && !dispatch) continue;

    const descendants = descendantsOf(thread.id);
    const tree = [thread, ...descendants];
    const prs = treePullRequests(tree, sources);
    const pr = prs[0] ?? null;
    if (thread.isArchived) {
      items.push({
        thread,
        descendants,
        group: "archived",
        reason: { kind: "archived" },
        isDispatcher: !!dispatch,
        dispatchedBy: dispatcherOf.get(thread.id) ?? null,
        prs,
        pr,
        sortAt: thread.archivedAt ?? thread.updatedAt,
      });
      continue;
    }
    // Once a dispatcher has started work, its workers stand in for it (it's archived moments later).
    if (dispatch && dispatch.workerThreadIds.length > 0 && !thread.hasPendingInteraction) continue;

    const running = tree.filter(isBusy).length;
    const base = {
      thread,
      descendants,
      isDispatcher: !!dispatch,
      dispatchedBy: dispatcherOf.get(thread.id) ?? null,
      prs,
      pr,
      sortAt: thread.latestAttentionAt || thread.updatedAt,
    };

    // Marked done, and nothing new has come in since.
    // An unread reply is new since you last looked, whatever closed the item
    // before (bb doesn't always count turns a sub-thread started as attention).
    const fresh = thread.isUnread;
    const markedDone = !fresh && (done[thread.id] ?? 0) >= thread.latestAttentionAt;
    // Every PR it opened is merged or closed, and you haven't messaged the
    // thread since the last one did: nothing left to review. (Talking to it
    // after its PRs closed means the work isn't over.)
    const lastAsked = Math.max(0, ...tree.map((t) => lastUserMessageAt.get(t.id) ?? 0));
    const lastSettled = Math.max(0, ...prs.map((p) => p.settledAt ?? Infinity));
    const prFinished = !fresh && prs.length > 0 && prs.every(isSettled) && lastSettled > lastAsked;

    let group: Group;
    let reason: Reason;
    if (thread.hasPendingInteraction) {
      group = "needs-you";
      reason = { kind: "question" };
    } else if (dispatch) {
      // Still deciding, or it stopped without starting anything (usually a question for you).
      if (isBusy(thread)) {
        group = "dispatching";
        reason = { kind: "dispatching" };
      } else if (markedDone) {
        group = "done";
        reason = { kind: "done", pr: null };
      } else {
        group = "needs-you";
        reason = { kind: "dispatcher-replied" };
      }
    } else if (running > 0) {
      // Still working, even with a PR up: don't ask for a review mid-change.
      group = "in-progress";
      reason = { kind: "working", subThreads: descendants.length, running };
    } else if (markedDone || prFinished) {
      group = "done";
      reason = { kind: "done", pr };
    } else if (pr?.state === "open") {
      group = "needs-you";
      reason = { kind: "pr-ready", pr, ready: prs.filter((p) => p.state === "open").length };
    } else {
      group = "needs-you";
      reason = { kind: "finished", unread: thread.isUnread };
    }
    items.push({ ...base, group, reason });
  }

  return items.sort((a, b) => b.sortAt - a.sortAt);
}

/** Root-only status for the row glyph. Children's questions belong to their parent, so strip them. */
export function quietDescendants(descendants: readonly PluginSidebarThread[]) {
  return descendants.map((t) => ({ ...t, hasPendingInteraction: false, isUnread: false }));
}

/**
 * How threads lead to one another, for the thread panel: bb's parent and
 * child links, plus a dispatcher "leading to" the threads it started.
 */
export interface Lineage {
  parentOf(threadId: string): string | null;
  childrenOf(threadId: string): readonly string[];
}

export function buildLineage(threads: readonly PluginSidebarThread[], routes: readonly Route[]): Lineage {
  const parent = new Map<string, string>();
  const children = new Map<string, string[]>();
  const link = (from: string, to: string) => {
    parent.set(to, from);
    children.set(from, [...(children.get(from) ?? []), to]);
  };
  const byCreation = [...threads].sort((a, b) => a.createdAt - b.createdAt);
  for (const t of byCreation) if (t.parentThreadId) link(t.parentThreadId, t.id);
  for (const r of routes) for (const w of r.workerThreadIds) if (!parent.has(w)) link(r.dispatcherThreadId, w);
  return {
    parentOf: (id) => parent.get(id) ?? null,
    childrenOf: (id) => children.get(id) ?? [],
  };
}
