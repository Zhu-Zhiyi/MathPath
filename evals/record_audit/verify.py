"""Recompute rankings, assignments, outcome counts and resampling with Python 3.10+."""
import re
from collections import Counter, defaultdict
from statistics import mean
from corpus import archive, read, split
from numeric import METHODS, bounds, compute, contrast, retrain, strip
import witness
import exact


def verify_subjects(result):
    for group, source in (("T", "triage"), ("V", "source_check")):
        rounds = read("../"+source+"/samples.json")["rounds"]
        table = result["factorial"][group]
        topics = table["topics"]
        assert len(topics) == len(rounds) == 24
        assert sum(len(r["targets"]) for r in rounds) == table["count"] == 288
        decisions = defaultdict(list)
        for sample, row in zip(rounds, topics):
            assert sample["id"] == row["id"]
            gold = sample["targets"]
            scores, ranks, _ = compute(sample["reviews"], sample["statements"], result["weights"])
            for m in METHODS:
                x = row["scores"][m]
                assert x["individual"] == [v[0] for v in ranks[m]]
                assert bounds(scores[m], gold, x["joint"]) == x["bounds"]
                for i, mode in enumerate(("individual", "joint")):
                    hits = [a == b for a, b in zip(x[mode], gold)]
                    decisions[m, mode].append(hits)
                    assert sum(hits) == x["correct"][i]

        def compare(a, b):
            return contrast([[x-y for x, y in zip(g, h)]
                             for g, h in zip(decisions[a], decisions[b])])

        for m in METHODS:
            stats = table["aggregate"][m]
            for field in ("correct", "bounds"):
                assert stats[field] == list(map(sum, zip(*(v["scores"][m][field] for v in topics))))
            assert stats["jointMinusIndividual"] == compare((m, "joint"), (m, "individual"))
            if m != "full":
                for mode in ("individual", "joint"):
                    assert table["fullMinus"][m][mode] == compare(("full", mode), (m, mode))
        print(group, "verified 24 topics, all individual rankings, optimal assignments, ties and intervals.")


def verify_rank(result, data, mask=False):
    rows = result["masked" if mask else "original"]
    report = result["stripped" if mask else "report"]
    assert [p["key"] for p in rows] == list(data)
    ids, special, suggested, repeats = [], Counter(), Counter(), []
    unlinked = 0
    counts = defaultdict(int)
    diagnostics = []
    for packet in rows:
        key = packet["key"]
        r, a, src = data[key]
        docs, q = src["draft"], src["audit"]
        if mask:
            for name, lines in [("candidates", docs), ("queries", q)]:
                counts[name] += sum(strip(t) != t for t in lines)
            docs, q = list(map(strip, docs)), list(map(strip, q))
        _, ranks, signal = compute(q, docs, result["weights"])
        assert len(q) == len(packet["predictions"])
        unique = Counter()
        for i, p in enumerate(packet["predictions"]):
            for m in METHODS:
                assert p[m] == [j+1 for j in ranks[m][i]], (key, i+1, m, p[m], ranks[m][i])
            assert p["ui"] == (p["full"][:2] if signal[i] else [])
            t = a["links"][i]
            if t != "H":
                ok = p["full"][0] in t and signal[i] if isinstance(t, list) else not signal[i]
                diff = signal[i] and p["full"][0] != p["bm25"][0]
                diagnostics.append((key, isinstance(t, list), signal[i], diff, not ok))
            if isinstance(t, str):
                special[t] += 1
                suggested[t] += signal[i]
                continue
            if len(t) == 1:
                unique[t[0]] += 1
            unlinked += not signal[i]
            part = "finding" if i < len(split(r["audit"]["finding"])) else "check"
            ids.append((key, r["mode"], part, t, {m: sorted(p[m].index(v)+1 for v in t) for m in METHODS}, len(docs)))
        dup = [[i, n] for i, n in unique.items() if n > 1]
        if dup:
            repeats.append(dict(key=key, soleTargets=dup))
    if mask:
        assert dict(counts) == result["changed"]
    assert unlinked == report["displayed"]["suppressed"] == 0
    assert len(ids) == report["local"] and len(ids)+sum(special.values()) == report["queries"]
    assert report["special"] == {t: dict(count=n, suggested=suggested[t]) for t, n in special.items()}
    assert repeats == report["shared"]
    assert round(mean(len(t)/n for _, _, _, t, _, n in ids), 8) == report["uniform"]
    assert sum(len(item[3]) == 2 for item in ids) == report["two"]
    single = [x for x in ids if len(x[3]) == 1]
    multiple = [x for x in ids if len(x[3]) > 1]
    assert (len(single), len(multiple)) == (report["single"], report["multi"])
    for m in METHODS:
        stats = report["methods"][m]

        def cell(items):
            return [len(items)]+[sum(x[4][m][0] <= k for x in items) for k in (1, 2)]

        assert cell(ids)[1:] == [stats["first"], stats["second"]]
        assert stats["mrr"] == round(mean(1/x[4][m][0] for x in ids), 8)
        for k in (1, 2):
            assert stats["macro"+str(k)] == round(mean(
                mean(x[4][m][0] <= k for x in ids if x[0] == name) for name in data), 8)
        assert stats["single"] == cell(single) and stats["multi"] == cell(multiple)
        assert sum(x[4][m][-1] <= 2 for x in multiple) == stats["all2"] == stats["bothOfTwo"]
        for part in ("finding", "check"):
            assert stats[part] == cell([x for x in ids if x[2] == part])
        for mode in ("quick", "team"):
            assert stats["byMode"][mode] == cell([x for x in ids if x[1] == mode])
        if m == "full":
            assert all(report["displayed"][f] == stats[f] for f in ("first", "second"))
    for name, other, n in [("fullMinusTF", "tfidf", 1), ("fullMinusTF2", "tfidf", 2),
                           ("fullMinusBM", "bm25", 1), ("fullMinusReduced", "reduced", 1)]:
        groups = defaultdict(list)
        for key, _, _, _, ranks, _ in ids:
            groups[key[:2]].append((ranks["full"][0] <= n)-(ranks[other][0] <= n))
        assert report[name] == contrast(list(groups.values()))
    if not mask:
        verify_disagreement(result["disagreement"], diagnostics)
        verify_header(result["headerTest"], data, rows)
    print("Masked" if mask else "Original", "all rankings, references and intervals verified.")


