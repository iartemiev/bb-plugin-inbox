// The plugin's section in bb's Settings: the dispatcher's model, chosen with
// bb's own provider/model picker, and its instructions in a Markdown editor
// with a preview. Model changes save at once; instructions save when you say.
import { useCallback, useEffect, useState } from "react";
import {
  experimental_ProviderModelPicker as ProviderModelPicker,
  Markdown,
  useRealtime,
  useRpc,
} from "@get-bb/plugin-sdk/app";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { sidebarInbox, useSidebarInbox, type OpenIn } from "@/lib/sidebar-inbox";
import { CONFIG_CHANGED, type DispatcherConfig, type rpcContract } from "@/lib/contract";

function useDispatcherConfig() {
  const rpc = useRpc<typeof rpcContract>();
  const [state, setState] = useState<{ config: DispatcherConfig; defaultInstructions: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refetch = useCallback(() => {
    rpc.call("config", null).then(setState, (cause) => setError(String(cause)));
  }, [rpc]);
  useEffect(refetch, [refetch]);
  useRealtime(CONFIG_CHANGED, refetch);
  const save = useCallback(
    async (patch: Partial<DispatcherConfig>) => {
      setError(null);
      try {
        const { config } = await rpc.call("setConfig", patch);
        setState((s) => (s ? { ...s, config } : s));
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
        throw cause;
      }
    },
    [rpc],
  );
  return { state, error, save };
}

function Row({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <div className="min-w-0 max-w-md">
        <div className="text-sm font-medium">{title}</div>
        <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  );
}

function InstructionsEditor({
  saved,
  defaultInstructions,
  onSave,
}: {
  saved: string;
  defaultInstructions: string;
  onSave: (instructions: string) => Promise<void>;
}) {
  // An empty saved value means "the default"; show the default text so there's something to edit.
  const effective = saved.trim() ? saved : defaultInstructions;
  const [draft, setDraft] = useState(effective);
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  useEffect(() => setDraft(effective), [effective]);
  useEffect(() => {
    if (status !== "saved") return;
    const id = window.setTimeout(() => setStatus("idle"), 2000);
    return () => window.clearTimeout(id);
  }, [status]);

  const dirty = draft !== effective;
  const isDefault = draft.trim() === defaultInstructions.trim();
  const save = async () => {
    if (!dirty) return;
    setStatus("saving");
    try {
      // Saving the default text stores "" so future default updates reach you.
      await onSave(isDefault ? "" : draft);
      setStatus("saved");
    } catch {
      setStatus("idle");
    }
  };
  const words = draft.trim() ? draft.trim().split(/\s+/).length : 0;

  const tabClass = (active: boolean) =>
    cn(
      "cursor-pointer rounded-md px-2.5 py-1 text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
      active ? "bg-state-active font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
    );

  return (
    <div className="overflow-hidden rounded-xl border border-[var(--border-seam)] bg-background transition-colors duration-150 focus-within:border-[var(--input)]">
      <div className="flex items-center gap-1 border-b border-[var(--border-seam)] px-2 py-1.5">
        <button type="button" className={tabClass(tab === "edit")} aria-pressed={tab === "edit"} onClick={() => setTab("edit")}>
          Edit
        </button>
        <button type="button" className={tabClass(tab === "preview")} aria-pressed={tab === "preview"} onClick={() => setTab("preview")}>
          Preview
        </button>
        <span className="ml-auto flex items-center gap-1.5 pr-1 text-xs text-muted-foreground">
          {isDefault ? "Default" : "Customized"}
          <span className="ml-2 tabular-nums">{words} words</span>
        </span>
      </div>

      {tab === "edit" ? (
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === "s") {
              event.preventDefault();
              void save();
            }
          }}
          spellCheck
          aria-label="Dispatcher instructions"
          className="block field-sizing-content min-h-80 max-h-[65vh] w-full resize-none bg-transparent px-4 py-3.5 font-mono text-[12.5px] leading-[1.7] outline-none"
        />
      ) : (
        <div className="max-h-[65vh] min-h-80 overflow-y-auto px-5 py-4 text-sm">
          <Markdown content={draft} />
        </div>
      )}

      <div className="flex items-center gap-2 border-t border-[var(--border-seam)] px-3 py-2">
        <Button
          variant="ghost"
          size="sm"
          disabled={isDefault}
          onClick={() => setDraft(defaultInstructions)}
          className="gap-1.5 text-muted-foreground"
        >
          Reset to default
        </Button>
        <span aria-live="polite" className="ml-auto text-xs text-muted-foreground">
          {status === "saved" ? (
            <span className="inline-flex items-center gap-1 text-[var(--success)]">
              <Icon name="Check" className="size-3.5" />
              Saved
            </span>
          ) : dirty ? (
            "Unsaved changes (⌘S)"
          ) : null}
        </span>
        <Button variant="ghost" size="sm" disabled={!dirty || status === "saving"} onClick={() => setDraft(effective)}>
          Discard
        </Button>
        <Button size="sm" disabled={!dirty || status === "saving"} onClick={() => void save()}>
          {status === "saving" ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}

export function DispatcherSettings() {
  const { state, error, save } = useDispatcherConfig();
  if (!state) {
    return <p className="text-sm text-muted-foreground">{error ?? "Loading…"}</p>;
  }
  const { config, defaultInstructions } = state;

  return (
    <div className="flex flex-col gap-6">
      <Row
        title="Model"
        description="The dispatcher reads your request, picks a project and model, and starts the work. A cheap, fast model works well."
      >
        <ProviderModelPicker
          align="end"
          value={{
            providerId: config.providerId,
            model: config.model,
            reasoningLevel: config.reasoningLevel ?? "",
          }}
          onChange={(next) =>
            void save({ providerId: next.providerId, model: next.model, reasoningLevel: next.reasoningLevel || null }).catch(
              () => {},
            )
          }
        />
      </Row>

      <div>
        <div className="mb-2.5">
          <div className="text-sm font-medium">Instructions</div>
          <p className="mt-0.5 max-w-2xl text-xs leading-5 text-muted-foreground">
            What the dispatcher is told on every run, in Markdown. Add your preferences here, such as which models you
            favor for which kind of work.
          </p>
        </div>
        <InstructionsEditor
          saved={config.instructions}
          defaultInstructions={defaultInstructions}
          onSave={(instructions) => save({ instructions })}
        />
      </div>
      {error ? <p className="text-xs text-[var(--destructive-text)]">{error}</p> : null}
    </div>
  );
}

const OPEN_IN: ReadonlyArray<{ id: OpenIn; label: string }> = [
  { id: "workflow", label: "Workflow" },
  { id: "native", label: "bb thread view" },
];

/** Settings for the sidebar inbox experiment. Saved on this device. */
export function SidebarInboxSettings() {
  const { openIn } = useSidebarInbox();
  return (
    <Row
      title="Open threads in"
      description="Where a row in the sidebar inbox opens its thread: the Workflow page, with its header and PRs, or bb's own thread view. Saved on this device."
    >
      <div role="radiogroup" aria-label="Open threads in" className="flex rounded-lg bg-[var(--surface-recessed)] p-0.5">
        {OPEN_IN.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={openIn === option.id}
            onClick={() => sidebarInbox.setOpenIn(option.id)}
            className={cn(
              "cursor-pointer rounded-md px-3 py-1 text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
              openIn === option.id ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </Row>
  );
}
