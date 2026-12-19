"""Python cross-checks using the earlier independent feature extractor and integer DP."""
import math
import re
import runpy
from functools import lru_cache
from statistics import mean, pstdev
from corpus import HERE, read

LEGACY = runpy.run_path(str(HERE.parent/"triage"/"verify.py"))
METHODS = ("tfidf", "bm25", "reduced", "full")
DOT = getattr(math, "sumprod", lambda a, b: sum(x*y for x, y in zip(a, b)))


def retrain(weights):
    data = read("../claim_ranking/features.json")
    rows = [(y, [[t/data["scale"] for t in x] for x in xs])
            for group in data["train"]["groups"] for y, *xs in group]
    assert len(rows) == weights["train"] == 1797
    columns = list(zip(*(x for _, pool in rows for x in pool)))
    scale = [max(.08, pstdev(c)) for c in columns]
    assert len(scale) == 12
    for name in ("reduced", "full"):
        dims = [j for j in range(12) if name == "full" or j not in {7, 8, 9}]
        pairs = [(1/(len(rows)*(len(xs)-1)), [(xs[y][d]-x[d])/scale[d] for d in dims])
                 for y, xs in rows for k, x in enumerate(xs) if k != y]
        beta = [0.0]*len(dims)
        for _ in range(300):
            g = [w*.01 for w in beta]
            for mass, dx in pairs:
                q = mass/(1+math.exp(DOT(beta, dx)))
                for j, x in enumerate(dx):
                    g[j] -= x*q
            beta = [w-.6*t for w, t in zip(beta, g)]
        fit = [0.0]*12
        for x, d in zip(beta, dims):
            fit[d] = round(x/scale[d], 8)
        assert weights[name] == fit, (name, fit)
    assert LEGACY["WEIGHTS"] == [round(t*10**8) for t in weights["full"]]


def strip(text):
    text = re.sub(r"(?<![A-Za-z₀-₉])第?[（(]\s*[1-5]\s*[)）]步?|第[1-5一二三四五]步", " ", text)
    text = re.sub(r"首错\s*=\s*[0-5]", "首错", text)
    return re.sub(r"^[1-9]\.(?![0-9])", "", text).strip()


def compute(q, s, weights):
    docs = [LEGACY["prepare"](x) for x in s]
    order = sorted(range(len(s)), key=lambda i: LEGACY["order"](s[i]))
    features = [LEGACY["features"](query, docs) for query in q]
    signal = [any(x[1] or x[7] or x[8] for x in row) for row in features]
    scores = {}
    for m in METHODS:
        if m in {"tfidf", "bm25"}:
            j = 1 if m == "tfidf" else 3
            scores[m] = [[x[j] for x in row] for row in features]
        else:
            w = [round(t*10**8) for t in weights[m]]
            scores[m] = [[DOT(w, x) for x in row] for row in features]
    rankings = {m: [sorted(order, key=lambda j: -row[j]) for row in matrix]
                for m, matrix in scores.items()}
    return scores, rankings, signal


def bounds(matrix, truth, chosen):
    n = len(matrix)
    assert sorted(chosen) == list(range(n)) == sorted(truth)

    @lru_cache(None)
    def solve(used):
        i = used.bit_count()
        if i == n:
            return (0, 0, 0)
        best = -10**30
        for j, score in enumerate(matrix[i]):
            if (used >> j) & 1:
                continue
            total, lo, hi = solve(used | (1 << j))
            total += score
            lo += j == truth[i]
            hi += j == truth[i]
            if total > best:
                best, minimum, maximum = total, lo, hi
            elif total == best:
                minimum = min(minimum, lo)
                maximum = max(maximum, hi)
        return (best, minimum, maximum)

    best, lo, hi = solve(0)
    assert best == sum(row[j] for row, j in zip(matrix, chosen))
    return [lo, hi]


def contrast(deltas):
    totals = [(len(g), sum(g)) for g in deltas]
    seed = 617013
    samples = []
    for _ in range(5000):
        size = value = 0
        for _ in totals:
            seed = (1664525*seed+1013904223) & 0xffffffff
            n, v = totals[(seed*len(totals)) >> 32]
            size += n
            value += v
        samples.append(value/size)
    samples.sort()
    items = [t for g in deltas for t in g]
    return dict(plus=items.count(1), minus=items.count(-1), clusters=len(deltas),
                better=sum(v > 0 for _, v in totals), worse=sum(v < 0 for _, v in totals),
                change=round(mean(items), 8), interval=[round(samples[i], 8) for i in (125, 4874)])


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O: the checks use assert.")
    retrain(read("results.json")["weights"])
    print("Both learned weight vectors independently reproduced.")
