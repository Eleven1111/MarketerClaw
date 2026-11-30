import { test } from "node:test";
import assert from "node:assert/strict";
import { checkOutputMap } from "../scripts/check-output-map.mjs";

test("mc-review reverse-map is consistent with mc-cmo routing table", () => {
  const { ok, conflicts } = checkOutputMap();
  assert.equal(ok, true, "drift detected:\n" + conflicts.join("\n"));
});

test("cmo routing table exposes all 24 non-cmo skill routes (25 total skills)", () => {
  const { dispatch } = checkOutputMap();
  assert.equal(
    Object.keys(dispatch).length,
    24,
    "routing rows drift: " + Object.keys(dispatch).sort().join(" "),
  );
});
