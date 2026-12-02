// The compose view: the right pane when nothing is open. A roomy place to
// write what needs doing, and right under it what you dispatched recently and
// where each one went.
import { useEffect, useRef, useState } from "react";
import {
  experimental_ProviderIcon as ProviderIcon,
  experimental_ThreadStatusGlyph as ThreadStatusGlyph,
  experimental_useProviders as useProviders,
  experimental_VoiceInputTextarea as VoiceInputTextarea,
  ThreadTitle,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { isBusy } from "@/lib/inbox";
import { relativeTime, usePersistentState } from "@/lib/use-workflow";
import type { Route } from "../../server";

const RECENT = 6;

function Recent({
  routes,
  threadById,
  now,
  onOpen,
  projectName,
}: {
  routes: readonly Route[];
  threadById: ReadonlyMap<string, PluginSidebarThread>;
  now: number;
  onOpen: (threadId: string) => void;
  projectName: ReadonlyMap<string, string>;
}) {
  const recent = [...routes]
    .filter((r) => threadById.has(r.dispatcherThreadId))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, RECENT);
  if (recent.length === 0) return null;

  return (
    <section aria-label="Recently dispatched" className="mt-10">
      <h2 className="px-1 pb-2 text-xs font-medium text-muted-foreground">Recently dispatched</h2>
      <ul className="flex flex-col divide-y divide-[var(--border-seam)] overflow-hidden rounded-xl border border-[var(--border-seam)]">
        {recent.map((route) => {
          const dispatcher = threadById.get(route.dispatcherThreadId)!;
          const workers = route.workerThreadIds.flatMap((id) => threadById.get(id) ?? []);
          const deciding = isBusy(dispatcher);
          const target = workers[0] ?? dispatcher;
          return (
            <li key={route.dispatcherThreadId}>
              <button
                type="button"
                onClick={() => onOpen(target.id)}
                className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors duration-150 hover:bg-state-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <ThreadStatusGlyph indicator={target.indicator} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">
                    <ThreadTitle threadId={target.id} />
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                    {deciding
                      ? "Dispatcher is finding the right project and model…"
                      : workers.length > 1
                        ? `Started ${workers.length} threads`
                        : workers.length === 1
                          ? `Handed off to ${projectName.get(workers[0]!.projectId) ?? "a project"}`
                          : dispatcher.hasPendingInteraction || dispatcher.isUnread
                            ? "The dispatcher has a question"
                            : "Not handed off"}
                  </span>
                </span>
                <span className="text-xs tabular-nums text-muted-foreground">{relativeTime(route.createdAt, now)}</span>
                <Icon name="ChevronRight" className="size-4 text-muted-foreground" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}


/**
 * What you just dispatched, and where it went. It starts as the dispatcher
 * (link to watch it think), then turns into the thread(s) it started, with
 * project and agent, one click away.
 */
function JustSent({
  dispatcherId,
  routes,
  threadById,
  projectName,
  onOpen,
  onDismiss,
}: {
  dispatcherId: string;
  routes: readonly Route[];
  threadById: ReadonlyMap<string, PluginSidebarThread>;
  projectName: ReadonlyMap<string, string>;
  onOpen: (threadId: string) => void;
  onDismiss: () => void;
}) {
  const { providers } = useProviders();
  const dispatcher = threadById.get(dispatcherId);
  if (!dispatcher) return null;
  const route = routes.find((r) => r.dispatcherThreadId === dispatcherId);
  const workers = (route?.workerThreadIds ?? []).flatMap((id) => threadById.get(id) ?? []);
  const deciding = workers.length === 0 && isBusy(dispatcher);
  const asking = workers.length === 0 && !deciding;

  return (
    <div
      role="status"
      className="mt-3 overflow-hidden rounded-xl border border-[var(--border-seam)] bg-[var(--surface-recessed-soft-solid)] motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1"
    >
      <div className="flex items-center gap-2 px-4 pt-3 text-xs text-muted-foreground">
        <Icon name="workflow/send" className="size-3.5" />
        <span className="flex-1">
          {deciding
            ? "Sent. The dispatcher is picking a project and model…"
            : asking
              ? "The dispatcher has a question before it starts"
              : workers.length > 1
                ? `Handed off to ${workers.length} threads`
                : "Handed off"}
        </span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="cursor-pointer rounded-sm p-0.5 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <Icon name="X" className="size-3.5" />
        </button>
      </div>
      <ul className="flex flex-col px-1.5 pb-1.5 pt-1.5">
        {(workers.length ? workers : [dispatcher]).map((thread) => {
          const provider = providers.find((p) => p.id === thread.providerId);
          const isWorker = thread.id !== dispatcherId;
          return (
            <li key={thread.id}>
              <button
                type="button"
                onClick={() => onOpen(thread.id)}
                className="group/sent flex w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors duration-150 hover:bg-state-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <ThreadStatusGlyph indicator={thread.indicator} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-foreground">
                    <ThreadTitle threadId={thread.id} />
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    {isWorker ? (
                      <>
                        <ProviderIcon providerKind="agent" provider={provider ?? { id: thread.providerId }} aria-hidden className="size-3.5" />
                        {provider?.displayName ?? thread.providerId}
                        <span>·</span>
                        <Icon name="Folder" className="size-3.5" />
                        {projectName.get(thread.projectId) ?? "Project"}
                        {thread.environment?.isWorktree ? (
                          <>
                            <span>·</span>
                            <Icon name="GitBranch" className="size-3.5" />
                            worktree
                          </>
                        ) : null}
                      </>
                    ) : (
                      "Dispatcher"
                    )}
                  </span>
                </span>
                <span className="flex items-center gap-1 text-xs font-medium text-foreground opacity-80 transition-opacity group-hover/sent:opacity-100">
                  {isWorker ? "Open" : deciding ? "Watch" : "Answer"}
                  <Icon name="workflow/arrow-right" className="size-3.5" />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function ComposeView({
  onDispatch,
  routes,
  threadById,
  now,
  onOpen,
  focusRequest,
  dispatcherLabel,
  projectName,
}: {
  dispatcherLabel: string | null;
  projectName: ReadonlyMap<string, string>;
  /** Starts a dispatcher and resolves to its thread id. */
  onDispatch: (text: string) => Promise<string>;
  routes: readonly Route[];
  threadById: ReadonlyMap<string, PluginSidebarThread>;
  now: number;
  onOpen: (threadId: string) => void;
  focusRequest: number;
}) {
  const [text, setText] = usePersistentState("draft", "");
  const [sending, setSending] = useState(false);
  const [voiceActive, setVoiceActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSent, setLastSent] = usePersistentState<string | null>("last-dispatch", null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    boxRef.current?.querySelector("textarea")?.focus();
  }, [focusRequest]);

  const canSend = text.trim().length > 0 && !sending && !voiceActive;
  const send = async () => {
    if (!canSend) return;
    setSending(true);
    setError(null);
    try {
      const threadId = await onDispatch(text.trim());
      setText("");
      setLastSent(threadId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-2xl px-8 pb-16 pt-[14vh]">
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">What needs doing?</h2>
        <p className="mt-2 max-w-[56ch] text-sm leading-6 text-muted-foreground">
          Describe it the way you would to a teammate. A dispatcher finds the right project and model, then starts
          the work. It lands in your inbox when it needs you.
        </p>

        <form
          className="mt-6"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <div
            ref={boxRef}
            className="rounded-xl border border-border bg-[var(--surface-recessed-soft-solid)] shadow-[0_1px_2px_rgb(0_0_0/0.12),0_8px_24px_-12px_rgb(0_0_0/0.35)] transition-colors duration-150 focus-within:border-[var(--input)]"
          >
            <div className="px-4 pt-3.5 [&>*]:w-full">
              <VoiceInputTextarea
                value={text}
                onValueChange={setText}
                onVoiceInputActiveChange={setVoiceActive}
                rows={4}
                aria-label="What needs doing?"
                placeholder="e.g. Fix the flaky login e2e test in new-art, ENG-6120"
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void send();
                  }
                }}
                className="field-sizing-content max-h-[40vh] min-h-24 w-full resize-none bg-transparent text-[15px] leading-6 outline-none placeholder:text-muted-foreground/70"
              />
            </div>
            <div className="flex items-center gap-3 px-3 pb-3 pt-2">
              <span className="flex items-center gap-1.5 pl-1 text-xs text-muted-foreground">
                <Icon name="workflow/send" className="size-3.5" />
                {dispatcherLabel ? `Dispatcher · ${dispatcherLabel}` : "Dispatcher"}
              </span>
              <span className="ml-auto hidden text-xs text-muted-foreground sm:inline">
                <kbd className="font-sans">↵</kbd> to send · <kbd className="font-sans">⇧↵</kbd> new line
              </span>
              <Button type="submit" size="sm" disabled={!canSend} className="gap-1.5 rounded-lg">
                {sending ? "Sending…" : "Dispatch"}
                <Icon name="ArrowUp" />
              </Button>
            </div>
          </div>
          {error ? (
            <p role="alert" className="mt-2 px-1 text-xs text-[var(--destructive-text)]">
              {error}
            </p>
          ) : null}
        </form>
        {lastSent ? (
          <JustSent
            key={lastSent}
            dispatcherId={lastSent}
            routes={routes}
            threadById={threadById}
            projectName={projectName}
            onOpen={onOpen}
            onDismiss={() => setLastSent(null)}
          />
        ) : null}

        <Recent
          routes={routes.filter((r) => r.dispatcherThreadId !== lastSent)}
          threadById={threadById}
          now={now}
          onOpen={onOpen}
          projectName={projectName}
        />
      </div>
    </div>
  );
}
