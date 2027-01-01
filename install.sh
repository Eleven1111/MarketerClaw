#!/usr/bin/env bash
# MarketerClaw installer  v3.0
# Usage:
#   ./install.sh               → installs to ~/.openclaw/skills/ + ~/.openclaw/scripts/
#   ./install.sh --gemini      → installs to ~/.gemini/skills/   + ~/.gemini/scripts/   (Antigravity / Gemini)
#   ./install.sh --claude      → installs to ~/.claude/skills/   + ~/.claude/scripts/   (Claude Code)
#   ./install.sh --codex       → installs to ~/.codex/skills/    + ~/.codex/scripts/    (Codex)
#   ./install.sh --hermes      → installs to ~/.hermes/skills/   + ~/.hermes/scripts/   (Hermes Agent)
#   ./install.sh /path/to/ws   → installs to /path/to/ws/skills/ + /path/to/ws/scripts/
#   ./install.sh --local       → installs to ./skills/ + ./scripts/ + ./memory/ seeds (current workspace)
#   ./install.sh --force ...   → back up conflicting/edited skills and upgrade cleanly
#
# Works both from a checkout (./install.sh) and piped (curl … | bash). When
# piped there is no script file on disk, so the source is downloaded from
# MC_TARBALL_URL (default: main branch tarball on GitHub).

set -euo pipefail

MC_TARBALL_URL="${MC_TARBALL_URL:-https://codeload.github.com/Eleven1111/MarketerClaw/tar.gz/refs/heads/main}"

# Resolve source: a real checkout next to this script, or a fresh download.
SCRIPT_PATH="${BASH_SOURCE[0]:-}"
REPO_DIR=""
if [[ -n "$SCRIPT_PATH" && -f "$SCRIPT_PATH" ]]; then
  candidate="$(cd "$(dirname "$SCRIPT_PATH")" && pwd)"
  if [[ -f "$candidate/skills/mc-cmo/SKILL.md" && -d "$candidate/scripts" ]]; then
    REPO_DIR="$candidate"
  fi
fi

if [[ -z "$REPO_DIR" ]]; then
  if ! command -v curl &>/dev/null || ! command -v tar &>/dev/null; then
    echo "  ✖ curl and tar are required to download MarketerClaw" >&2
    exit 1
  fi
  DOWNLOAD_DIR="$(mktemp -d)"
  trap 'rm -rf "$DOWNLOAD_DIR"' EXIT
  echo "  ⬇  Downloading MarketerClaw from $MC_TARBALL_URL"
  if ! curl -fsSL "$MC_TARBALL_URL" | tar -xz -C "$DOWNLOAD_DIR" --strip-components=1; then
    echo "  ✖ Download failed: $MC_TARBALL_URL" >&2
    exit 1
  fi
  if [[ ! -f "$DOWNLOAD_DIR/skills/mc-cmo/SKILL.md" ]]; then
    echo "  ✖ Downloaded archive does not look like MarketerClaw (skills/mc-cmo missing)" >&2
    exit 1
  fi
  REPO_DIR="$DOWNLOAD_DIR"
fi

SKILLS_SRC="$REPO_DIR/skills"
SCRIPTS_SRC="$REPO_DIR/scripts"

# Resolve optional --force flag and target
FORCE=""
POSITIONAL=()
for arg in "$@"; do
  if [[ "$arg" == "--force" ]]; then
    FORCE="--force"
  else
    POSITIONAL+=("$arg")
  fi
done
set -- "${POSITIONAL[@]+"${POSITIONAL[@]}"}"

case "${1:-}" in
  --local)  BASE_DIR="$(pwd)" ;;
  --gemini) BASE_DIR="$HOME/.gemini" ;;
  --claude) BASE_DIR="$HOME/.claude" ;;
  --codex)  BASE_DIR="$HOME/.codex" ;;
  --hermes) BASE_DIR="$HOME/.hermes" ;;
  "")       BASE_DIR="$HOME/.openclaw" ;;
  --*)      echo "Unknown installation option: $1" >&2; exit 2 ;;
  *)        BASE_DIR="${1}" ;;
esac

TARGET_DIR="$BASE_DIR/skills"
SCRIPTS_DST="$BASE_DIR/scripts"

mkdir -p "$TARGET_DIR"
if [[ "$(cd "$SKILLS_SRC" && pwd -P)" == "$(cd "$TARGET_DIR" && pwd -P)" ]]; then
  echo "  ✓ Source and target are the same directory ($TARGET_DIR) — already installed in place, nothing to do."
  exit 0
