// The workstream view: one workstream's threads, grouped by what they need. It
// is the right pane of the Workflow page while a workstream row is open: a
// header naming the workstream (with its note, rollup and close control), then
// the inbox's own status sections listing only this workstream's threads.
// Reuses the inbox's sections, rows and controls so the two read the same.
import type { JSX } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { Group, InboxItem } from "@/lib/inbox";
import { threadRows, type Status, type Workstream } from "@/lib/workstreams";
import { CloseWorkstream, GROUPS, InboxRows, Rollup, Section, useProviderById } from "./inbox";

export function WorkstreamView(props: {
  /** The workstream, or null when the section id is unknown (deleted). */
  workstream: Workstream | null;
  /** True when you closed it: header offers Reopen instead of Close. */
  closed: boolean;
  loading: boolean;
  now: number;
  projectName: ReadonlyMap<string, string>;
  collapsedGroups: readonly Group[];
  onToggleGroup: (group: Group) => void;
  inboxHidden: boolean;
  onShowInbox: () => void;
  onSelect: (threadId: string) => void;       // open a thread
  onSetDone: (item: InboxItem, done: boolean) => void;
  onSetClosed: (sectionId: string, closed: boolean) => void;
  /** Back to the inbox (the link in the unknown-workstream message). */
  onInbox: () => void;
  /** Leave the view (the X). */
  onClose: () => void;
  /** On phones: back to the inbox list. Switches to the compact header. */
  onBack?: () => void;
}): JSX.Element {
  const {
    workstream,
    closed,
    loading,
    now,
    projectName,
    collapsedGroups,
    onToggleGroup,
    inboxHidden,
    onShowInbox,
    onSelect,
    onSetDone,
    onSetClosed,
    onInbox,
    onClose,
    onBack,
  } = props;
  // Called once, before any early return.
  const providerById = useProviderById();

  if (!workstream) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        {loading ? (
          <p className="p-6 text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="text-sm text-muted-foreground">This workstream doesn't exist any more.</p>
            <Button variant="ghost" size="sm" onClick={onInbox}>
              Back to the inbox
            </Button>
          </div>
        )}
      </div>
    );
  }

  const id = workstream.section.id;
  const note = workstream.note;
  const hasCounts = workstream.needsYou + workstream.inProgress > 0;

  // Reopen when you closed it; otherwise offer to close a settled workstream.
  const stateAction = closed ? (
    <Button variant="ghost" size="sm" onClick={() => onSetClosed(id, false)}>
      Reopen
    </Button>
  ) : workstream.settled ? (
    <CloseWorkstream workstream={workstream} onClose={() => onSetClosed(id, true)} />
  ) : null;

  // The workstream's own threads, by what they need. A closed workstream still
  // lists its threads; only its header changes.
  const body = (
    <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--surface-recessed-soft-solid)] pb-6">
      {workstream.items.length === 0 ? (
        <p className="px-5 py-4 text-sm text-muted-foreground">No open threads.</p>
      ) : (
        GROUPS.slice(0, 3).map((group) => {
          const list = workstream.items.filter((i) => i.group === group.id);
          if (list.length === 0) return null;
          return (
            <Section
              key={group.id}
              title={group.title}
              count={list.length}
              collapsed={collapsedGroups.includes(group.id)}
              onToggle={() => onToggleGroup(group.id)}
            >
              <InboxRows
                rows={threadRows(list)}
                label={group.title}
                status={group.id as Status}
                selectedId={null}
                now={now}
                projectName={projectName}
                providerById={providerById}
                onSelect={onSelect}
                onOpenWorkstream={() => {}}
                onSetDone={onSetDone}
              />
            </Section>
          );
        })
      )}
    </div>
  );

  // Phones: one thin row (back, the name, the state control), the note and
  // rollup on a second line under it.
  if (onBack) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <header className="border-b border-[var(--border-seam)] px-1.5 py-1">
          <div className="flex items-center">
            <Button
              variant="ghost"
              size="sm"
              onClick={onBack}
              aria-label="Back to inbox"
              className="size-9 shrink-0 px-0"
            >
              <Icon name="ChevronLeft" className="size-5" />
            </Button>
            <span className="min-w-0 flex-1 truncate px-1 text-[15px] font-semibold leading-5 tracking-tight">
              {workstream.section.name}
            </span>
            {stateAction ? <span className="flex shrink-0 items-center gap-1.5 pr-1">{stateAction}</span> : null}
          </div>
          {note || hasCounts ? (
            <div className="flex items-center gap-2 px-3 pb-2">
              {note ? (
                <p
                  className={cn(
                    "truncate text-xs",
                    note.attention ? "text-[var(--destructive-text)]" : "text-muted-foreground/70",
                  )}
                >
                  {note.text}
                </p>
              ) : null}
              <Rollup needsYou={workstream.needsYou} inProgress={workstream.inProgress} />
            </div>
          ) : null}
        </header>
        {body}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="border-b border-[var(--border-seam)] px-6 pb-3.5 pt-4">
        {/* The name and its controls share a row while there's room; the controls wrap below a narrow name. */}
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
            <div className="flex items-start gap-2.5">
              <Icon name="Layers" className="mt-1.5 size-4 shrink-0 text-muted-foreground" />
              <h2 className="line-clamp-2 min-w-0 break-words text-lg font-semibold leading-7 tracking-tight">
                {workstream.section.name}
              </h2>
            </div>
            {note || hasCounts ? (
              <div className="mt-0.5 flex items-center gap-2 pl-6">
                {note ? (
                  <p
                    className={cn(
                      "truncate text-xs",
                      note.attention ? "text-[var(--destructive-text)]" : "text-muted-foreground/70",
                    )}
                  >
                    {note.text}
                  </p>
                ) : null}
                <Rollup needsYou={workstream.needsYou} inProgress={workstream.inProgress} />
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {stateAction}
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
      </header>
      {body}
    </div>
  );
}
