// Data hooks for the Workflow page: bb's threads, our plugin state, PRs, and
// the derived inbox. Plus a couple of small UI helpers.
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  experimental_useSidebarThreads as useSidebarThreads,
  useRealtime,
  useRpc,
} from "@get-bb/plugin-sdk/app";
import { ROUTES_CHANGED, type DoneMap, type Route, type rpcContract } from "../server";
import { buildInbox, buildLineage, type InboxItem } from "./inbox";
import { usePullRequests } from "./pull-requests";

/** The plugin's own state: dispatcher hand-offs and what you've marked done. */
function useWorkflowState() {
  const rpc = useRpc<typeof rpcContract>();
  const [state, setState] = useState<{
    routes: readonly Route[];
    done: DoneMap;
    dispatcher: { providerId: string; model: string } | null;
  }>({ routes: [], done: {}, dispatcher: null });
  const refetch = useCallback(() => {
    rpc.call("state", null).then(setState, () => {});
  }, [rpc]);
  useEffect(refetch, [refetch]);
  useRealtime(ROUTES_CHANGED, refetch);

  const setDone = useCallback(
    async (threadId: string, done: boolean) => {
      // Optimistic: move the item at once; the realtime refresh confirms it.
      setState((s) => {
        const next = { ...s.done };
        if (done) next[threadId] = Date.now();
        else delete next[threadId];
        return { ...s, done: next };
      });
      await rpc.call("setDone", { threadId, done });
    },
    [rpc],
  );
  const dispatch = useCallback(async (text: string) => (await rpc.call("dispatch", { text })).threadId, [rpc]);
  return { ...state, setDone, dispatch };
}

const LIFECYCLES = { experimental_lifecycles: ["active", "archived"] } as const;

export function useInbox() {
  // Archived threads too: they fill the Archived section, a page at a time.
  const { threads, projects, status, experimental_archived: archived } = useSidebarThreads(LIFECYCLES);
  const { routes, done, dispatcher, setDone, dispatch } = useWorkflowState();
  // The model id's last segment reads well enough ("deepseek-v4p1-flash", "claude-haiku-5-5").
  const dispatcherLabel = dispatcher ? (dispatcher.model.split("/").pop() ?? dispatcher.model) : null;
  const environmentIds = useMemo(() => {
    const ids = new Set<string>();
    for (const t of threads) if (t.environment?.id && !t.isArchived) ids.add(t.environment.id);
    return [...ids];
  }, [threads]);
  const prs = usePullRequests(environmentIds);
  const items = useMemo(() => buildInbox(threads, routes, prs, done), [threads, routes, prs, done]);
  const projectName = useMemo(
    () => new Map(projects.map((p) => [p.id, p.isPersonal ? "Personal" : p.name])),
    [projects],
  );
  const threadById = useMemo(() => new Map(threads.map((t) => [t.id, t])), [threads]);
  const lineage = useMemo(() => buildLineage(threads, routes), [threads, routes]);
  const archivedMore = archived?.hasNextPage
    ? { loading: archived.isFetchingNextPage, load: () => void archived.fetchNextPage() }
    : null;
  return {
    items,
    routes,
    threadById,
    lineage,
    archivedMore,
    setDone,
    dispatch,
    dispatcherLabel,
    projectName,
    loading: status === "loading",
  };
}

/**
 * Just what the Threads panel needs: every thread (active and archived), how
 * they lead to one another, and which are dispatchers. Light enough to run in
 * bb's side panel, where the page's own state isn't available.
 */
export function useThreadFamily() {
  const { threads } = useSidebarThreads(LIFECYCLES);
  const { routes } = useWorkflowState();
  const threadById = useMemo(() => new Map(threads.map((t) => [t.id, t])), [threads]);
  const lineage = useMemo(() => buildLineage(threads, routes), [threads, routes]);
  const dispatcherIds = useMemo(() => new Set(routes.map((r) => r.dispatcherThreadId)), [routes]);
  return { threadById, lineage, dispatcherIds };
}

/** Text an item can be found by: title, project, branch and PR number. */
export function searchText(item: InboxItem, projectName: ReadonlyMap<string, string>): string {
  const pr = item.pr ? `#${item.pr.number} ${item.pr.title}` : "";
  return [
    item.thread.displayTitle,
    projectName.get(item.thread.projectId),
    item.thread.environment?.branchName,
    pr,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

export function relativeTime(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return "now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  return d < 7 ? `${d}d` : new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Re-render once a minute so relative times stay honest. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

/** useState that survives reloads, for layout preferences. */
export function usePersistentState<T>(key: string, initial: T): [T, (value: T | ((prev: T) => T)) => void] {
  const storageKey = `bb-workflow:${key}`;
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(value));
  }, [storageKey, value]);
  return [value, setValue];
}

/** Keyboard shortcuts shouldn't fire while you type. */
export function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && !!target.closest("input, textarea, select, [contenteditable='true'], [contenteditable='']");
}
