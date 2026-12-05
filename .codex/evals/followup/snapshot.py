"""Freeze the public working files, omitting experiment evidence and ignored local state."""
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
BASE = "c03102e3d51d51e680badf28be76e509220fc95c"
def git(root, *args, **kwargs):
    return subprocess.check_output(["git", "-C", root, *args], **kwargs)

def prepare(lab, candidates):
    repo = lab / "treatments"
    subprocess.run(["git","clone","-q","--no-local",ROOT,repo],check=True)
    git(repo,"checkout","-q","--detach",BASE)
    git(repo,"rm","-qr",".")
    names = git(ROOT,"ls-files","--cached","--others","--exclude-standard","-z").decode().split("\0")
    for name in sorted(set(names)):
        if not name or name.startswith(".codex/"): continue
        src = ROOT / name
        if not src.is_file() and not src.is_symlink(): continue
        dst = repo / name
        dst.parent.mkdir(parents=True,exist_ok=True)
        shutil.copy2(src,dst,follow_symlinks=False)
    env = {**os.environ, "GIT_AUTHOR_NAME":"Evaluator","GIT_AUTHOR_EMAIL":"eval@localhost",
           "GIT_COMMITTER_NAME":"Evaluator","GIT_COMMITTER_EMAIL":"eval@localhost",
           "GIT_AUTHOR_DATE":"2026-12-05T01:00:00Z","GIT_COMMITTER_DATE":"2026-12-05T01:00:00Z"}
    for key in ("small","large"):
        if key == "large":
            for skill, sentence in candidates.items():
                p = repo/"skills"/skill/"SKILL.md"
                p.write_text(p.read_text().rstrip()+"\n\n"+sentence+"\n")
        git(repo,"add","-A")
        git(repo,"commit","-qm","Freeze shared production contracts" if key == "small" else "Isolate optional domain guidance",env=env)
        git(repo,"branch","treatment-"+key,"HEAD")
        assert not git(repo,"status","--porcelain")
    diff = git(repo,"diff","--name-only","treatment-small","treatment-large").decode().splitlines()
    assert diff == sorted("skills/"+key+"/SKILL.md" for key in candidates)
    bundle = HERE/"treatments.bundle"
    git(repo,"bundle","create",str(bundle),"treatment-large","treatment-small","^"+BASE)
    return {arm: git(repo,"rev-parse","treatment-"+arm).decode().strip() for arm in ("small","large")}
