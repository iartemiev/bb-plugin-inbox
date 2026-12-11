import { test } from "node:test";
import assert from "node:assert/strict";
import { pagePath, parsePage, viewKey } from "./view.ts";

test("a workstream's column and its main view share one sub-path", () => {
  assert.deepEqual(parsePage("thr_1"), { view: { kind: "thread", threadId: "thr_1" }, workstreamId: null });
  assert.deepEqual(parsePage("ws/sec_a/thr_1"), { view: { kind: "thread", threadId: "thr_1" }, workstreamId: "sec_a" });
  assert.deepEqual(parsePage("ws/sec_a"), { view: { kind: "compose" }, workstreamId: "sec_a" });
  assert.deepEqual(parsePage("ws/sec_a/new"), { view: { kind: "compose" }, workstreamId: "sec_a" });
  assert.deepEqual(parsePage("ws"), { view: { kind: "none" }, workstreamId: null });

  for (const path of ["thr_1", "new", "ws/sec_a", "ws/sec_a/thr_1"]) {
    const { view, workstreamId } = parsePage(path);
    assert.equal(pagePath(workstreamId, viewKey(view)), path);
  }
});
