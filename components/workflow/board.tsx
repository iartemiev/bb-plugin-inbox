// The Board page: the inbox as a kanban board. Three columns — Needs you,
// Working, Done — each holding one card per workstream (plus a "No workstream"
// card). A card lists its threads; clicking one opens it in the Workflow page.
// Reuses the inbox's own tiles, rollup and close control so the two views read
// the same.
import { ThreadTitle, useBbNavigate } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { boardColumns, type Column } from "@/lib/board";
import { useInbox } from "@/lib/use-workflow";
import { CloseWorkstream, Rollup, Tile } from "@/components/workflow/inbox";

const PANEL_PATH = "workflow";

/** The board's columns, in order, with the line each shows while empty. */
const COLUMNS: ReadonlyArray<{ id: Column; title: string; empty: string }> = [
  { id: "needs-you", title: "Needs you", empty: "Nothing needs you." },
  { id: "working", title: "Working", empty: "Nothing running." },
  { id: "done", title: "Done", empty: "Nothing settled yet." },
];

export function BoardPage() {
  const navigate = useBbNavigate();
  const { workstreams, setClosed, loading } = useInbox();
  const columns = boardColumns(workstreams);
  const allEmpty = COLUMNS.every((column) => columns[column.id].length === 0);

  return (
    <div className="h-full overflow-y-auto bg-[var(--surface-recessed-soft-solid)] p-4 md:p-5">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {COLUMNS.map((column) => {
          const cards = columns[column.id];
          return (
            <section key={column.id} aria-label={column.title} className="flex min-w-0 flex-col gap-2">
              <h2 className="flex items-center gap-1.5 px-1 text-xs font-medium text-muted-foreground">
                <span className="truncate">{column.title}</span>
                {cards.length > 0 ? <span className="tabular-nums text-muted-foreground/70">{cards.length}</span> : null}
              </h2>
              {cards.length === 0 ? (
                <p className="px-1 text-xs text-muted-foreground/80">
                  {allEmpty && loading ? "Loading…" : column.empty}
                </p>
              ) : (
                cards.map((card) => {
                  const workstream = card.workstream;
                  return (
                    <article
                      key={card.id}
                      className="rounded-xl border border-[var(--border-seam)] p-2.5"
                    >
                      <header className="flex items-center gap-1.5">
                        <Icon name="Layers" className="size-3.5 shrink-0 text-muted-foreground/70" />
                        <span className="min-w-0 truncate text-[13px] font-medium">{card.name}</span>
                        {card.note ? (
                          <span
                            className={cn(
                              "min-w-0 truncate text-xs font-normal",
                              card.note.attention
                                ? "text-[var(--destructive-text)]"
                                : "text-muted-foreground/70",
                            )}
                          >
                            {card.note.text}
                          </span>
                        ) : null}
                        <span className="ml-auto flex shrink-0 items-center gap-1.5">
                          <Rollup needsYou={card.needsYou} inProgress={card.inProgress} />
                          {workstream?.settled ? (
                            <CloseWorkstream
                              workstream={workstream}
                              onClose={() => void setClosed(workstream.section.id, true)}
                            />
                          ) : null}
                        </span>
                      </header>
                      {card.items.length === 0 ? (
                        <div className="mt-1.5 px-1">
                          <p className="text-xs text-muted-foreground/80">No open threads.</p>
                        </div>
                      ) : (
                        <div className="mt-1.5 flex flex-col gap-0.5">
                          {card.items.map((item) => (
                            <button
                              key={item.thread.id}
                              type="button"
                              onClick={() => navigate.toPluginPanel(PANEL_PATH, { subPath: item.thread.id })}
                              className={cn(
                                "flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1.5 text-left text-[13px] transition-colors duration-150 hover:bg-state-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                                item.group === "done" ? "text-muted-foreground" : "text-foreground",
                              )}
                            >
                              <Tile item={item} compact />
                              <span className="min-w-0 flex-1 truncate">
                                <ThreadTitle threadId={item.thread.id} />
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
