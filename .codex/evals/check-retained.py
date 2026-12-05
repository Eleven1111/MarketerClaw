"""Compare the live instruction surface to the winning follow-up tree."""
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

here = Path(__file__).resolve().parent
root = here.parent.parent
experiment = here / "followup"
winner = json.loads((experiment / "results.json").read_text())["winner"]
commit = json.loads((experiment / "protocol.json").read_text())["commits"][winner]
repo = Path(sys.argv[1]) / "treatments"


def guidance(path):
    name = Path(path)
    return (name.name in {"AGENTS.md", "AGENTS.override.md", "CLAUDE.md", ".cursorrules"}
            or path.startswith((".cursor/rules/", "templates/disciplines/"))
            or (path.startswith("skills/") and name.suffix in {".md", ".mdc"}))


def paths(directory, *args):
    data = subprocess.check_output(["git", "-C", directory, *args])
    return {p for p in data.decode().split("\0") if p and guidance(p)}


expected = paths(repo, "ls-tree", "-rz", "--name-only", commit)
live = paths(root, "ls-files", "-z", "--cached", "--others", "--exclude-standard")
live = {p for p in live if (root / p).is_file()}
if live != expected:
    sys.exit(f"Instruction paths differ from the evaluated surface: {sorted(live ^ expected)}")
for path in sorted(live):
    tested = subprocess.check_output(["git", "-C", repo, "show", f"{commit}:{path}"])
    if (root / path).read_bytes() != tested:
        sys.exit(f"Instruction changed since evaluation: {path}")
print(f"Confirmed {len(live)} instruction files match the selected {winner} treatment.")


# Re-apply the final shipping gate to the actual delivered files. The historical
# scores above use their locked checker, so new product checks cannot rewrite them.
count = 0
for archive in (here/"evidence", experiment/"evidence"):
    for trial in sorted(archive.glob("*.json")):
        proof = json.loads(trial.read_text())
        files = {s["action"]["path"]:s["action"]["text"] for s in proof["trace"]["steps"]
                 if s["action"].get("action") == "write" and s["observation"] == "written"}
        assert len(files) == 1
        filename, text = next(iter(files.items()))
        assert filename.startswith("campaigns/yewu-commute-cn/") and len(Path(filename).parts) == 3
        with TemporaryDirectory() as d:
            artifact = Path(d)/filename
            artifact.parent.mkdir(parents=True)
            artifact.write_text(text)
            command = ["node", root/"scripts/skill-contract.mjs", "--finish", "mc-copy", artifact]
            result = subprocess.run(command, cwd=d, capture_output=True, text=True)
            if artifact.name == "copy.md":
                assert result.returncode == 0 and json.loads(result.stdout)["ok"], result.stderr
                if "✅ mc-copy" in text:
                    assert json.loads(result.stdout)["warnings"]["handoff"]
            else:
                assert result.returncode != 0 and "not registered" in result.stderr
        count += 1
assert count == 15
print(f"Verified the current delivery gate against all {count} original submissions.")
