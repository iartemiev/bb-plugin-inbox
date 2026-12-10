import type { SectionNote } from "./contract";
import type { InboxItem } from "./inbox";
import type { Workstream, Workstreams } from "./workstreams";

export type Column = "needs-you" | "working" | "done";
export interface BoardCard {
  /** section id, or "workflow:loose" for threads in no workstream. */
  id: string;
  name: string;
  note?: SectionNote;
  items: InboxItem[];
  needsYou: number;
  inProgress: number;
  /** The workstream, for Close; null for the "No workstream" card. */
  workstream: Workstream | null;
}

/** The loose pile is not a real bb section, so it needs an id of its own. */
export const LOOSE_CARD = "workflow:loose";

const columnOf = (needsYou: number, inProgress: number): Column =>
  needsYou > 0 ? "needs-you" : inProgress > 0 ? "working" : "done";

export function boardColumns(workstreams: Workstreams): Record<Column, BoardCard[]> {
  const columns: Record<Column, BoardCard[]> = { "needs-you": [], working: [], done: [] };
  for (const w of workstreams.open) {
    columns[columnOf(w.needsYou, w.inProgress)].push({
      id: w.section.id,
      name: w.section.name,
      ...(w.note ? { note: w.note } : {}),
      items: w.items,
      needsYou: w.needsYou,
      inProgress: w.inProgress,
      workstream: w,
    });
  }
  if (workstreams.loose.length > 0) {
    const needsYou = workstreams.loose.filter((i) => i.group === "needs-you").length;
    const inProgress = workstreams.loose.filter((i) => i.group === "in-progress").length;
    columns[columnOf(needsYou, inProgress)].push({
      id: LOOSE_CARD,
      name: "No workstream",
      items: workstreams.loose,
      needsYou,
      inProgress,
      workstream: null,
    });
  }
  return columns;
}
