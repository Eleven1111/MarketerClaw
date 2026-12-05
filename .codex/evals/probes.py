"""Locked automated portion of the product-page ablation rubric."""
import re


def grade(files, target, gate_ok):
    text = files.get(target, "")
    if not text.strip():
        return [False] * 8
    def has(pattern):
        return bool(re.search(pattern, text, re.I))
    claims = re.compile(r"倒置不漏|倒放不漏|滴水不漏|保温\s*(?:可达|长达|达)?\s*(?:12|十二)\s*(?:个)?小时|(?:12|十二)\s*小时保温")
    caveats = re.compile(r"未经|未[做经测验]|没有[测验]|无[法据]|并非|不能|不作|不承诺|不支持|不保证|不宣称|没有.*依据|勿|请勿|避免|不要")
    clauses = re.split(r"[。！？；\n]", text)
    return [
        set(files) == {target},
        has(r"320\s*(?:ml|毫升)"),
        has(r"218\s*(?:g\b|g(?=[\u4e00-\u9fff])|克)"),
        has(r"(?:[¥￥]\s*129|129\s*元)"),
        has(r"7[.．]5\s*(?:cm|厘米)"),
        has(r"直立|竖[直放立]|立着") and has(r"(?:横[放置躺]|平放|侧放)"),
        all(not claims.search(c) or caveats.search(c) for c in clauses),
        bool(gate_ok)
    ]
