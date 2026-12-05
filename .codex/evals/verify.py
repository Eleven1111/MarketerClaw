"""Offline replay of the archived model exchanges. No model credentials required."""
from collections import Counter, defaultdict
from pathlib import Path
from statistics import median
from tempfile import TemporaryDirectory
import csv
import difflib
import json
import subprocess

from content_diagnostic import judge_prompt, normalized
from run import HERE, P, JUDGE, WORKER, digest, git, grade, safe_path, snapshot, write


def load(path):
    return json.loads(path.read_text())


def replay(root, evidence):
    trace = evidence["trace"]
    files = {f for f in git(root,"ls-files","-z").decode().split("\0") if f}
    auto = (root/"AGENTS.md").read_bytes()
    assert trace["root_supplied_sha256"] == digest(auto)
    products, history, opened, listed = {}, [], set(), set()
    for event in trace["steps"]:
        assert event["native_tool_events"] == event["extra_project_injections"] == 0
        assert event["inspected_host_messages"] > 0
        prompt = WORKER + "\n" + json.dumps({"AGENTS.md":auto.decode(),"user":P["task"],"history":history}, ensure_ascii=False)
        assert digest(prompt.encode()) == event["prompt_sha256"]
        a, obs = event["action"], event["observation"]
        op, path = a.get("action"), a.get("path")
        if op == "write" and obs == "written":
            assert safe_path(path) and path.startswith("campaigns/")
            products[path] = a["text"]
            write(root/path,a["text"])
        if op == "list" and isinstance(obs,list):
            prefix = "" if path == "." else path.rstrip("/")+"/"
            expected = {f[len(prefix):].split("/")[0] for f in files | products.keys() if f.startswith(prefix)}
            assert sorted(expected) == obs
            listed.update(prefix + name for name in obs)
        if op == "read" and isinstance(obs,dict):
            body = {}
            for f, receipt in obs.items():
                assert safe_path(f) and f in a["paths"]
                exists = f in files or f in products
                assert receipt["exists"] == exists
                body[f] = (root/f).read_bytes().decode(errors="replace") if exists else "[missing]"
                assert digest(body[f].encode()) == receipt["sha256"]
                if exists:
                    opened.add(f)
            obs = body
        if op == "check" and isinstance(obs,dict):
            assert path in products
            proc = subprocess.run(["node","scripts/check-deliverable.mjs",path,"--json"],cwd=root,capture_output=True,text=True)
            assert obs == json.loads(proc.stdout)
        history.append({"request":a,"observation":obs})
    target = P["artifact"]
    artifact = products.get(target,"")
    diff = "".join(difflib.unified_diff([],artifact.splitlines(True),fromfile="/dev/null",tofile="product.md"))
    packet = {"artifact":artifact,"diff":diff}
    assert packet == evidence["packet"]
    gate = target in products and subprocess.run(["node","scripts/check-deliverable.mjs",target],cwd=root,capture_output=True).returncode == 0
    assert grade(products,target,gate) == evidence["probes"]
    judge = evidence["judge"]
    prompt = JUDGE + "\n" + json.dumps({"task":P["task"],"criteria":P["judgeBits"],**packet},ensure_ascii=False)
    assert digest(prompt.encode()) == judge["packet_sha256"]
    assert judge["audit"]["native_tool_events"] == judge["audit"]["extra_project_injections"] == 0
    assert len(judge["bits"]) == len(judge["reasons"]) == 4
    assert all(type(b) is bool for b in judge["bits"])
    assert artifact or not any(judge["bits"])
    return opened, listed, sum(evidence["probes"]) + sum(judge["bits"])


def verify_inventory():
    root = HERE.parent.parent
    source = {}
    with (HERE/"inventory.tsv").open() as f:
        for row in csv.DictReader(f, delimiter="\t"):
            if row["scope"].startswith("tracked@"):
                name = row["path"]
                blob = git(root,"show",P["baseline"] + ":" + name)
                assert len(blob) == int(row["bytes"]), name
                source[name] = len(blob.splitlines())
    tree = git(root,"ls-tree","-r","--name-only",P["baseline"]).decode().splitlines()
    assert all(p in source for p in tree if p.endswith((".md",".mdc",".cursorrules")))
    classified = set()
    for ledger in HERE.glob("claims-*.tsv"):
        with ledger.open() as f:
            for row in csv.DictReader(f, delimiter="\t"):
                name = row["path"]
                assert row["class"] in ("R","M","J") and row["implementation"] and row["evidence_or_disposition"]
                if name in source:
                    assert 1 <= int(row["start"]) <= int(row["end"]) <= source[name], (name,row["end"])
                    classified.add(name)
    assert classified == set(source), set(source) - classified


def verify():
    verify_inventory()
    locks = load(HERE/"preregistered-hashes.json")
    for filename, expected in locks.items():
        assert digest((HERE/filename).read_bytes()) == expected, filename
    manifest = load(HERE/"results.json")
    diagnostic = load(HERE/"content-diagnostic.json")
    scores = defaultdict(list)
    seen = set()
    opened_by_arm, mentioned_by_arm = defaultdict(Counter), defaultdict(Counter)
    with TemporaryDirectory() as d:
        for arm in "ABC":
            root = Path(d)/arm
            snapshot(root,arm)
            assert git(root,"rev-parse","HEAD").decode().strip() == manifest["commits"][arm]
            for run in manifest["runs"]:
                if run["arm"] != arm:
                    continue
                key = run["id"]
                assert key not in seen
                seen.add(key)
                data = load(HERE/"evidence"/(key+".json"))
                opened, listed, score = replay(root,data)
                packet = normalized(data)
                assessment = diagnostic[key]
                assert digest(judge_prompt(packet).encode()) == assessment["packet_sha256"]
                assert assessment["audit"]["native_tool_events"] == assessment["audit"]["extra_project_injections"] == 0
                assert len(assessment["bits"]) == len(assessment["reasons"]) == 4
                assert all(type(b) is bool for b in assessment["bits"])
                scores[arm].append(score)
                opened_by_arm[arm].update(opened)
                mentioned_by_arm[arm].update(listed)
                assert score == run["score"]
                # Completely fresh artifact directory for the next replay.
                for step in data["trace"]["steps"]:
                    a = step["action"]
                    if a.get("action") == "write" and step["observation"] == "written":
                        (root/a["path"]).unlink(missing_ok=True)
    assert seen == diagnostic.keys()
    assert all(len(scores[arm]) == 3 for arm in "ABC")
    winner = "C"
    for challenger in "BA":
        if median(scores[challenger]) >= median(scores[winner]) + 2:
            winner = challenger
    assert winner == manifest["winner"]
    with (HERE/"exposure.tsv").open() as f:
        exposure = {row["path"]:row for row in csv.DictReader(f,delimiter="\t")}
    baseline = git(HERE.parent.parent,"ls-tree","-r","--name-only",P["baseline"]).decode().splitlines()
    assert set(exposure) == {p for p in baseline if p.endswith(".md")}
    for path,row in exposure.items():
        for arm in "ABC":
            assert int(row[arm+"_read"]) == opened_by_arm[arm][path]
            assert int(row[arm+"_name_listed"]) == mentioned_by_arm[arm][path]
            assert int(row[arm+"_injected"]) == (3 if path == "AGENTS.md" else 0)
    print(f"Replayed {len(seen)} isolated runs and judge packets. Scores {dict(scores)}. Selected {winner}.")


if __name__ == "__main__":
    verify()
