// Sorts inbox items into workstreams. A workstream is one of bb's own thread
// sections; a root thread is in one when its `sectionId` names it. Pure, like
// buildInbox, so the rules live in one place:
//
// - Items are the inbox's root items that aren't archived or still being
//   dispatched (those keep their own strip). Threads in no workstream are
//   listed only while they want something: done ones stay in the status layout.
// - A workstream lists its items by what they need: Needs you, then In
//   progress, then Done, newest first within each.
// - "Settled": it had work and every item left is done or archived. The inbox
//   offers to close a settled workstream; only you close one.
// - Closed: you closed it, and nothing new has come in since. Like done, a new
//   thread or a new reply in it brings it back, so a closed workstream can't
//   hide new work.
import type { PluginSidebarSection } from "@get-bb/plugin-sdk/app";
import type { ClosedMap, SectionNote, SectionNotes } from "./contract";
import type { Group, InboxItem } from "./inbox";

export interface Workstream {
  section: PluginSidebarSection;
  items: InboxItem[];
  needsYou: number;
  inProgress: number;
  settled: boolean;
  /** A short muted note another plugin attached to this workstream's heading. */
  note?: SectionNote;
}

export interface Workstreams {
  open: Workstream[];
  closed: Workstream[];
  /** Items in no workstream that still want something (done ones stay in the status layout). */
  loose: InboxItem[];
}

const ORDER: Record<Group, number> = { dispatching: 0, "needs-you": 1, "in-progress": 2, done: 3, archived: 4 };

export function buildWorkstreams(
  items: readonly InboxItem[],
  sections: readonly PluginSidebarSection[],
  closedAt: Readonly<ClosedMap>,
  notes: Readonly<SectionNotes>,
): Workstreams {
  const known = new Set(sections.map((s) => s.id));
  const bySection = new Map<string, InboxItem[]>();
  const archivedIn = new Set<string>();
  const loose: InboxItem[] = [];
  for (const item of items) {
    const sectionId = item.thread.sectionId;
    const home = sectionId && known.has(sectionId) ? sectionId : null;
    if (item.group === "dispatching") continue;
    if (item.group === "archived") {
      if (home) archivedIn.add(home);
      continue;
    }
    if (!home) {
      if (item.group !== "done") loose.push(item);
      continue;
    }
    bySection.set(home, [...(bySection.get(home) ?? []), item]);
  }

  const open: Workstream[] = [];
  const closed: Workstream[] = [];
  for (const section of sections) {
    const list = (bySection.get(section.id) ?? []).sort(
      (a, b) => ORDER[a.group] - ORDER[b.group] || b.sortAt - a.sortAt,
    );
    const workstream: Workstream = {
      section,
      items: list,
      needsYou: list.filter((i) => i.group === "needs-you").length,
      inProgress: list.filter((i) => i.group === "in-progress").length,
      settled: (list.length > 0 || archivedIn.has(section.id)) && list.every((i) => i.group === "done"),
      ...(notes[section.id] ? { note: notes[section.id] } : {}),
    };
    const at = closedAt[section.id] ?? 0;
    const newSinceClose = list.some((i) => i.thread.createdAt > at || i.thread.latestAttentionAt > at);
    if (at > 0 && !newSinceClose) closed.push(workstream);
    else open.push(workstream);
  }
  // What needs you first, then what's moving, then the most recently touched.
  const latest = (w: Workstream) => Math.max(w.section.updatedAt, ...w.items.map((i) => i.sortAt));
  open.sort((a, b) => b.needsYou - a.needsYou || b.inProgress - a.inProgress || latest(b) - latest(a));
  closed.sort((a, b) => (closedAt[b.section.id] ?? 0) - (closedAt[a.section.id] ?? 0));
  loose.sort((a, b) => ORDER[a.group] - ORDER[b.group] || b.sortAt - a.sortAt);
  return { open, closed, loose };
}
