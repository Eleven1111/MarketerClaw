// Preserve the public CLI and its JSON-compatible result while validating the shared registry.
import { isMain } from "./is-main.mjs";
import { SKILLS, ownerFor } from "./skill-contract.mjs";

export function checkOutputMap() {
  const reverse = {};
  const dispatch = {};
  const conflicts = [];
  for (const [skill, { files }] of Object.entries(SKILLS)) {
    if (skill !== "mc-cmo") dispatch[skill] = skill === "mc-memory" ? "brand-memory.md" : files.join(" / ");
    for (const file of files) {
      if (Object.hasOwn(reverse, file) || ownerFor(file) !== skill) conflicts.push(`${file}: conflicting owner ${skill}`);
      reverse[file] = skill;
    }
  }
  return { ok: conflicts.length === 0, conflicts, reverse, dispatch };
}

if (isMain(import.meta.url)) {
  const result = checkOutputMap();
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}
