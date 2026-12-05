// Parse module requests without executing the CLI, including re-exports and multiline imports.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { dirname, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { SourceTextModule } from "node:vm";

const root = fileURLToPath(new URL("../", import.meta.url));
const tracked = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "scripts/*.mjs"], {
  cwd: root, encoding: "utf8",
}).split("\0").filter(Boolean);
const files = new Set(tracked.filter(path => existsSync(resolve(root, path))));
for (const path of files) {
  const module = new SourceTextModule(readFileSync(resolve(root, path), "utf8"));
  const requests = module.moduleRequests?.map(request => request.specifier) ?? module.dependencySpecifiers;
  for (const specifier of requests) {
    if (isBuiltin(specifier)) continue;
    const target = relative(root, resolve(root, dirname(path), specifier));
    if (!specifier.startsWith("./") || !files.has(target)) {
      throw new Error(`${path} imports ${specifier} outside the shipped CLI modules`);
    }
  }
}
console.log(`Checked static imports in ${files.size} public CLI modules.`);
