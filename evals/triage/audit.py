"""Rebuild the source map and verify the digests of the normalized generation pairs.

No model calls. The ledger documents local collection, not provider provenance.
"""
from __future__ import annotations
import argparse
from hashlib import sha256
import json
from pathlib import Path
import random
import re
import tempfile

from collect import HERE, KEYS, TOPICS, SEED, MODEL, export, load, save, statements, comments
from transport import COUNTERS


def digest(text):
    return sha256(text.encode('utf8')).hexdigest()


def fingerprint(rows):
    # Stable order s01..s12. Normalization is the one used in collect.export.
    return digest(json.dumps(rows,ensure_ascii=False,separators=(',',':')))


def clean(t):
    return re.sub(r'(?<![a-zA-Z0-9_])s(?:0[1-9]|1[0-2])(?![a-zA-Z0-9_])',' ',t,flags=re.I).strip()


def record(source):
    logs=[]
    for n,topic in enumerate(TOPICS,1):
        folder=source/f'T{n:02d}'
        a,b=[load(folder/(k+'.json')) for k in ('statements','reviews')]
        pairs=[[clean(a[k]),clean(b[k])] for k in KEYS]
        calls=[load(folder/(key+'.calls.json')) for key in ('statements','reviews')]
        logs.append({'id':folder.name,'source_sha256':fingerprint(pairs),
                     'input_order':list(a),'prompts_sha256':[digest(statements(topic)),digest(comments(a))],
                     'normalized':[sum(x!=clean(x) for x in d.values()) for d in (a,b)],'calls':calls})
    return logs


def audit(logs,corpus):
    assert corpus['seed']==SEED and corpus['model']==MODEL
    assert len(corpus['rounds'])==len(TOPICS)==len(logs)==24
    rng=random.Random(SEED)
    attempts=tokens=0
    for n,(g,m,topic) in enumerate(zip(corpus['rounds'],logs,TOPICS),1):
        assert g['topic']==topic and g['id']==m['id']==f'T{n:02d}'
        left,right=KEYS.copy(),KEYS.copy()
        rng.shuffle(left)
        rng.shuffle(right)
        assert [left[j] for j in g['targets']]==right
        assert len(g['statements'])==len(g['reviews'])==12
        pairs=[[g['statements'][left.index(k)],g['reviews'][right.index(k)]] for k in KEYS]
        assert fingerprint(pairs)==m['source_sha256'],g['id']
        assert sorted(m['input_order'])==KEYS and m['prompts_sha256'][0]==digest(statements(topic))
        if not m['normalized'][0]:
            lines={k:pairs[KEYS.index(k)][0] for k in m['input_order']}
            assert digest(comments(lines))==m['prompts_sha256'][1]
        assert len(m['calls'])==2
        for events in m['calls']:
            assert 1<=len(events)<=3 and [c['ok'] for c in events]==[False]*(len(events)-1)+[True]
            for c in events:
                assert c.keys()<={'ok','usage','reason','seconds','turns'} and c['seconds']>0
                if 'reason' in c:
                    assert re.fullmatch(r'[A-Za-z0-9 \-]+',c['reason'])
            u=events[-1]['usage']
            assert set(u)==set(COUNTERS) and all(type(v) is int and v>=0 for v in u.values())
            assert u['input_tokens']+u['output_tokens']==u['total_tokens']
            attempts+=len(events)
            tokens+=u['total_tokens']
    print('24 original pair digests and 288 shuffled targets checked.',
          attempts,'CLI calls,',attempts-48,'retries,',tokens,'reported tokens on success.')


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--data',type=Path,default=HERE/'samples.json')
    p.add_argument('--ledger',type=Path,default=HERE/'ledger.json')
    p.add_argument('--from-run',type=Path,help='Create a ledger from a new local collection.')
    args=p.parse_args()
    corpus=load(args.data)
    if args.from_run:
        with tempfile.TemporaryDirectory() as tmp:
            original=Path(tmp)/'export.json'
            export(args.from_run,original)
            assert corpus==load(original)
        logs=record(args.from_run)
        audit(logs,corpus)
        if args.ledger.exists() and load(args.ledger)!=logs:
            raise ValueError('Use a new ledger filename for new material')
        save(args.ledger,logs)
    else:
        audit(load(args.ledger),corpus)
