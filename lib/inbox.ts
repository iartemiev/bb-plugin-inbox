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
// - "Done": you marked it done (and nothing new has happened since), or its
//   PR merged or closed.
//
// - "Archived": archived roots (dispatchers end up here once they hand off).
//   Loaded a page at a time; the section starts collapsed.
//
// Acting means replying (it goes back to In progress), marking it done, or
// archiving it.
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import type { Route } from "../server";
import type { PullRequest } from "./pull-requests";

export type Group = "dispatching" | "needs-you" | "in-progress" | "done" | "archived";

export type Reason =
  | { kind: "question" }
  | { kind: "pr-ready"; pr: PullRequest }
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
  /** The most relevant PR anywhere in the tree, whatever its state. */
  pr: PullRequest | null;
  /** When the item last changed in a way worth sorting by. */
  sortAt: number;
}

const BUSY = new Set(["starting", "active", "stopping", "pending"]);
export const isBusy = (t: PluginSidebarThread) => BUSY.has(t.status);

/** Most relevant PR in a tree: one ready for review, else open draft, else anything. */
function treePullRequest(
  tree: readonly PluginSidebarThread[],
  prs: ReadonlyMap<string, PullRequest>,
): PullRequest | null {
  const found = tree.flatMap((t) => (t.environment?.id && prs.get(t.environment.id)) || []);
  const rank = (pr: PullRequest) => ({ open: 0, draft: 1, merged: 2, closed: 3 })[pr.state] ?? 4;
  return found.sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

export function buildInbox(
  threads: readonly PluginSidebarThread[],
  routes: readonly Route[],
  prs: ReadonlyMap<string, PullRequest>,
  done: Readonly<Record<string, number>>,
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
    if (thread.isArchived) {
      items.push({
        thread,
        descendants,
        group: "archived",
        reason: { kind: "archived" },
        isDispatcher: !!dispatch,
        dispatchedBy: dispatcherOf.get(thread.id) ?? null,
        pr: treePullRequest(tree, prs),
        sortAt: thread.archivedAt ?? thread.updatedAt,
      });
      continue;
    }
    // Once a dispatcher has started work, its workers stand in for it (it's archived moments later).
    if (dispatch && dispatch.workerThreadIds.length > 0 && !thread.hasPendingInteraction) continue;

    const pr = treePullRequest(tree, prs);
    const running = tree.filter(isBusy).length;
    const base = {
      thread,
      descendants,
      isDispatcher: !!dispatch,
      dispatchedBy: dispatcherOf.get(thread.id) ?? null,
      pr,
      sortAt: thread.latestAttentionAt || thread.updatedAt,
    };

    // Marked done, and nothing new has come in since.
    const markedDone = (done[thread.id] ?? 0) >= thread.latestAttentionAt;
    const prFinished = pr?.state === "merged" || pr?.state === "closed";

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
      reason = { kind: "pr-ready", pr };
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