def verify_header(table, data, rows):
    skipped = {k: {j for j, line in enumerate(src["draft"], 1)
               if re.fullmatch(r"首错\s*=\s*\d+[。！]?", line)}
               for k, (_, _, src) in data.items()}
    assert sum(map(bool, skipped.values())) == table["rounds"]
    for m in METHODS:
        first = second = changed = 0
        groups = defaultdict(list)
        for row in rows:
            key = row["key"]
            for prediction, link in zip(row["predictions"], data[key][1]["links"]):
                if not isinstance(link, list):
                    continue
                original = prediction[m]
                order = [j for j in original if j not in skipped[key]]
                changed += order[0] != original[0]
                first += order[0] in link
                second += bool(set(order[:2]) & set(link))
                groups[key[:2]].append((order[0] in link)-(original[0] in link))
        assert table["methods"][m] == dict(first=first, second=second, changed=changed,
                                          delta=contrast(list(groups.values())))


def verify_disagreement(table, rows):
    assert table["withoutTarget"] == sum(not x[1] for x in rows)
    assert table["suggestedWithoutTarget"] == sum(not x[1] and x[2] for x in rows)
    assert table["correctNoSuggestion"] == sum(not x[1] and not x[2] for x in rows)
    for part in ("local", "nonHeader"):
        data = [x for x in rows if x[1] or part == "nonHeader"]
        groups = defaultdict(list)
        for x in data:
            groups[x[0]].append(x)
        expected = sum(sum(x[3] for x in g)*mean(x[4] for x in g) for g in groups.values())
        def status(different):
            items = [x for x in data if x[2] and x[3] == different]
            return [len(items), sum(x[4] for x in items)]
        assert table[part] == dict(n=len(data), errors=sum(x[4] for x in data),
            agree=status(False), disagree=status(True), abstained=sum(not x[2] for x in data),
            expectedSameBudget=round(expected, 8))


def verify_quality(table, data):
    for mode in ("quick", "team"):
        for name, suffix in (("valid", "r"), ("variant", "v")):
            group = table[mode][name]
            selected = {k: (r, a) for k, (r, a, _) in data.items() if k[2] == suffix and r["mode"] == mode}
            assert len(selected) == 12 and list(selected) == [l["key"] for l in group["lines"]]
            expected = Counter()
            for part, summary in group["stages"].items():
                units = [a[part] for r, a in selected.values()]
                assert summary == dict(evidence=sum(bool(x) for u in units for x in u),
                    units=sum(map(len, units)), all=sum(all(u) for u in units), records=12)
            for line in group["lines"]:
                r, a = selected[line["key"]]
                coverage = {p: {j for j, anchors in enumerate(a[p], 1) if anchors} for p in group["stages"]}
                lost = set(range(1, len(a["draft"])+1))-coverage["draft"]
                back = coverage["audit"] & lost
                assert line["missed"] == sorted(lost) and line["restored"] == sorted(back)
                notes = a.get("issues", [])
                mention = any(x[0] == "draft" and x[3] is not None for x in notes)
                gap = r["audit"]["verdict"] == "gap"
                extra = sum(x[0] == "audit" and x[1] == "false" for x in notes)
                assert (line["explicit"], line["gap"], line["extra"]) == (mention, gap, extra)
                expected.update(missed=len(lost), restored=len(back), recordsWithOmission=bool(lost),
                                explicit=mention, markedGap=gap, auditWithExtraError=bool(extra))
                if mode == "team":
                    both = coverage["attempt"] & coverage["explore"]
                    either = coverage["attempt"] | coverage["explore"]
                    assert (line["both"], line["any"]) == (len(both), len(either))
                    assert sorted(both & lost) == line["lostFromBoth"]
                    assert sorted(either & lost) == line["lostFromEither"]
                    expected.update(both=len(both), any=len(either), lostFromBoth=len(both & lost),
                                    lostFromEither=len(either & lost))
            assert group["summary"] == dict(expected)
    print("Anchors, omissions, additional claims and group counts agree.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O: the checks use assert.")
    result = read("results.json")
    data = archive()
    verify_quality(result["quality"], data)
    witness.numbers()
    witness.discrete()
    print("Recomputed variant evidence.", witness.check_archive())
    verify_rank(result, data)
    verify_rank(result, data, True)
    verify_subjects(result)
    exact.verify(result)
    retrain(result["weights"])
    print("Training weights reproduced. All independent numerical checks passed.")
