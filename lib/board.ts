import type { SectionNote } from "./contract";
import type { InboxItem } from "./inbox";
import { statusOf, type Status, type Workstream, type Workstreams } from "./workstreams.ts";

export type Column = Status;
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

export function boardColumns(workstreams: Workstreams): Record<Column, BoardCard[]> {
  const columns: Record<Column, BoardCard[]> = { "needs-you": [], "in-progress": [], done: [] };
  for (const w of workstreams.open) {
    columns[statusOf(w.needsYou, w.inProgress)].push({
      id: w.section.id,
      name: w.section.name,
      ...(w.note ? { note: w.note } : {}),
      items: w.items,
      needsYou: w.needsYou,
      inProgress: w.inProgress,
      workstream: w,
    });
  }
  // Done threads in no workstream stay off the board: nothing there to track.
  const loose = workstreams.loose.filter((i) => i.group !== "done");
  if (loose.length > 0) {
    const needsYou = loose.filter((i) => i.group === "needs-you").length;
    const inProgress = loose.filter((i) => i.group === "in-progress").length;
    columns[statusOf(needsYou, inProgress)].push({
      id: LOOSE_CARD,
      name: "No workstream",
      items: loose,
      needsYou,
      inProgress,
      workstream: null,
    });
  }
  return columns;
}
