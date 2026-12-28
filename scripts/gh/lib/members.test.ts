import assert from "node:assert/strict";
import { test } from "node:test";
import type { Member } from "./hop.ts";
import { freeWait } from "./members.ts";

test("a free session waits until its STATUS ends, or for a shorter timeout", () => {
  const free: Member = { slug: "a", stance: "available", at: 0, hive: "hive:deploy", until: "1970-01-01T01:00Z" };
  assert.deepEqual(freeWait(free, true, 0, 600), { sec: 3000, ends: true }, "with no timeout");
  assert.deepEqual(freeWait(free, true, 60, 600), { sec: 60, ends: false }, "a shorter timeout");
  assert.deepEqual(freeWait(free, true, 9000, 600), { sec: 3000, ends: true }, "a longer timeout");
  assert.deepEqual(freeWait(free, true, 0, 3601), { sec: 1, ends: true }, "a STATUS that ended meanwhile never means a wait without end");
  assert.deepEqual(freeWait(free, false, 0, 600), { sec: 0, ends: false }, "with threads to watch the end of the STATUS ends nothing");
  assert.deepEqual(freeWait(null, false, 60, 600), { sec: 60, ends: false }, "nor with no STATUS");
});
