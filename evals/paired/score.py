"""Offline exact-match and cost audit. No model, private data or FastAPI required."""
from __future__ import annotations

import argparse
from collections import Counter
from hashlib import sha256
from itertools import combinations
import json
import math
from pathlib import Path
import re
import statistics

from run import SPEC, schedule, problem
from transport import COUNTERS, MODEL, load, save

HERE = Path(__file__).resolve().parent
KEY = {row["key"]+suffix:target for row in SPEC for suffix,target in [('v',row['changed']),('r',0)]}
ENTRY = re.compile(r"^\s*首错\s*[=＝]\s*([0-5])(?!\d)")
MODES = ('quick','team')


def prediction(text):
    # Only the leading label counts. No guesses from the verdict or later text.
    x=ENTRY.match(text)
    return int(x[1]) if x else None


def references():
    assert len(SPEC)==12 and len(KEY)==24
    assert Counter(k[0] for k in KEY)=={'A':8,'B':8,'C':8}
    for g in SPEC:
        assert len(g["steps"])==5 and 1<=g["changed"]<=5 and g["witness"]
        a,b=[problem(g,v).splitlines() for v in (False,True)]
        assert [k for k,(x,y) in enumerate(zip(a,b)) if x!=y]==[g["changed"]+1]
    # Independent numerical checks of witnesses and combinatorial reference counts.
    assert 1/4>math.exp(-3/2)  # A1 at n=2, t=1
    assert (-1)**1*math.comb(2,1)!=-1  # B2 at m=-1
    solutions={(a,b) for a in range(12) for b in range(12) if (4*a+6*b-2)%12==0}
    assert len(solutions)==24 and (2,1) in solutions and 2%6!=5
    orbits={min(tuple(sorted((j+k)%12 for j in pts)) for k in range(12))
            for pts in combinations(range(12),4)}
    assert len(orbits)==43
    assert sum(sum(x+1 in pts for x in pts)==2 for pts in combinations(range(11),5))==210
    red={1,3,5,7,9,10,12,13,14,18,23}
    distances=[min(j-i,47+i-j) for i,j in combinations([0,2,4,21,43],2)]
    assert distances==[2,4,21,4,2,19,6,17,8,22] and red.isdisjoint(distances)
    assert statistics.pvariance(sum(i<=4 for i in pts) for pts in combinations(range(1,10),3))==5/9
    return True


def summarize_entry(row):
    mode=row['mode']
    assert set(row)=={'id','mode','problem','model','wall','ledger','roles','draft','audit'}
    assert row['model']==MODEL and row['wall']>0
    assert set(row['audit'])=={'finding','verdict','check','next_step'}
    assert row['audit']['verdict'] in ('gap','counterexample_candidate','survived_check')
    assert set(row['draft'])=={'route','argument','dependency'}
    if mode=='team':
        assert set(row['roles'])=={'attempt','explore','decision'}
        assert all(set(row['roles'][role])==set(row['draft']) for role in ('attempt','explore'))
    else:
        assert row['roles'] is None
    steps=row['ledger']
    expected=['attempt','explore','merge','review'] if mode=='team' else ['draft','review']
    assert set(steps)==set(expected)
    calls=[]
    duration={}
    for name in expected:
        leg=steps[name]
        assert set(leg)=={'prompt_sha256','calls','input'}
        assert re.fullmatch('[0-9a-f]{64}',leg['prompt_sha256'])
        fields=sorted(['exact_problem','proposed_argument'] if name=='review' else
                      ['attempt','explore','exact_problem','background'] if name=='merge' else
                      ['problem','prior_attempts','background','previous_check','previous_route'])
        assert leg['input']==fields
        attempts=leg['calls']
        assert 1<=len(attempts)<=3 and attempts[-1]['ok'] and not any(c['ok'] for c in attempts[:-1])
        for c in attempts:
            assert set(c)<={'ok','seconds','usage','turns','reason'} and c['seconds']>0
            if c['ok']:
                assert set(c['usage'])==set(COUNTERS)
                u=c['usage']
                assert all(type(u[k])==int and u[k]>=0 for k in COUNTERS)
                assert u['total_tokens']==u['input_tokens']+u['output_tokens']
        calls.extend(attempts)
        duration[name]=sum(c['seconds'] for c in attempts)
    work=sum(duration.values())
    assert work<=961
    critical=work-(min(duration['attempt'],duration['explore']) if mode=='team' else 0)
    assert critical<=row['wall']+.05
    gold=KEY[row['id']]
    first=prediction(row['draft']['argument'])
    final=prediction(row['audit']['finding'])
    return dict(id=row['id'], mode=mode, target=gold,draft=first, final=final,
                draftOK=first==gold,ok=final==gold,wall=row['wall'],calls=len(calls),
                retries=len(calls)-len(steps),serviceSeconds=round(work,3),
                **{k:sum(c['usage'][k] for c in calls if c['ok']) for k in COUNTERS})