fi

# Skills to install (all mc-* by default, or pass skill names as extra args)
if [[ $# -gt 1 ]]; then
  SKILLS=("${@:2}")
else
  SKILLS=()
  for dir in "$SKILLS_SRC"/mc-*/; do
    SKILLS+=("$(basename "$dir")")
  done
fi

for skill in "${SKILLS[@]}"; do
  if [[ ! "$skill" =~ ^mc-[a-z0-9-]+$ ]]; then
    echo "  ✖ Invalid skill name '$skill' (expected mc-<name>)" >&2
    exit 1
  fi
done

echo ""
echo "  MarketerClaw Installer v3.0"
echo "  ─────────────────────────────────────"
echo "  Source skills  : $SKILLS_SRC"
echo "  Source scripts : $SCRIPTS_SRC"
echo "  Target skills  : $TARGET_DIR"
echo "  Target scripts : $SCRIPTS_DST"
echo "  Skills         : ${SKILLS[*]}"
echo "  ─────────────────────────────────────"
echo ""

# Validate the entire batch before replacing a single skill.
if [[ -n "$FORCE" ]]; then
  node "$SCRIPTS_SRC/stage-skills.mjs" install --force "$TARGET_DIR" "${SKILLS[@]}"
else
  node "$SCRIPTS_SRC/stage-skills.mjs" install "$TARGET_DIR" "${SKILLS[@]}"
fi
installed="${#SKILLS[@]}"

# Install scripts/ alongside skills/ so skills can run deterministic calculators & checks
if [[ -d "$SCRIPTS_SRC" ]]; then
  mkdir -p "$SCRIPTS_DST"
  if command -v git &>/dev/null && git -C "$REPO_DIR" rev-parse --is-inside-work-tree &>/dev/null; then
    while IFS= read -r -d '' rel; do
      src_file="$REPO_DIR/$rel"
      dst_file="$BASE_DIR/$rel"
      [[ -f "$src_file" ]] || continue
      mkdir -p "$(dirname "$dst_file")"
      cp "$src_file" "$dst_file"
    done < <(git -C "$REPO_DIR" ls-files --cached --others --exclude-standard -z -- scripts)
  else
    cp -R "$SCRIPTS_SRC/." "$SCRIPTS_DST/"
  fi
  mkdir -p "$SCRIPTS_DST/review-data"
  cp "$SKILLS_SRC/mc-review/data/"{compliance-cn,sensitive-categories}.json "$SCRIPTS_DST/review-data/"
  cp "$REPO_DIR/LICENSE" "$SCRIPTS_DST/MarketerClaw.LICENSE"
  mkdir -p "$SCRIPTS_DST/memory-seeds/default"
  cp "$REPO_DIR/memory/brand-memory.seed.md" "$SCRIPTS_DST/memory-seeds/"
  cp "$REPO_DIR/memory/default/profile.seed.md" "$SCRIPTS_DST/memory-seeds/default/"
  echo "  ✅ scripts → $SCRIPTS_DST"
else
  echo "  ⚠  scripts/ not found in repo — skipping"
fi

# Seed brand memory & user profile from *.seed.md for --local (never overwrite existing)
seed_copy() {
  local seed="$1"
  local dest="$2"
  local label="$3"
  if [[ ! -f "$seed" ]]; then return; fi
  if [[ -e "$dest" ]]; then
    echo "  ✓ $label already exists — left as is"
  else
    mkdir -p "$(dirname "$dest")"
    cp "$seed" "$dest"
    echo "  ✅ $label seed → $dest"
  fi
}

if [[ "${1:-}" == "--local" ]]; then
  seed_copy "$REPO_DIR/memory/brand-memory.seed.md" "$BASE_DIR/memory/brand-memory.md" "memory/brand-memory.md"
  seed_copy "$REPO_DIR/memory/default/profile.seed.md" "$BASE_DIR/memory/default/profile.md" "memory/default/profile.md"
fi

echo ""
echo "  Installed $installed skill(s) to $TARGET_DIR"
echo "  Scripts installed to $SCRIPTS_DST"
echo ""
echo "  Usage:"
echo "    新品上市，产品是轻养零糖茶，目标人群 25-35 岁都市白领..."
echo "    We're launching a DTC skincare brand in the US market..."
echo ""
