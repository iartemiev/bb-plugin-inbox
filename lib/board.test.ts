import { test } from "node:test";
import assert from "node:assert/strict";
import { boardColumns, LOOSE_CARD } from "./board.ts";
import type { InboxItem } from "./inbox.ts";
import type { Workstream, Workstreams } from "./workstreams.ts";

const item = (group: InboxItem["group"]): InboxItem => ({ group } as unknown as InboxItem);

const workstream = (id: string, items: InboxItem[]): Workstream =>
  ({
    section: { id, name: id },
    items,
    needsYou: items.filter((i) => i.group === "needs-you").length,
    inProgress: items.filter((i) => i.group === "in-progress").length,
    settled: false,
  }) as unknown as Workstream;

const ws = (open: Workstream[], loose: InboxItem[] = [], closed: Workstream[] = []): Workstreams =>
  ({ open, closed, loose });

test("a card lands by its counts, and closed workstreams are absent", () => {
  const mixed = workstream("mixed", [item("needs-you"), item("in-progress")]);
  const working = workstream("working", [item("in-progress")]);
  const done = workstream("done", [item("done")]);
  const closed = workstream("closed", [item("needs-you")]);
  const cols = boardColumns(ws([mixed, working, done], [], [closed]));

  assert.deepEqual(cols["needs-you"].map((c) => c.id), ["mixed"]);
  assert.deepEqual(cols.working.map((c) => c.id), ["working"]);
  assert.deepEqual(cols.done.map((c) => c.id), ["done"]);
  assert.equal(Object.values(cols).flat().some((c) => c.id === "closed"), false);
});

test("the loose card is placed by the same rule, after the workstreams, keeping order", () => {
  const a = workstream("a", [item("in-progress")]);
  const b = workstream("b", [item("in-progress")]);
  const cols = boardColumns(ws([a, b], [item("in-progress")]));

  assert.deepEqual(cols.working.map((c) => c.id), ["a", "b", LOOSE_CARD]);

  const loose = cols.working.at(-1)!;
  assert.equal(loose.name, "No workstream");
  assert.equal(loose.workstream, null);
  assert.equal(loose.needsYou, 0);
  assert.equal(loose.inProgress, 1);

  assert.deepEqual(boardColumns(ws([a, b], [item("needs-you")]))["needs-you"].map((c) => c.id), [LOOSE_CARD]);
  assert.deepEqual(boardColumns(ws([a, b], [item("done")])).done.map((c) => c.id), [LOOSE_CARD]);
  assert.deepEqual(boardColumns(ws([a, b])).working.map((c) => c.id), ["a", "b"]);
});