def summarize(rows):
    n=len(rows)
    assert n==len(KEY)
    good=[r for r in rows if not r['target']]
    bad=[r for r in rows if r['target']]
    correct={r['id'] for r in rows if r['ok']}
    return dict(n=n,hits=len(correct),correctOriginal=sum(r['ok'] for r in good),
                falseAlarms=sum(r['final'] not in (0,None) for r in good),
                localized=sum(r['ok'] for r in bad),missed=sum(r['final']==0 for r in bad),
                mislocalized=sum(r['final'] not in (0,None,r['target']) for r in bad),
                missing=sum(r['final'] is None for r in rows),
                both=sum(g['key']+'r' in correct and g['key']+'v' in correct for g in SPEC),
                draftHits=sum(r['draftOK'] for r in rows),draftMissing=sum(r['draft'] is None for r in rows),
                repaired=sum(r['ok'] and not r['draftOK'] for r in rows),
                spoiled=sum(not r['ok'] and r['draftOK'] for r in rows),
                meanSeconds=round(statistics.mean(r['wall'] for r in rows),3),
                medianSeconds=round(statistics.median(r['wall'] for r in rows),3),
                **{k:round(sum(r[k] for r in rows),3) for k in ('calls','retries','wall','serviceSeconds',*COUNTERS)})


def score(raw):
    references()
    assert len(raw)==48 and len({(r['id'],r['mode']) for r in raw})==48
    specs=list(schedule())
    assert all(all(r[k]==v for k,v in t.items()) for r,t in zip(raw,specs))
    assert Counter(r['mode'] for r in raw[::2])=={'quick':12,'team':12}
    assert len({sha256(r['problem'].encode()).hexdigest() for r in raw})==24
    cases=[summarize_entry(r) for r in raw]
    q,t=({r['id']:r for r in cases if r['mode']==m} for m in MODES)
    assert set(q)==set(t)==set(KEY)
    result={m:summarize(list(data.values())) for m,data in zip(MODES,[q,t])}
    result['comparison']={
        'bothCorrect':sum(q[k]['ok'] and t[k]['ok'] for k in KEY),
        'neither':sum(not (q[k]['ok'] or t[k]['ok']) for k in KEY),
        'quickOnly':[k for k in KEY if q[k]['ok'] and not t[k]['ok']],
        'teamOnly':[k for k in KEY if t[k]['ok'] and not q[k]['ok']],
        'quickFaster':sum(q[k]['wall']<t[k]['wall'] for k in KEY),
        'teamFaster':sum(q[k]['wall']>t[k]['wall'] for k in KEY),
        'wallRatio':round(result['team']['wall']/result['quick']['wall'],4),
        'reportedTokensRatio':round(result['team']['total_tokens']/result['quick']['total_tokens'],4)}
    result['cases']=cases
    return result


def blind(raw):
    rows=[]
    for r in raw:
        sample={k:r['audit'][k] for k in ('finding','check')}
        sample['id']=r['id']
        sample['key']=sha256(json.dumps(sample,ensure_ascii=False,sort_keys=True).encode()).hexdigest()[:12]
        rows.append(sample)
    return sorted(rows,key=lambda t:t['key'])


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--collect',type=Path,help='Read an isolated directory from run.py')
    p.add_argument('--responses',type=Path,default=HERE/'responses.json')
    p.add_argument('--results',type=Path,default=HERE/'results.json')
    p.add_argument('--blind',type=Path,help='Export reviews without mode or timing')
    p.add_argument('--write',action='store_true',help='Explicitly save validated JSON outputs')
    p.add_argument('--references',action='store_true')
    args=p.parse_args()
    if args.references:
        assert references()
        print('Checked the 12 pairs, edit sites and finite witnesses.')
        raise SystemExit(0)
    if args.collect:
        files=[args.collect/(s['id']+'-'+s['mode'])/'result.json' for s in schedule()]
        raw=[load(f) for f in files if f.exists()]
    else:
        raw=load(args.responses)
    if args.blind:
        save(args.blind,blind(raw))
    result=score(raw)
    if args.write:
        if args.collect:
            save(args.responses,raw)
        save(args.results,result)
    else:
        assert result==load(args.results)
    print(json.dumps({k:v for k,v in result.items() if k!='cases'},indent=2))
