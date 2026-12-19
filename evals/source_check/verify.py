"""Independently verify the deletion experiment with the Python text extractor.

No Node runtime, fitting or third-party dependencies. Recalculate each ranking
with integer weights. Check each topic, each equal-work comparison and both
percentile endpoints. The learned rule is read from the shipped coefficients.
"""
from collections import Counter
from decimal import Decimal
from fractions import Fraction
import json
import math
from pathlib import Path
import runpy
import sys

HERE = Path(__file__).resolve().parent
EVALS = HERE.parent
STATIC = EVALS.parent / 'static'
legacy = runpy.run_path(str(EVALS / 'triage/verify.py'))
features, prepare, order = [legacy[k] for k in ('features', 'prepare', 'order')]
weights = legacy['WEIGHTS']
guard = json.loads((STATIC / 'source_model.js').read_text('utf8').split(' = ',1)[1].strip().rstrip(';'))
ranker = json.loads((STATIC / 'claim_model.js').read_text('utf8').split(' = ',1)[1].strip().rstrip(';'),parse_float=Decimal)
margin = int(ranker['margin'] * 10**11)
load = lambda f: json.loads(f.read_text('utf8'))


def scalar(vector):
    return sum(a*b for a,b in zip(vector, weights, strict=True))


train = load(EVALS / 'claim_ranking/features.json')['train']['groups']
hard = sorted(max(scalar(v) for j,v in enumerate(candidates) if j != truth)
              for group in train for truth,*candidates in group)
cutoff = hard[math.ceil(.9*len(hard))-1]
assert len(hard) == 1797


def compute(group, data):
    raw = data['statements']
    docs = [prepare(d) for d in raw]
    for drop in range(-1,12):
        kept = [k for k in range(12) if k!=drop]
        pool = [docs[k] for k in kept]
        for text, target in zip(data['reviews'], data['targets'], strict=True):
            matrix = features(text, pool)
            scores = [scalar(x) for x in matrix]
            first, second = sorted(range(len(pool)), key=lambda j:(-scores[j], order(raw[kept[j]])))[:2]
            best = matrix[first]
            top = scores[first]
            gap = top - scores[second]
            eligible = gap > margin and any(best[j] for j in (1,7,8))
            x = [v/1000 for v in best]+[top/1e11, gap/1e11]
            z = guard['bias'] + sum((v-m)*w/s for v,m,w,s in zip(
                x,guard['mean'],guard['weights'],guard['scale'],strict=True))
            yield dict(group=group, offset=-1 if drop<0 else (drop-target)%12,
                       outcome=('missing' if drop==target else 'correct' if kept[first]==target else 'other'),
                       eligible=eligible, high=eligible and top>=cutoff, cautious=eligible and z>=0,
                       gap=round(gap/1e11,10), first=round(top/1e11,10), learned=round(z,10))


def summary(records):
    def table(rows):
        def hits(selection):
            return sum(r['outcome']=='correct' for r in selection)
        data=dict(n=len(rows),hits=hits(rows))
        for flag in ['eligible','high','cautious']:
            show=[r for r in rows if r[flag]]
            data[flag]=dict(shown=len(show),correct=hits(show))
        return data
    return dict(full=table([r for r in records if r['offset']==-1]),
                missing=table([r for r in records if r['offset']==0]),
                present=table([r for r in records if r['offset']>0]))


def match(a,k,key):
    threshold=sorted((r[key] for r in a),reverse=True)[k-1]
    above=[r for r in a if r[key]>threshold]
    tied=[r for r in a if r[key]==threshold]
    p=Fraction(k-len(above),len(tied))
    count=lambda rows,kind:sum(r['outcome']==kind for r in rows)
    return {m:float(count(above,m)+p*count(tied,m))for m in ('correct','other','missing')}


def grouped(a,key):
    block={}
    for r in a:
        block.setdefault(r[key],[]).append((r['group'],int(r['outcome']=='correct')))
    return [block[v]for v in sorted(block,reverse=True)]


def bootstrap(panels):
    # Each replicate resamples complete topics using a single vector of counts
    # shared by all eleven panels. The cutoffs are recalculated on that multiset.
    state=20261219
    estimates=[]
    def count(blocks):
        available=230
        hits=0
        for members in blocks:
            if len(members)==1:
                i,good=members[0]
                n=counts[i]
                success=good*n
            else:
                n=sum(counts[i]for i,_ in members)
                success=sum(counts[i]*hit for i,hit in members)
            if available<=n:
                return hits+available*success/n
            hits+=success
            available-=n
        return hits
    for b in range(5000):
        counts=[0]*24
        for _ in range(24):
            state=(1664525*state+1013904223)%(1<<32)
            counts[(state*24)>>32]+=1
        estimates.append(sum(count(probe)-count(base)for probe,base in panels)/11)
    estimates.sort()
    return [round(estimates[k],10) for k in (125,4874)]


def verify(folder,label,report):
    topics=load(folder/'samples.json')['rounds']
    blocks=[list(compute(i,q)) for i,q in enumerate(topics)]
    rows=[r for g in blocks for r in g]
    assert len(rows)==3744
    metrics=summary(rows)
    print(label,json.dumps(metrics),flush=True)
    if report is None:
        return
    for key,value in metrics.items():
        assert report[key]==value,(key,report[key],value)
    for i,group in enumerate(blocks):
        assert report['byTopic'][i]==dict(id=topics[i]['id'],**summary(group)),topics[i]['id']
    panels=[]
    avg=Counter()
    def compare(name,values,target):
        for key,v in values.items():
            assert abs(v-target[key])<1e-7,(name,key,v,target[key])
            avg[name,key]+=v
    assert len(report['panels'])==11
    for shift,record in enumerate(report['panels'],1):
        a=[r for r in rows if r['eligible'] and r['offset']in (0,shift)]
        k=min(len(a),230)
        assert k==record['k'] and record['offset']==shift
        panels.append([grouped(a,key)for key in ('learned','gap')])
        for method in ('gap','first','learned'):
            compare(method,match(a,k,method),record['matched'][method])
        gate=Counter(r['outcome']for r in a if r['high'])
        n=sum(gate.values())
        assert n==record['p90']['n']
        compare('gate',{k:gate[k] for k in ('correct','other','missing')},record['p90']['gate'])
        compare('control',match(a,n,'gap'),record['p90']['control'])
    assert all(abs(v/11-report['averages'][m][k])<1e-7 for (m,k),v in avg.items())
    assert abs((avg['learned','correct']-avg['gap','correct'])/11-report['effect'])<1e-7
    ci=bootstrap(panels)
    assert ci==report['interval'],(ci,report['interval'])
    print(label,'verified 24 topics, 11 matched panels, bootstrap interval',ci,flush=True)


if __name__=='__main__':
    if '--dev' in sys.argv:
        verify(EVALS/'triage','dev',None)
    else:
        result=load(HERE/'results.json')
        assert abs(result['cutoff']-cutoff/1e11)<1e-8
        verify(EVALS/'triage','dev',result['dev'])
        verify(HERE,'validation',result['validation'])
