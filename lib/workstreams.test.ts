import { test } from "node:test";
import assert from "node:assert/strict";
import { renamedLabel } from "./workstreams.ts";

test("renamedLabel saves a trimmed new label, and nothing for empty or unchanged input", () => {
  assert.equal(renamedLabel("Verse", "  Verse 2 "), "Verse 2");
  assert.equal(renamedLabel("Verse", "   "), null);
  assert.equal(renamedLabel("Verse", " Verse "), null);
});
