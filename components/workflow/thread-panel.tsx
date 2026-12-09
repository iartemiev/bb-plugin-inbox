// The Threads panel: a thread's family as a tree, from the dispatcher that
// routed it down through every sub-thread, with when each one started. The
// open thread is highlighted and the path to it is emphasized; any row opens
// in place. It gets its own data, so it can render in bb's side panel.
import { useMemo } from "react";
import {
  experimental_ProviderIcon as ProviderIcon,
  experimental_useProviders as useProviders,
  ThreadTitle,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { isBusy, threadStatus } from "@/lib/inbox";
import { modelLabel, relativeTime, useNow, useThreadFamily, useThreadModels } from "@/lib/use-workflow";

/** Width of one tree level, and where a level's line and node sit within it (px). */
const LEVEL = 18;
const NODE_CENTER = 9;
/** Vertical center of a row's node, from the row's top (px), and the dot's radius plus a small gap. */
const NODE_TOP = 15;
const NODE_GAP = 7;
const LINE = "bg-muted-foreground/35";

interface Row {
  id: string;
  depth: number;
  /** For each level above this row: does that branch continue below it? */
  continues: boolean[];
  /** Does this row have a later sibling? */
  hasNext: boolean;
}

function flatten(top: string, childrenOf: (id: string) => readonly string[]): Row[] {
  const rows: Row[] = [];
  const walk = (id: string, depth: number, continues: boolean[], hasNext: boolean) => {
    rows.push({ id, depth, continues, hasNext });
    // Newest first, so what started most recently is at the top of its level.
    const kids = [...childrenOf(id)].reverse();
    kids.forEach((kid, i) => walk(kid, depth + 1, depth === 0 ? [] : [...continues, hasNext], i < kids.length - 1));
  };
  walk(top, 0, [], false);
  return rows;
}

/**
 * The node on a row's line: bb's spinner while working, otherwise a dot. Filled
 * in the status's color when the thread needs something (a question, an error,
 * queued work, new replies); hollow when it's just idle, provisioning or archived.
 */
function Node({ thread, current }: { thread: PluginSidebarThread | undefined; current: boolean }) {
  if (!thread) {
    return (
      <span className="flex size-4 items-center justify-center rounded-full">
        <span className={cn("size-2.5 rounded-full border-[1.5px] border-dashed border-muted-foreground/40", current && "ring-2 ring-[var(--input)] ring-offset-0")} />
      </span>
    );
  }
  const status = threadStatus(thread);
  if (status.busy) {
    // Our own ring rather than bb's glyph, which is muted and can't be recolored.
    return (
      <span title={status.label} role="img" aria-label={status.label} className="flex size-[18px] shrink-0 items-center justify-center">
        <span
          className="size-3.5 animate-spin rounded-full border-2 motion-reduce:animate-none"
          style={{
            borderColor: "color-mix(in srgb, var(--timeline-accent) 30%, transparent)",
            borderTopColor: "var(--timeline-accent)",
          }}
        />
      </span>
    );
  }
  const unread = status.label === "Idle" && thread.isUnread;
  const filled = status.color !== "--muted-foreground" || unread;
  const color = unread ? "--timeline-accent" : status.color;
  return (
    <span title={status.label} role="img" aria-label={status.label} className="flex size-4 items-center justify-center rounded-full">
      <span
        className={cn("size-2.5 rounded-full border-[1.5px]", !filled && (thread.isArchived ? "border-muted-foreground/50" : "border-muted-foreground"), current && "ring-2 ring-[var(--input)] ring-offset-0")}
        style={filled ? { background: `var(${color})`, borderColor: `var(${color})` } : undefined}
      />
    </span>
  );
}

export function ThreadPanel({
  threadId,
  onOpen,
  className,
}: {
  threadId: string;
  onOpen: (threadId: string) => void;
  className?: string;
}) {
  const { threadById, lineage, dispatcherIds } = useThreadFamily();
  const { providers } = useProviders();
  const now = useNow();

  const { rows, path } = useMemo(() => {
    const chain = [threadId];
    for (let up = lineage.parentOf(threadId); up && !chain.includes(up); up = lineage.parentOf(up)) chain.unshift(up);
    return { rows: flatten(chain[0]!, lineage.childrenOf), path: new Set(chain) };
  }, [threadId, lineage]);
  const models = useThreadModels(useMemo(() => rows.map((r) => r.id), [rows]));
  const running = rows.filter((r) => {
    const t = threadById.get(r.id);
    return t && isBusy(t);
  }).length;

  return (
    <div className={cn("flex h-full min-h-0 flex-col", className)}>
      <p className="px-4 pb-2 pt-3 text-xs text-muted-foreground">
        {rows.length} thread{rows.length === 1 ? "" : "s"}
        {running ? <span className="ml-2">{running} running</span> : null}
      </p>
      <ul role="tree" aria-label="Thread family" className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {rows.map((row) => {
          const { id, depth } = row;
          const thread = threadById.get(id);
          const current = id === threadId;
          const onPath = path.has(id) && !current;
          const dispatcher = dispatcherIds.has(id);
          const provider = thread ? providers.find((p) => p.id === thread.providerId) : undefined;
          const hasChildren = lineage.childrenOf(id).length > 0;
          const indent = depth * LEVEL;
          return (
            <li key={id} role="treeitem" aria-current={current ? "page" : undefined} aria-level={depth + 1}>
              <button
                type="button"
                onClick={() => onOpen(id)}
                title={thread ? `Started ${new Date(thread.createdAt).toLocaleString()}` : undefined}
                className={cn(
                  "relative flex w-full cursor-pointer items-start gap-2 rounded-lg py-1.5 pr-2.5 text-left transition-colors duration-150 hover:bg-state-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                  current && "bg-state-active hover:bg-state-active",
                )}
                style={{ paddingLeft: 8 + indent }}
              >
                {/* Tree lines: branches above that continue past this row… */}
                {row.continues.map((more, level) =>
                  more ? (
                    <span
                      key={level}
                      aria-hidden
                      className={`absolute inset-y-0 w-px ${LINE}`}
                      style={{ left: 8 + (level + 1) * LEVEL - LEVEL + NODE_CENTER }}
                    />
                  ) : null,
                )}
                {/* …the elbow from the parent's line into this row's node… */}
                {depth > 0 ? (
                  <>
                    <span
                      aria-hidden
                      className={`absolute top-0 w-px ${LINE}`}
                      style={{ left: 8 + indent - LEVEL + NODE_CENTER, height: row.hasNext ? "100%" : NODE_TOP }}
                    />
                    <span
                      aria-hidden
                      className={`absolute h-px ${LINE}`}
                      style={{ left: 8 + indent - LEVEL + NODE_CENTER, top: NODE_TOP, width: LEVEL - NODE_GAP }}
                    />
                  </>
                ) : null}
                {/* …and down from this node to its children. */}
                {hasChildren ? (
                  <span
                    aria-hidden
                    className={`absolute bottom-0 w-px ${LINE}`}
                    style={{ left: 8 + indent + NODE_CENTER, top: NODE_TOP + NODE_GAP }}
                  />
                ) : null}

                <span className="relative z-10 mt-[3px] flex w-[18px] shrink-0 justify-center">
                  <Node thread={thread} current={current} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span
                      className={cn(
                        "line-clamp-2 min-w-0 flex-1 text-[13px] leading-[1.4]",
                        current ? "font-semibold text-foreground" : onPath ? "font-medium text-foreground" : "text-foreground/80",
                      )}
                    >
                      {thread || dispatcher ? <ThreadTitle threadId={id} /> : <span className="italic text-muted-foreground">Deleted thread</span>}
                    </span>
                    {thread ? (
                      <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                        {relativeTime(thread.createdAt, now)}
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-[11px] leading-4 text-muted-foreground">
                    {dispatcher ? (
                      <>
                        <Icon name="workflow/send" className="size-3" />
                        Dispatcher
                      </>
                    ) : thread ? (
                      <>
                        <ProviderIcon providerKind="agent" provider={provider ?? { id: thread.providerId }} aria-hidden className="size-3" />
                        <span title={[provider?.displayName ?? thread.providerId, models.get(id)].filter(Boolean).join(" · ")} className="min-w-0 truncate">
                          {provider?.displayName ?? thread.providerId}
                          {models.get(id) ? ` · ${modelLabel(models.get(id)!)}` : ""}
                        </span>
                      </>
                    ) : null}
                    {thread?.isArchived ? (
                      <span className="ml-1 inline-flex items-center gap-1">
                        <Icon name="Archive" className="size-3" />
                        archived
                      </span>
                    ) : null}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
