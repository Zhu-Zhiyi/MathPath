"""Independent reader of the frozen application archive. All line numbers start at one."""
import hashlib
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent


def read(name):
    return json.loads((HERE / name).read_text(encoding="utf-8"))


def digest(obj):
    value = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def split(text):
    lines = re.sub(r"([。！？]+[”’」』]?)", r"\1\n", text).splitlines()
    return [s.strip() for s in lines if s.strip()]


def archive():
    by_hash = {a["hash"]: a for a in read("labels.json")}
    out = {}
    for r in read("../paired/responses.json"):
        d, f, c = r["draft"]["argument"], r["audit"]["finding"], r["audit"]["check"]
        a = by_hash.pop(digest([d, f, c]))
        k = a["key"]
        assert r["id"] == k[:3] and k not in out
        sources = {"draft": split(d), "audit": split(f) + split(c)}
        if r["mode"] == "team":
            for j, name in enumerate(("attempt", "explore")):
                s = r["roles"][name]["argument"]
                assert digest(s) == a["routesHash"][j]
                sources[name] = split(s)
        assert len(a["links"]) == len(sources["audit"])
        for j, link in enumerate(a["links"]):
            if isinstance(link, list):
                assert link == sorted(set(link)) and 1 <= min(link) <= max(link) <= len(sources["draft"])
            else:
                assert link in {"G", "N", "H"}
            assert (link == "H") == bool(re.fullmatch(r"首错\s*=\s*\d+[。！]?", sources["audit"][j]))
        for role, items in sources.items():
            assert len(a[role]) == (5 if k[2] == "r" else 1)
            for unit in a[role]:
                assert unit == sorted(set(unit)) and all(1 <= pos <= len(items) for pos in unit)
        out[k] = (r, a, sources)
    assert not by_hash and len(out) == 48
    assert sum(len(s["draft"]) for _, _, s in out.values()) == 301
    assert sum(len(s["audit"]) for _, _, s in out.values()) == 427
    for k, (_, a, _) in out.items():
        if k.endswith("a"):
            assert a["hash"] < out[k[:3]+"b"][1]["hash"]
    return dict(sorted(out.items()))
