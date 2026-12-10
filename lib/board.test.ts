import { test } from "node:test";
import assert from "node:assert/strict";
import { boardColumns, LOOSE_CARD } from "./board.ts";
import type { InboxItem } from "./inbox.ts";
import { statusSections, workstreamRowKey, type Workstream, type Workstreams } from "./workstreams.ts";

const item = (group: InboxItem["group"], sortAt = 0): InboxItem => ({ group, sortAt }) as unknown as InboxItem;

const workstream = (id: string, items: InboxItem[], latestAt = 0): Workstream =>
  ({
    section: { id, name: id },
    items,
    latestAt,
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
  assert.deepEqual(cols["in-progress"].map((c) => c.id), ["working"]);
  assert.deepEqual(cols.done.map((c) => c.id), ["done"]);
  assert.equal(Object.values(cols).flat().some((c) => c.id === "closed"), false);
});

test("the loose card is placed by the same rule, after the workstreams, keeping order; done loose threads make no card", () => {
  const a = workstream("a", [item("in-progress")]);
  const b = workstream("b", [item("in-progress")]);
  const cols = boardColumns(ws([a, b], [item("in-progress")]));

  assert.deepEqual(cols["in-progress"].map((c) => c.id), ["a", "b", LOOSE_CARD]);

  const loose = cols["in-progress"].at(-1)!;
  assert.equal(loose.name, "No workstream");
  assert.equal(loose.workstream, null);
  assert.equal(loose.needsYou, 0);
  assert.equal(loose.inProgress, 1);

  assert.deepEqual(boardColumns(ws([a, b], [item("needs-you")]))["needs-you"].map((c) => c.id), [LOOSE_CARD]);
  assert.deepEqual(boardColumns(ws([a, b], [item("done")])).done.map((c) => c.id), []);
  assert.deepEqual(boardColumns(ws([a, b]))["in-progress"].map((c) => c.id), ["a", "b"]);
});

test("the inbox places a workstream row by the board's rule, and loose threads by their own status, newest first", () => {
  const mixed = workstream("mixed", [item("needs-you"), item("in-progress")], 5);
  const working = workstream("working", [item("in-progress")], 9);
  const done = workstream("done", [item("done")], 1);
  const looseNeeds = item("needs-you", 7);
  const looseDone = item("done", 3);
  const sections = statusSections([mixed, working, done], [looseNeeds, looseDone]);

  assert.deepEqual(sections["needs-you"], [
    { kind: "thread", item: looseNeeds },
    { kind: "workstream", workstream: mixed },
  ]);
  assert.deepEqual(sections["in-progress"], [{ kind: "workstream", workstream: working }]);
  assert.deepEqual(sections.done, [
    { kind: "thread", item: looseDone },
    { kind: "workstream", workstream: done },
  ]);
});

test("a workstream with one thread opens that thread, otherwise its view", () => {
  const one = { ...item("needs-you"), thread: { id: "thr_1" } } as unknown as InboxItem;
  assert.equal(workstreamRowKey(workstream("sec_a", [one])), "thr_1");
  assert.equal(workstreamRowKey(workstream("sec_b", [one, item("done")])), "ws/sec_b");
});
