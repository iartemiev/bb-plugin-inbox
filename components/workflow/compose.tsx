// The compose view: the right pane when nothing is open. A roomy place to
// write what needs doing, and right under it what you dispatched recently and
// where each one went.
import { useEffect, useRef, useState } from "react";
import {
  experimental_ProviderIcon as ProviderIcon,
  experimental_ProviderModelPicker as ProviderModelPicker,
  experimental_ThreadStatusGlyph as ThreadStatusGlyph,
  experimental_useProviders as useProviders,
  useBbNavigate,
  experimental_VoiceInputTextarea as VoiceInputTextarea,
  ThreadTitle,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { isBusy } from "@/lib/inbox";
import { relativeTime, usePersistentState } from "@/lib/use-workflow";
import type { DispatchInput, Route } from "@/lib/contract";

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
    // Dispatchers are archived once they hand off, so keep anything we can still show.
    .filter((r) => threadById.has(r.dispatcherThreadId) || r.workerThreadIds.some((id) => threadById.has(id)))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, RECENT);
  if (recent.length === 0) return null;

  return (
    <section aria-label="Recently dispatched" className="mt-10">
      <h2 className="px-1 pb-2 text-xs font-medium text-muted-foreground">Recently dispatched</h2>
      <ul className="flex flex-col divide-y divide-[var(--border-seam)] overflow-hidden rounded-xl border border-[var(--border-seam)]">
        {recent.map((route) => {
          const dispatcher = threadById.get(route.dispatcherThreadId);
          const workers = route.workerThreadIds.flatMap((id) => threadById.get(id) ?? []);
          const deciding = !!dispatcher && isBusy(dispatcher);
          const target = workers[0] ?? dispatcher;
          if (!target) return null;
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
                          : dispatcher?.hasPendingInteraction || dispatcher?.isUnread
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
 * What you just sent: the thread id (null while sending) and your words. A
 * direct start has no dispatcher: its thread is the work itself.
 */
type LastSent = { dispatcherId: string | null; text: string; direct?: boolean };

/**
 * What you just dispatched, and where it went. It reads the dispatch record,
 * not just bb's thread list, so it keeps working after the dispatcher hands off
 * and is archived.
 */
function JustSent({
  sent,
  routes,
  threadById,
  projectName,
  onOpen,
  onDismiss,
}: {
  sent: LastSent;
  routes: readonly Route[];
  threadById: ReadonlyMap<string, PluginSidebarThread>;
  projectName: ReadonlyMap<string, string>;
  onOpen: (threadId: string) => void;
  onDismiss: () => void;
}) {
  const navigate = useBbNavigate();
  const { providers } = useProviders();
  const direct = !!sent.direct;
  const dispatcherId = direct ? null : sent.dispatcherId;
  const dispatcher = dispatcherId ? threadById.get(dispatcherId) : undefined;
  const route = dispatcherId ? routes.find((r) => r.dispatcherThreadId === dispatcherId) : undefined;
  const workers = direct
    ? (sent.dispatcherId ? [threadById.get(sent.dispatcherId)] : []).flatMap((t) => t ?? [])
    : (route?.workerThreadIds ?? []).flatMap((id) => threadById.get(id) ?? []);
  const state: "sending" | "routing" | "asking" | "started" =
    workers.length > 0
      ? "started"
      : direct
        ? "sending"
        : !dispatcherId || !dispatcher || isBusy(dispatcher)
        ? dispatcherId
          ? "routing"
          : "sending"
        : "asking";
  const heading = {
    sending: direct ? "Starting…" : "Sending to the dispatcher…",
    routing: "The dispatcher is picking a project and model…",
    asking: "The dispatcher has a question before it starts",
    started: workers.length > 1 ? `Started ${workers.length} threads` : "Started",
  }[state];

  return (
    <section
      aria-label="Just dispatched"
      aria-live="polite"
      className="mt-4 overflow-hidden rounded-2xl border border-[var(--border-seam)] bg-[var(--surface-recessed-soft-solid)] motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1"
    >
      <header className="flex items-center gap-2 px-4 pb-2 pt-3 text-xs text-muted-foreground">
        {state === "started" ? (
          <Icon name="CircleCheck" className="size-3.5 text-[var(--success)]" />
        ) : state === "asking" ? (
          <Icon name="MessageSquare" className="size-3.5 text-[var(--attention)]" />
        ) : (
          <ThreadStatusGlyph indicator="runtime" size="compact" />
        )}
        <span className={cn("flex-1", state !== "started" && "text-foreground")}>{heading}</span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="cursor-pointer rounded-sm p-0.5 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <Icon name="X" className="size-3.5" />
        </button>
      </header>

      {state === "started" ? (
        <ul className="flex flex-col gap-2 px-2 pb-2">
          {workers.map((thread) => {
            const provider = providers.find((p) => p.id === thread.providerId);
            const branch = thread.environment?.branchName;
            return (
              <li key={thread.id}>
                <button
                  type="button"
                  onClick={() => onOpen(thread.id)}
                  className="group/card flex w-full cursor-pointer items-center gap-3.5 rounded-xl border border-[var(--border-seam)] bg-background px-4 py-3.5 text-left shadow-[0_1px_2px_rgb(0_0_0/0.08)] transition-colors duration-150 hover:border-[var(--input)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-recessed)]">
                    <ProviderIcon providerKind="agent" provider={provider ?? { id: thread.providerId }} aria-hidden className="size-4.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="min-w-0 truncate text-[15px] font-medium text-foreground">
                        <ThreadTitle threadId={thread.id} />
                      </span>
                      <ThreadStatusGlyph indicator={thread.indicator} size="compact" />
                    </span>
                    <span className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="shrink-0">{provider?.displayName ?? thread.providerId}</span>
                      <Icon name="Folder" className="ml-1.5 size-3.5 shrink-0" />
                      <span className="shrink-0">{projectName.get(thread.projectId) ?? "Project"}</span>
                      {branch ? (
                        <>
                          <Icon name="GitBranch" className="ml-1.5 size-3.5 shrink-0" />
                          <span className="min-w-0 truncate" title={branch}>
                            {branch}
                          </span>
                        </>
                      ) : null}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors duration-150 group-hover/card:bg-state-hover">
                    Open
                    <Icon name="workflow/arrow-right" className="size-3.5" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="flex items-start gap-3 px-4 pb-3.5">
          <p className="line-clamp-2 min-w-0 flex-1 border-l-2 border-[var(--border-seam)] pl-3 text-sm leading-6 text-muted-foreground">
            {sent.text}
          </p>
          {dispatcherId && dispatcher ? (
            <Button size="sm" variant={state === "asking" ? "default" : "secondary"} onClick={() => onOpen(dispatcherId)} className="shrink-0 gap-1">
              {state === "asking" ? "Answer" : "Watch"}
              <Icon name="workflow/arrow-right" className="size-3.5" />
            </Button>
          ) : null}
        </div>
      )}

      {state === "started" && dispatcherId ? (
        <footer className="border-t border-[var(--border-seam)] px-4 py-2 text-xs text-muted-foreground">
          Routed by the dispatcher.{" "}
          <button
            type="button"
            onClick={() => navigate.toThread(dispatcherId)}
            className="cursor-pointer underline decoration-dotted underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            See how it decided
          </button>
        </footer>
      ) : null}
    </section>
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
  dispatcherModel,
  projectName,
  projectOptions,
}: {
  dispatcherLabel: string | null;
  /** The dispatcher's own provider and model: where the model picker starts. */
  dispatcherModel: { providerId: string; model: string } | null;
  projectName: ReadonlyMap<string, string>;
  projectOptions: readonly { id: string; name: string }[];
  /** Starts a dispatcher (or the work itself, with a model override) and resolves to its thread id. */
  onDispatch: (input: DispatchInput) => Promise<string>;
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
  // Per visit, not remembered: a bypass shouldn't linger into the next task.
  const [projectId, setProjectId] = useState("");
  const [override, setOverride] = useState<NonNullable<DispatchInput["override"]> | null>(null);
  const [storedSent, setLastSent] = usePersistentState<LastSent | string | null>("last-dispatch", null);
  // Older versions stored just the id.
  const lastSent: LastSent | null =
    typeof storedSent === "string" ? { dispatcherId: storedSent, text: "" } : storedSent;
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    boxRef.current?.querySelector("textarea")?.focus();
  }, [focusRequest]);

  const canSend = text.trim().length > 0 && !sending && !voiceActive;
  const send = async () => {
    if (!canSend) return;
    const words = text.trim();
    setSending(true);
    setError(null);
    // Show the card at once; it fills in as the dispatcher starts and routes.
    const direct = !!override;
    setLastSent({ dispatcherId: null, text: words, direct });
    setText("");
    try {
      const threadId = await onDispatch({
        text: words,
        ...(projectId ? { projectId } : {}),
        ...(override ? { override } : {}),
      });
      setLastSent({ dispatcherId: threadId, text: words, direct });
    } catch (cause) {
      setLastSent(null);
      setText(words);
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-2xl px-8 pb-16 pt-[14vh] max-md:px-4 max-md:pt-4">
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">What needs doing?</h2>
        <p className="mt-2 max-w-[56ch] text-sm leading-6 text-muted-foreground">
          Describe it the way you would to a teammate. A dispatcher finds the right project and model, then starts
          the work. It lands in your inbox when it needs you. Already know the project? Pick it below; the dispatcher
          still chooses the model. Pick a model and the work starts directly, with no dispatcher.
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
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 pb-3 pt-2">
              <label className="flex items-center gap-1.5 pl-1 text-xs text-muted-foreground">
                <Icon name="Folder" className="size-3.5" />
                <span className="sr-only">Project</span>
                <select
                  value={projectId}
                  onChange={(event) => setProjectId(event.target.value)}
                  title={projectId ? "The dispatcher still picks the model" : undefined}
                  className="max-w-40 cursor-pointer rounded-md bg-transparent py-0.5 pr-1 text-xs text-foreground outline-none hover:bg-state-hover focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <option value="">{override ? "Personal" : "Let the dispatcher pick"}</option>
                  {projectOptions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              {override ? (
                <span className="flex items-center gap-1">
                  <ProviderModelPicker value={{ ...override, reasoningLevel: override.reasoningLevel ?? "" }} onChange={(next) => setOverride({ providerId: next.providerId, model: next.model, reasoningLevel: next.reasoningLevel || null })} />
                  <button
                    type="button"
                    onClick={() => setOverride(null)}
                    aria-label="Use the dispatcher instead"
                    title="Use the dispatcher instead"
                    className="cursor-pointer rounded-sm p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    <Icon name="X" className="size-3.5" />
                  </button>
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Icon name="workflow/send" className="size-3.5" />
                  Dispatcher
                  {dispatcherLabel ? <span className="opacity-80 max-sm:hidden">{dispatcherLabel}</span> : null}
                  <button
                    type="button"
                    disabled={!dispatcherModel}
                    onClick={() => dispatcherModel && setOverride({ ...dispatcherModel, reasoningLevel: null })}
                    title="Skip the dispatcher and start the work with a model you choose"
                    className="ml-1 cursor-pointer rounded-md px-1.5 py-0.5 text-foreground underline decoration-dotted underline-offset-2 hover:bg-state-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50"
                  >
                    Choose model
                  </button>
                </span>
              )}
              <span className="ml-auto hidden text-xs text-muted-foreground sm:inline">
                <kbd className="font-sans">↵</kbd> to send<span className="ml-3" /><kbd className="font-sans">⇧↵</kbd> new line
              </span>
              <Button type="submit" size="sm" disabled={!canSend} className="gap-1.5 rounded-lg">
                {sending ? "Sending…" : override ? "Start" : "Dispatch"}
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
            sent={lastSent}
            routes={routes}
            threadById={threadById}
            projectName={projectName}
            onOpen={onOpen}
            onDismiss={() => setLastSent(null)}
          />
        ) : null}

        <Recent
          routes={routes.filter((r) => r.dispatcherThreadId !== lastSent?.dispatcherId)}
          threadById={threadById}
          now={now}
          onOpen={onOpen}
          projectName={projectName}
        />
      </div>
    </div>
  );
}
