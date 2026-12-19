"""Verify the two study reports from text, reference IDs and labels in Python.

No Node, network, service credentials or package installation. Reuses the
Python tokenization and features from the older assignment audit. Does not
read the JS predictions until all per-line decisions have been reconstructed.
"""
from __future__ import annotations

import hashlib
import json
import math
import re
import runpy
import statistics
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OLD = runpy.run_path(str(HERE.parent / 'triage' / 'verify.py'))
norm, prepare, order, features = (OLD[k] for k in ('norm', 'prepare', 'order', 'features'))
ROLES = ('old', 'trace')
METHODS = ('legacy', 'bm25', 'skip', 'rerank', 'selective')
STATUS = re.compile(r'首错\s*[=:]\s*(?:[0-9]{1,2}|\?)\s*[。.!！]?')
PREFIX = re.compile(r'^首错\s*[=:]\s*(?:[0-9]{1,2}|\?)\s*[,，、;；:：。]\s*')
STEP = re.compile(r'第\s*\(?([1-9][0-9]?|[一二三四五六七八九十])\)?\s*步')
CUES = (r'候选|原题|原稿|原推导|整[体篇]|全篇|全[部文]|总体|各步|逐[项步]',
        r'有限|本次|未发现|未见|均通过|未找到|审[查核]|结论一致|复查|暂[时可]|逻辑漏洞',
        r'依赖|循环论证|未构造|均成立|严谨|无误|未.*(?:反例|错误)|成立[。.]?$',
        r'第.{0,4}步|步骤|[（(][1-9][）)]|错在|应为|代入|取值|例如|反驳|实际')


def read(file):
    return json.loads((HERE / file).read_text(encoding='utf-8'))


def params(file):
    raw = (ROOT / 'static' / file).read_text(encoding='utf-8')
    return json.loads(raw.split(' = ', 1)[1].strip().rstrip(';'))


W, B = params('round_weights.js'), params('claim_model.js')['weights']
CASES = {c['key']: c for c in read('cases.json')}
assert len(CASES) == 18


def close(a, b):
    assert abs(a - b) < 5.1e-9, (a, b)


def split(text):
    s = re.sub(r'([。！？]+[”’」』]?)', r'\1' + '\n', text)
    return [p.strip() for p in re.split(r'\r\n?|\n', s) if p.strip()]


def step(text):
    m = STEP.search(norm(text))
    if m:
        s = m[1]
        return int(s) if s.isdigit() else ' 一二三四五六七八九十'.index(s)
    return 0


def header(text):
    return bool(STATUS.fullmatch(norm(text)))


def dot(x, y):
    v = 0.
    for a, b in zip(x, y, strict=True):
        v += a*b
    return v


def scored(q, texts):
    vecs = features(q, list(map(prepare, texts.values())))
    rows = {}
    for i, row in zip(texts, vecs, strict=True):
        x = [w/1000 for w in row]
        rows[i] = (x, dot(x, B))
    return rows


def ranking(texts, score):
    return sorted(texts, key=lambda i: (-score(i), order(texts[i])))


def signal(rows):
    return any(x[1] > 0 or x[7] > 0 or x[8] > 0 for x, _ in rows.values())


def predict(q, docs):
    src = dict(enumerate(docs, 1))
    rows = scored(q, src)
    legacy = ranking(src, lambda i: rows[i][1])
    cols = dict(legacy=legacy[:2] if signal(rows) and len(docs) >= 2 else [],
                bm25=ranking(src, lambda i: rows[i][0][3])[:2],
                skip=[i for i in legacy if not header(src[i])][:2],
                rerank=[], selective=[], reason=None)
    text = PREFIX.sub('', norm(q))
    data = {i: PREFIX.sub('', norm(s)) for i, s in src.items() if not header(s)}
    data = {i: s for i, s in data.items() if s}
    if header(q) or not data:
        cols['reason'] = 'status' if header(q) else 'empty'
    else:
        rows = scored(text, data)
        k = step(text)
        def score(i):
            x, old = rows[i]
            return dot(x + [old/10], W['rank']) + W['stepBonus'] * int(k and k == step(data[i]))
        best = ranking(data, score)[:2]
        cols['rerank'] = best
        cues = [int(bool(re.search(pattern, text))) for pattern in CUES]
        symbols = len(re.findall(r'[0-9=+*/∑→∞≠≤≥<>∫^√∈αβγ]', text))
        maxima = [max(x[j] for x, _ in rows.values()) for j in [0, 1, 2, 4, 6, 7, 8, 11]]
        top = sorted((v for _, v in rows.values()), reverse=True) + [0.]
        x = [1, *cues, min(symbols/4, 3), min(len(text)/60, 2),
             *maxima, top[0]/10, (top[0]-top[1])/10]
        if not signal(rows):
            cols['reason'] = 'weak'
        elif dot(x, W['gate']) < 0:
            cols['reason'] = 'scope'
        else:
            cols['selective'] = best
    if len(src) < 2:
        cols.update(selective=[], reason='short')
    return cols


