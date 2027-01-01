#!/usr/bin/env bash
# Build a relocatable release skill from a checkout; only public runtime files ship.
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
skill="$1"
stage="$2/$skill"
[[ "$skill" =~ ^mc-[a-z0-9-]+$ && -f "$repo/skills/$skill/SKILL.md" && ! -e "$stage" ]]
mkdir -p "$stage/scripts" "$stage/memory/default"
node "$repo/scripts/stage-skills.mjs" package "$stage" "$skill"
# The archive carries its runtime beside this entry. A checkout shares it across skills.
echo 'import "./scripts/skill-entry.mjs";' > "$stage/contract.mjs"
while IFS= read -r -d '' rel; do
  if [[ -f "$repo/$rel" ]]; then
    mkdir -p "$stage/$(dirname "$rel")"
    cp "$repo/$rel" "$stage/$rel"
  fi
done < <(git -C "$repo" ls-files --cached --others --exclude-standard -z -- 'scripts/*.mjs')
mkdir -p "$stage/scripts/review-data"
cp "$repo/skills/mc-review/data/"{compliance-cn,sensitive-categories}.json "$stage/scripts/review-data/"
cp "$repo/LICENSE" "$stage/LICENSE"
cp "$repo/memory/brand-memory.seed.md" "$stage/memory/"
cp "$repo/memory/default/profile.seed.md" "$stage/memory/default/"
