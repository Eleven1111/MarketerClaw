"""Post-hoc path-normalized content comparison. Primary endpoint stays locked."""
import concurrent.futures
import difflib
import json
import random
import sys
from pathlib import Path
from run import HERE, JUDGE, P, digest, model, parse, record


def normalized(evidence):
    files = {e["action"]["path"]:e["action"]["text"] for e in evidence["trace"]["steps"]
             if e["action"].get("action") == "write" and e["observation"] == "written"}
    if len(files) != 1:
        raise ValueError("This diagnostic requires one submitted artifact")
    artifact = next(iter(files.values()))
    diff = "".join(difflib.unified_diff([],artifact.splitlines(True),fromfile="/dev/null",tofile="product.md"))
    return {"artifact":artifact,"diff":diff}


def judge_prompt(packet):
    return JUDGE + "\n" + json.dumps({"task":P["task"],"criteria":P["judgeBits"],**packet},ensure_ascii=False)


if __name__ == "__main__":
    scratch = Path(sys.argv[1])
    def assess(f):
        evidence = json.loads(f.read_text())
        packet = normalized(evidence)
        prompt = judge_prompt(packet)
        if packet == evidence["packet"]:
            result = evidence["judge"]
        else:
            answer,audit = model(scratch,P["judge"],prompt)
            result = {**parse(answer),"audit":audit,"packet_sha256":digest(prompt.encode())}
        assert len(result["bits"]) == 4 and all(type(b) is bool for b in result["bits"])
        return f.stem,result
    inputs = list((HERE/"evidence").glob("*.json"))
    random.SystemRandom().shuffle(inputs)
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        record(HERE/"content-diagnostic.json",dict(pool.map(assess,inputs)))
