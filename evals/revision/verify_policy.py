"""Repeat the supplementary matched-display ranking comparison in Python."""
from verify import (W, PREFIX, norm, step, dot, header, scored, ranking,
                    predict, read, blocks, resample)

METHODS = ('base', 'bm25', 'trained', 'deployed')


def compare(q, src):
    selected = predict(q, src)['selective']
    if not selected:
        return {name: [] for name in METHODS}
    body = {i: PREFIX.sub('', norm(s)) for i, s in enumerate(src, 1) if not header(s)}
    body = {i: s for i, s in body.items() if s}
    query = PREFIX.sub('', norm(q))
    rows = scored(query, body)

    def score(i):
        x, a = rows[i]
        return dot(x+[a/10], W['rank'])
    same = step(query)
    picks = dict(base=ranking(body, lambda i: rows[i][1])[:2],
                 bm25=ranking(body, lambda i: rows[i][0][3])[:2],
                 trained=ranking(body, score)[:2],
                 deployed=ranking(body, lambda i: score(i)+int(same and step(body[i]) == same))[:2])
    assert picks['deployed'] == selected
    return picks


def check():
    trials = sorted(read('responses.json')['trials'], key=lambda r: r['key'])
    labels = {t['key']: t for t in read('labels.json')}
    all_rows = []
    for trial in trials:
        data = blocks(trial, labels)
        for arm in ['old', 'trace']:
            tag, src, comments, _ = data[arm+'-merge']
            for i, (q, target) in enumerate(zip(comments, tag['links'], strict=True), 1):
                if not isinstance(target, list):
                    continue
                picks = compare(q, src)
                all_rows.append(dict(id=tag['key']+'-'+str(i), topic=trial['key'][:2], arm=arm,
                                     show=bool(picks['deployed']), target=target, **picks))
    assert not labels
    output = read('policy.json')
    assert all_rows == output['rows']
    for subset, keep in [('overall', lambda n: True), ('one', lambda n: n == 1), ('many', lambda n: n > 1)]:
        sample = [r for r in all_rows if keep(len(r['target']))]
        s = output[subset]
        assert len(sample) == s['n'] and s['offered'] == sum(r['show'] for r in sample)
        for name in METHODS:
            for width, field in [(1, 'first'), (2, 'top2')]:
                n = sum(bool(set(r[name][:width]) & set(r['target'])) for r in sample)
                assert n == s['methods'][name][field]
    for name in METHODS[:-1]:
        differences = [(r['topic'], (r['deployed'][0] in r['target'])-(r[name][0] in r['target'])
                        if r['show'] else 0) for r in all_rows]
        resample(differences, output['relative'+('BM25' if name == 'bm25' else name.title())])
    print('Matched-display decisions verified:', len(all_rows), 'local queries across four rankers.')


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Please run with assertions enabled.')
    check()
