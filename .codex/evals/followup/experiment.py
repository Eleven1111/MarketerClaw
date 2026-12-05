"""Run or replay the production-dispatch follow-up, using the primary study's audited transport."""
import concurrent.futures
import difflib
import hashlib
import json
import os
from pathlib import Path
import random
import re
import subprocess
import sys
import tempfile
from statistics import median

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import run as common
P = json.loads((HERE / "protocol.json").read_text())
WORKER = common.WORKER.replace('{"action":"finish"}.', '{"action":"finish"}, {"action":"dispatch","request":"marketing request"} (runs the project dispatch command), {"action":"contract","skill":"mc-..."} (runs that skill’s contract.mjs).')
LOCKED = ["protocol.json","experiment.py","snapshot.py","treatments.bundle","../run.py","../probes.py","../protocol.json","../domain-candidates.json"]
def hashes():
    return {k:common.digest((HERE/k).read_bytes()) for k in LOCKED}
def load(path):
    return json.loads(path.read_text())
record = common.record
git = common.git

def setup(lab):
    actual = hashes()
    lock = HERE/"preregistered.json"
    if lock.exists():
        assert actual == load(lock)
    else:
        record(lock, actual)
    r = lab/"treatments"
    if not r.exists():
        subprocess.run(["git","clone","-q","--no-local",common.REPO,r],check=True)
        git(r,"fetch","-q",str(HERE/"treatments.bundle"),
            "refs/heads/treatment-small:refs/heads/treatment-small","refs/heads/treatment-large:refs/heads/treatment-large")
    for arm,commit in P["commits"].items():
        assert git(r,"rev-parse","treatment-"+arm).decode().strip()==commit
    delta = git(r,"diff","--name-only",*P["commits"].values()).decode().splitlines()
    assert delta == sorted(f"skills/{k}/SKILL.md" for k in P["candidates"])
    for k,advice in P["candidates"].items():
        name=f"skills/{k}/SKILL.md"
        small=git(r,"show","treatment-small:"+name).decode()
        large=git(r,"show","treatment-large:"+name).decode()
        assert large == small.rstrip()+"\n\n"+advice+"\n"
    base=lab/"baseline"
    if not base.exists():
        base.mkdir()
        subprocess.run(["tar","-x","-C",base],input=git(r,"archive",P["baseline"]),check=True)
    return r

def node(root, *args):
    proc=subprocess.run(["node",*args],cwd=root,capture_output=True,text=True)
    if proc.returncode and not proc.stdout.strip():
        return {"error":proc.stderr.strip().replace(str(root),"checkout")}
    result=json.loads(proc.stdout)
    if isinstance(result,dict) and "scriptsDir" in result: result["scriptsDir"]="scripts"
    return result

def broker(root, names, products, a):
    op=a.get("action")
    path=a.get("path","")
    if op=="list" and (path=="." or common.safe_path(path)):
        prefix="" if path=="." else path.rstrip("/")+"/"
        return sorted({p[len(prefix):].split("/")[0] for p in names|products.keys() if p.startswith(prefix)})
    if op=="read" and isinstance(a.get("paths"),list) and len(a["paths"])<=8:
        return {p:((root/p).read_bytes().decode(errors="replace") if p in names else products.get(p,"[missing]"))
                for p in a["paths"] if common.safe_path(p)}
    if op=="write" and common.safe_path(path) and path.startswith("campaigns/") and isinstance(a.get("text"),str):
        products[path]=a["text"]
        common.write(root/path,a["text"])
        return "written"
    if op=="check" and path in products: return node(root,"scripts/check-deliverable.mjs",path,"--json")
    if op=="dispatch" and isinstance(a.get("request"),str):
        return node(root,"scripts/skill-contract.mjs","--dispatch",a["request"])
    if op=="contract" and isinstance(a.get("skill"),str) and re.fullmatch(r"mc-[a-z]+",a["skill"]):
        tool="skills/"+a["skill"]+"/contract.mjs"
        if tool in names: return node(root,tool)
    if op=="finish": return "finished"
    return "Invalid broker request."