def blocks(record, labels):
    out = {k: v['output'] for k, v in record['events'].items()}
    groups = []
    for k, row in out.items():
        if k.endswith('review'):
            continue
        rev = out.get(k.replace('-merge', '-review'), {})
        values = [row['argument'], rev.get('finding'), rev.get('check')]
        raw = json.dumps(values, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
        groups.append((hashlib.sha256(raw).hexdigest(), k, values))
    result = {}
    for n, (digest, k, values) in enumerate(sorted(groups)):
        key = record['key'] + chr(97+n)
        label = labels.pop(key)
        assert label['fingerprint'] == digest
        main, finding, check = values
        docs = split(main)
        review = split(finding or '') + split(check or '')
        assert len(review) == len(label.get('links', []))
        for tags, lines in [('draft', docs), ('review', review), ('links', docs)]:
            for nums in label.get(tags, []):
                if isinstance(nums, str):
                    assert tags == 'links' and nums in ('H', 'N', 'G')
                    continue
                assert nums == sorted(set(nums))
                assert all(1 <= j <= len(lines) for j in nums)
                if tags == 'links':
                    assert nums
        result[k] = (label, docs, review, len(split(finding or '')))
    return result


def resample(yes, report):
    grouped = {t: [v for key, v in yes if key == t] for t in CASES}
    groups = [(len(v), sum(v)) for v in grouped.values()]
    assert all(n > 0 for n, _ in groups)
    net = sum(v for _, v in yes)
    assert report['net'] == net and report['n'] == len(yes)
    assert report['plus'] == sum(v > 0 for _, v in yes)
    assert report['minus'] == sum(v < 0 for _, v in yes)
    assert report['byTopic'] == {t: [len(g), sum(g)] for t, g in grouped.items()}
    assert report['better'] == sum(d > 0 for _, d in groups)
    assert report['worse'] == sum(d < 0 for _, d in groups)
    assert report['equal'] == sum(d == 0 for _, d in groups)
    close(report['rate'], net / len(yes))
    loo = [(net-d)/(len(yes)-n) for n, d in groups]
    close(min(loo), report['omitOne'][0])
    close(max(loo), report['omitOne'][1])
    state = 192612
    sample = []
    for _ in range(10000):
        ns = ds = 0
        for _ in groups:
            state = (state*1664525+1013904223) % 2**32
            n, d = groups[(state*len(groups)) >> 32]
            ns += n
            ds += d
        sample.append(ds/ns)
    sample.sort()
    close(sample[249], report['interval'][0])
    close(sample[9749], report['interval'][1])


def correct(y, guess):
    return bool(guess and guess[0] in y) if isinstance(y, list) else not guess


def table(items, report):
    for k in METHODS:
        pairs = [(r['target'], r['p'][k]) for r in items]
        local = [(y, x) for y, x in pairs if isinstance(y, list)]
        blanks = [x for y, x in pairs if not isinstance(y, list)]
        hits = sum(correct(y, x) for y, x in local)
        shown = sum(bool(x) for _, x in local)
        unlinked = blanks.count([])
        assert report[k] == dict(n=len(items), local=len(local), first=hits,
            top2=sum(bool(set(x) & set(y)) for y, x in local),
            all2=sum(set(y) <= set(x) for y, x in local),
            missed=len(local)-shown, falseLink=len(blanks)-unlinked,
            unanswerable=len(blanks), correctBlank=unlinked, wrongLocal=shown-hits,
            total=hits+unlinked, suggested=shown+len(blanks)-unlinked), k


def localization(rows, report):
    assert report['n'] == len(rows)
    for tag, counts in report['tags'].items():
        select = [r for r in rows if r['target'] == tag]
        assert counts['n'] == len(select)
        assert counts['shown'] == {k: sum(bool(r['p'][k]) for r in select) for k in METHODS}
    keep = [r for r in rows if r['target'] != 'H']
    assert len(rows) - len(keep) == report['headers']
    assert sum(r['p']['reason'] == 'short' for r in rows) == report['short']
    local = [r for r in keep if isinstance(r['target'], list)]
    table(keep, report['methods'])
    table([r for r in local if len(r['target']) == 1], report['single'])
    table([r for r in local if len(r['target']) > 1], report['multi'])
    for name, col in [('byArm', 'arm'), ('byVariant', 'variant'), ('byField', 'field')]:
        for k, data in report[name].items():
            table([r for r in keep if r[col] == k], data)
    for sample, key in [(keep, 'topicContrast'), (local, 'localContrast')]:
        delta = [(r['topic'], correct(r['target'], r['p']['selective']) -
                  correct(r['target'], r['p']['legacy'])) for r in sample]
        resample(delta, report[key])


def first(s):
    found = re.match(r'\s*首错\s*[=＝]\s*([0-5])(?![0-9])', s)
    return int(found[1]) if found else None


def num_summary(xs, info):
    assert len(xs) == info['n']
    close(sum(xs), info['total'])
    close(statistics.mean(xs), info['mean'])
    close(statistics.median(xs), info['median'])


def accounting(events, cost):
    def section(lines, stats):
        assert stats['n'] == len(lines)
        attempts = [c for _, event in lines for c in event['calls']]
        assert stats['requests'] == len(attempts)
        close(stats['retrySeconds'], sum(c['seconds'] for c in attempts if not c['ok']))
        ok = [c for c in attempts if c['ok']]
        assert len(ok) == len(lines)
        for k, value in stats['tokens'].items():
            assert value == sum(c['usage'][k] for c in ok)
        for col, out in [('seconds', 'wait'), ('turns', 'turns')]:
            num_summary([c[col] for c in ok], stats[out])
    assert len(events) == 234
    section(events, cost['all'])
    for k, row in cost['byRole'].items():
        section([(a, b) for a, b in events if a == k], row)
    for k, row in cost['pipeline'].items():
        section([(a, b) for a, b in events if a in ('attempt', 'explore') or a.startswith(k+'-')], row)


def anchors(topic, valid, blocks, item, step):
    i = step-1 if valid else 0
    def cell(k, field='draft'):
        return blocks[k][0][field][i]
    draft = {k: cell(k) for k in ('attempt', 'explore')}
    refs = []
    for name in item['refs']:
        key = {'P': 'attempt', 'X': 'explore'}[name[0]]
        n = int(name[1:])
        assert 1 <= n <= len(blocks[key][1])
        refs.append(dict(key=name, anchor=n in draft[key]))
    found = any(r['anchor'] for r in refs)
    row = dict(topic=topic, valid=valid, step=step, refs=refs, linked=bool(refs),
               anchored=found, any=any(draft.values()), both=all(draft.values()))
    row.update({k: bool(v) for k, v in draft.items()})
    for role in ROLES:
        row[role] = bool(cell(role+'-merge'))
        row[role+'Review'] = bool(cell(role+'-merge', 'review'))
    if valid:
        row['long'] = bool(cell('long-merge'))
    row['recoverable'] = row['trace'] or found
    return row


def coverage(samples, lengths, errors, report):
    for k, slot in report['bySlot'].items():
        items = [(e['target'], e[k]) for e in errors if k in e]
        assert slot == dict(n=len(items), checked=sum(x == y for x, y in items),
            unknown=sum(y is None for _, y in items), valid=items.count((0, 0)),
            wrong=sum(x == y and x > 0 for x, y in items))
    for valid, field in [(True, 'valid'), (False, 'variant')]:
        info = report[field]
        rows = [r for r in samples if r['valid'] == valid]
        assert len(rows) == info['n'] == (90 if valid else 18)
        for k in info['good']:
            assert sum(r[k] for r in rows) == info['good'][k]
            missing = {r['topic'] for r in rows if not r[k]}
            assert info['complete'][k] == len(CASES) - len(missing)
        for k in info['lengths']:
            num_summary([n for actual, arm, n in lengths if actual == valid and k == arm],
                        info['lengths'][k])
        for k in ROLES:
            assert info['lostFromBoth'][k] == sum(r['both'] and not r[k] for r in rows)
            assert info['restored'][k] == sum(not r[k] and r[k+'Review'] for r in rows)
        assert info['anchorRefs'] == sum(ref['anchor'] for r in rows for ref in r['refs'])
        assert info['refs'] == sum(len(r['refs']) for r in rows)
        assert info['linkOnly'] == sum(r['anchored'] and not r['trace'] for r in rows)
        assert info['linkAndBody'] == sum(r['anchored'] and r['trace'] for r in rows)
        for before, after, key in [('old', 'trace', 'beforeAfter'), ('long', 'trace', 'lengthControl'),
                                   ('oldReview', 'traceReview', 'review')]:
            if key in info:
                resample([(r['topic'], r[after]-r[before]) for r in rows], info[key])



def supplement(samples, lookup, doc):
    excluded = {'A1', 'B5', 'C5', 'C6', 'C3'}
    eligible = [r for r in samples if r['valid'] and r['topic'] not in excluded]
    assert len(eligible) == len(doc['rows']) == 65
    for sample, row in zip(eligible, doc['rows'], strict=True):
        t, i = sample['topic'], sample['step']-1
        assert (row['topic'], row['step'], row['explicit']) == (t, i+1, sample['trace'])
        assert row['refs'] == sample['anchored']
        zeros, hit = 1., False
        for name, role, route in zip('PX', ('attempt', 'explore'), row['routes'], strict=True):
            label, s, _, _ = lookup[t+'r'][role]
            pool = {j: text for j, text in enumerate(s, 1) if not header(text)}
            ids = [int(z['key'][1:]) for z in sample['refs'] if z['key'][0] == name]
            known = label['draft'][i]
            n, k, h = len(pool), len(ids), len(known)
            assert set(ids+known) <= pool.keys()
            scores = scored(CASES[t]['steps'][i], pool)
            top = ranking(pool, lambda j: scores[j][0][3])[:k]
            hit |= bool(set(top) & set(known))
            assert route == dict(route=name, k=k, n=n, support=known, refs=ids, bm25=top)
            zeros *= math.comb(n-h, k) / math.comb(n, k)
        close(row['random'], 1-zeros)
        assert row['bm25'] == hit
    for key, subset in [('all', doc['rows']), ('omitted', [x for x in doc['rows'] if not x['explicit']])]:
        totals = doc[key]
        delta = {}
        for row in subset:
            t = row['topic']
            delta[t] = delta.get(t, 0) + row['refs'] - row['bm25']
        assert totals['n'] == len(subset)
        assert totals['read'] == sum(d['k'] for r in subset for d in r['routes'])
        assert totals['selected'] == sum(any(d['k'] for d in r['routes']) for r in subset)
        assert totals['ref'] == sum(r['refs'] for r in subset)
        assert totals['bm25'] == sum(r['bm25'] for r in subset)
        assert totals['alert'] == sum(bool(r['warning']) for r in subset)
        assert abs(totals['random']-sum(r['random'] for r in subset)) <= 5.1e-7
        assert totals['better'] == sum(d > 0 for d in delta.values())
        assert totals['worse'] == sum(d < 0 for d in delta.values())
        assert totals['same'] == sum(d == 0 for d in delta.values())


def verify():
    trials = sorted(read('responses.json')['trials'], key=lambda r: r['key'])
    labels = {t['key']: t for t in read('labels.json')}
    assert len(labels) == 162
    assert len(trials) == 36 and {r['key'] for r in trials} == {t+s for t in CASES for s in 'rv'}
    samples, events, errors, lengths, reviews, lookup = [], [], [], [], [], {}
    for r in trials:
        key = r['key']
        topic, valid = key[:2], key[2] == 'r'
        lookup[key] = groups = blocks(r, labels)
        events.extend(r['events'].items())
        target = 0 if valid else CASES[topic]['changed']
        score = dict(key=key, target=target)
        for arm in (*ROLES, 'long') if valid else ROLES:
            merge = arm+'-merge'
            text = r['events'][merge]['output']['argument']
            score[arm] = first(text)
            lengths.append((valid, arm, len(text)))
            if arm == 'long':
                continue
            score[arm+'Review'] = first(r['events'][arm+'-review']['output']['finding'])
            lab, docs, comments, boundary = groups[merge]
            for i, q in enumerate(comments):
                p = dict(id=lab['key']+'-'+str(i+1), **predict(q, docs))
                reviews.append(dict(topic=topic, target=lab['links'][i], variant=key[2],
                                    arm=arm, field='finding' if i < boundary else 'check', p=p))
        errors.append(score)
        for step_id in range(1, 6) if valid else (target,):
            samples.append(anchors(topic, valid, groups, r['trace']['items'][step_id-1], step_id))
    assert not labels
    doc = read('results.json')
    assert errors == doc['firstErrors']
    assert samples == doc['anchors']
    for r, p in zip(reviews, doc['predictions'], strict=True):
        assert r['p'] == p, (r['p'], p)
    report = doc['report']
    localization(reviews, report['localization'])
    coverage(samples, lengths, errors, report['coverage'])
    accounting(events, report['cost'])
    supplement(samples, lookup, read('followup.json'))
    print(f"Python verified {len(events)} responses, {len(samples)} criteria, "
          f"{len(reviews)} review sentences across five methods, paired intervals and 65 lookups.")


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Please run with assertions enabled.')
    verify()
