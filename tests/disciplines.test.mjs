import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ownerFor } from "../scripts/skill-contract.mjs";

test("step names match the WebUI step ids for the same skill", () => {
  const types = readFileSync(new URL("../webui/src/lib/types.ts", import.meta.url), "utf-8");
  const webui = [...types.matchAll(/\{ id: "([^"]+)",[^}]*skill: "(mc-[^"]+)"/g)].map(([, id, skill]) => ({ id, skill }));
  assert.ok(webui.length >= 20, "WORKFLOW_STEPS not found");
  const mismatched = webui
    .filter(({ id, skill }) => ownerFor(id === "content" ? "content/example.md" : id + ".md") !== skill)
    .map(({ id, skill }) => `${skill} has no output with step "${id}"`);
  assert.deepEqual(mismatched, []);
});