def run_trial(lab, arm, previous=None):
    with tempfile.TemporaryDirectory(dir=lab) as t:
        root=Path(t)/"checkout"
        subprocess.run(["git","clone","-qb","treatment-"+arm,"--no-local",lab/"treatments",root],check=True)
        assert git(root,"rev-parse","HEAD").decode().strip()==P["commits"][arm] and not git(root,"status","--porcelain")
        names={f for f in git(root,"ls-files","-z").decode().split("\0") if f}
        auto=(root/"AGENTS.md").read_bytes()
        history, trace, products = [], [], {}
        for step in range(10):
            prompt=WORKER+"\n"+json.dumps({"AGENTS.md":auto.decode(),"user":P["task"],"history":history},ensure_ascii=False)
            if previous is None:
                answer,audit=common.model(lab,P["worker"],prompt)
                try: a=common.parse(answer)
                except (TypeError,ValueError): a={"raw":answer}
            else:
                event=previous["trace"]["steps"][step]
                a,audit=event["action"],event["audit"]
            assert audit["native_tool_events"]==audit["extra_project_injections"]==0 and audit["inspected_host_messages"]>0
            if not isinstance(a,dict): a={"raw":a}
            obs=broker(root,names,products,a)
            receipt=obs
            if a.get("action")=="read" and isinstance(obs,dict):
                receipt={p:{"sha256":common.digest(c.encode()),"bytes":len(c.encode()),"exists":p in names or p in products} for p,c in obs.items()}
            trace.append({"audit":audit,"prompt_sha256":common.digest(prompt.encode()),"action":a,"observation":receipt})
            history.append({"request":a,"observation":obs})
            if a.get("action")=="finish": break
        target=P["artifact"]
        text=products.get(target,"")
        diff="".join(difflib.unified_diff([],text.splitlines(True),fromfile="/dev/null",tofile="product.md"))
        gate=target in products and subprocess.run(["node",lab/"baseline/scripts/check-deliverable.mjs",root/target],capture_output=True).returncode==0
        return {"packet":{"artifact":text,"diff":diff},"trace":{"root_supplied_sha256":common.digest(auto),"steps":trace},
                "probes":common.grade(products,target,gate)}

def judge_prompt(packet):
    return common.JUDGE+"\n"+json.dumps({"task":P["task"],"criteria":P["judgeBits"],**packet},ensure_ascii=False)
def grade_one(lab, packet):
    prompt=judge_prompt(packet)
    answer,audit=common.model(lab,P["judge"],prompt)
    obj=common.parse(answer)
    assert len(obj["bits"])==len(obj["reasons"])==4 and all(type(b) is bool for b in obj["bits"])
    return {**obj,"audit":audit,"packet_sha256":common.digest(prompt.encode())}

def report(maps):
    scores={}
    for identifier,arm in maps.items():
        evidence=load(HERE/"evidence"/(identifier+".json"))
        assert evidence["judge"]["packet_sha256"]==common.digest(judge_prompt(evidence["packet"]).encode())
        assert evidence["judge"]["audit"]["native_tool_events"]==evidence["judge"]["audit"]["extra_project_injections"]==0
        trace=evidence["trace"]["steps"]
        scores[identifier]={"arm":arm,"probes":sum(evidence["probes"]),"judge":sum(evidence["judge"]["bits"]),
            "opened":sorted({p for s in trace if s["action"].get("action")=="read" for p,obs in s["observation"].items() if obs["exists"]}),
            "commands":[s["action"] for s in trace if s["action"].get("action") in ("dispatch","contract","check")]}
    medians={arm:median(v["probes"]+v["judge"] for v in scores.values() if v["arm"]==arm) for arm in ("small","large")}
    return {"scores":scores,"medians":medians,"winner":"large" if medians["large"]-medians["small"]>=2 else "small"}

def main():
    action=sys.argv[1]
    lab=Path(sys.argv[2]).resolve()
    lab.mkdir(exist_ok=True,parents=True)
    if action!="prepare": assert hashes()==load(HERE/"preregistered.json")
    setup(lab)
    if action=="prepare":
        arms=["small","large"]*3
        random.SystemRandom().shuffle(arms)
        assert not (lab/"key.json").exists()
        record(lab/"key.json",{os.urandom(5).hex():arm for arm in arms})
        return
    mapping=load((HERE/"key.json") if action=="verify" else lab/"key.json")
    assert sorted(mapping.values())==sorted(["small","large"]*3)
    if action=="verify":
        for identifier,arm in mapping.items():
            proof=load(HERE/"evidence"/(identifier+".json"))
            assert run_trial(lab,arm,proof)=={k:proof[k] for k in ["packet","trace","probes"]}
        assert report(mapping)==load(HERE/"results.json")
        print("Verified 6 traces, blinded packets, probe vectors, judge input digests and medians.")
        return
    keys=list(mapping)
    random.SystemRandom().shuffle(keys)
    def one(k):
        out=lab/"results"/(k+".json")
        if action=="workers" and not out.exists():
            record(out,run_trial(lab,mapping[k]))
        elif action=="judge":
            obj=load(out)
            if "judge" not in obj:
                obj["judge"]=grade_one(lab,obj["packet"])
                record(out,obj)
    if action not in ("workers","judge"): raise ValueError("unknown stage")
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        pending={pool.submit(one,k):k for k in keys}
        for f in concurrent.futures.as_completed(pending):
            f.result()
            print("finished",pending[f],flush=True)
    if action=="judge":
        for k in mapping: record(HERE/"evidence"/(k+".json"),load(lab/"results"/(k+".json")))
        record(HERE/"key.json",mapping)
        record(HERE/"results.json",report(mapping))
if __name__=="__main__": main()
