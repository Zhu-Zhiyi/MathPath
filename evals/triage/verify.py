"""Second implementation for the fresh 12-by-12 records, using Python stdlib.

Rebuild feature vectors from the distributed text. Verify both assignments and
every exclusion cost by subset DP, with no Hungarian algorithm or JS runtime.
A published choice is used only to disambiguate ties AFTER checking optimality.
"""
from __future__ import annotations

from collections import Counter
from functools import lru_cache
from pathlib import Path
from decimal import Decimal
from fractions import Fraction
import argparse
import json
import math
import re
import unicodedata

HERE = Path(__file__).resolve().parent
SOURCE = (HERE.parents[1]/"static/claim_model.js").read_text(encoding="utf-8")
WEIGHTS = [int(v*10**8) for v in json.loads(SOURCE.split(" = ",1)[1].strip().rstrip(";"),
                                               parse_float=Decimal)["weights"]]


def norm(s):
    text=unicodedata.normalize("NFKC",s).lower()
    return " ".join(re.sub("[‐‑‒–—−]","-",text).split())


def prepare(text):
    s=norm(text)
    chars=''.join(c for c in s if unicodedata.category(c)[0] in "NL")
    grams=[[chars[i:i+j] for i in range(len(chars)-j+1)] for j in range(1,5)]
    named=[(c,unicodedata.name(c,'')) for c in s if ord(c)>127]
    greek=[c for c,name in named if name.startswith("GREEK ")]
    han=[c for c,name in named if name.startswith(("CJK UNIFIED IDEOGRAPH","CJK COMPATIBILITY IDEOGRAPH")) or c=='〇']
    return [*grams,grams[0]+grams[1],
            re.findall(r'[0-9]+(?:\.[0-9]+)?',s),
            re.findall(r'[a-z]+[0-9_]*',s)+greek,
            [c for c in s if c in "=<>≠≤≥∑∏∆∈⊆∪∩∀∃→⇒×±∞∫^+*/-"],
            re.findall(r'[a-z]+[0-9]*|[0-9]+',s)+greek+han]


def order(text):
    h=2166136261
    for char in norm(text):
        h=((h^ord(char))*16777619)&0xffffffff
    return h,text


def cos(a,b,df,n):
    def vector(seq):
        v={t:(1+math.log(count))*(1+math.log((n+1)/(1+df[t]))) for t,count in Counter(seq).items()}
        return v,math.sqrt(sum(w*w for w in v.values()))
    x,u=vector(a)
    y,v=vector(b)
    if not u or not v:
        return 0
    return sum(t*y.get(k,0) for k,t in x.items())/(u*v)


def similarity(a,b,directed=False):
    x,y=set(a),set(b)
    common=len(x&y)
    return 0 if not common else common/len(x) if directed else 2*common/(len(x)+len(y))


def features(query,docs):
    q=prepare(query)
    n=len(docs)
    df={k:Counter(w for d in docs for w in set(d[k])) for k in [0,1,2,4]}
    rare=[w for w in q[1] if df[1][w]==1]
    avg=sum(len(d[4]) for d in docs)/n
    bm=[]
    for d in docs:
        f=Counter(d[4])
        adjustment=1.2*(.25+.75*len(d[4])/(avg or 1))
        bm.append(sum(math.log((n+1)/(df[4][t]+.5))*2.2*f[t]/(f[t]+adjustment)
                      for t in dict.fromkeys(q[4]) if f[t]))
    result=[]
    for i,d in enumerate(docs):
        values=[cos(q[j],d[j],df[j],n) for j in (0,1,2)]
        values.extend([bm[i]/(max(bm) or 1),similarity(q[1],d[1],True),similarity(d[1],q[1],True),
                       *[similarity(q[j],d[j]) for j in (3,5,6,7,8)],similarity(rare,d[1],True)])
        result.append([math.floor(x*1000+.5) for x in values])
    return result


def certify(mat,assignment):
    """Best score over all permutations, then over permutations excluding each chosen edge."""
    n=len(mat)
    assert 2<=n<=15 and sorted(assignment)==list(range(n))
    assert all(len(row)==n for row in mat)
    @lru_cache(None)
    def tail(mask):
        i=mask.bit_count()
        return 0 if i==n else max(mat[i][j]+tail(mask|(1<<j)) for j in range(n) if not mask&(1<<j))
    best=tail(0)
    assert sum(row[j] for row,j in zip(mat,assignment))==best
    prefix={0:0}
    loss=[]
    for i,row in enumerate(mat):
        after={}
        cost=None
        for mask,score in prefix.items():
            for j,value in enumerate(row):
                bit=1<<j
                if mask&bit:
                    continue
                total=score+value
                dest=mask|bit
                if dest not in after or total>after[dest]:
                    after[dest]=total
                if assignment[i]!=j:
                    delta=best-total-tail(dest)
                    cost=min(cost,delta) if cost is not None else delta
        assert cost is not None and cost>=0
        loss.append(cost)
        prefix=after
    assert prefix[(1<<n)-1]==best
    return loss


def measure(data,prediction):
    docs=data['statements']
    n=len(docs)
    sentences=[prepare(s) for s in docs]
    x=[features(s,sentences) for s in data['reviews']]
    assert all(len(v)==len(WEIGHTS) for r in x for v in r)
    scores=[[sum(w*t for w,t in zip(WEIGHTS,v)) for v in r] for r in x]
    lexical=[[v[1] for v in r] for r in x]
    learned=prediction['ranker']
    other=prediction['tfidf']
    loss=certify(scores,learned)
    other_loss=certify(lexical,other)
    rows=set(range(n))
    order_by_text=sorted(rows,key=lambda i:order(docs[i]))
    existing=set()
    for i,j in enumerate(learned):
        if not loss[i] or not any(x[i][j][k] for k in (1,7,8)) or j!=max(order_by_text,key=scores[i].__getitem__):
            existing.add(i)
    rest=rows-existing
    disagree={i for i in rows if learned[i]!=other[i]}
    extra=rest&disagree
    cheap=sorted(rest,key=lambda i:(loss[i],i))[:len(extra)]
    assert sorted(extra)==prediction['extra'] and cheap==prediction['closest']
    # Ground truth is consulted only here, outside feature extraction and selection.
    truth=data["targets"]
    assert sorted(truth)==list(range(n))
    err={i for i in rows if learned[i]!=truth[i]}
    expected=Fraction(len(extra)*len(rest&err),len(rest)) if rest else Fraction()
    return dict(n=n,errors=len(err),lexicalErrors=sum(i!=j for i,j in zip(other,truth)),
                ties=loss.count(0),lexicalTies=other_loss.count(0),
                disagreement=len(disagree),disagreementErrors=len(disagree&err),
                existing=len(existing),existingErrors=len(existing&err),
                pool=len(rest),poolErrors=len(rest&err),extra=len(extra),added=len(extra&err),
                extraCorrect=len(extra-err),expected=expected,closest=len(set(cheap)&err),overlap=len(set(cheap)&extra))


def verify(source,results):
    samples=json.loads(source.read_text('utf-8'))['rounds']
    report=json.loads(results.read_text('utf-8'))['fresh']
    assert len(samples)==len(report['records'])==len(report['predictions'])==24
    total=Counter()
    improvements=[]
    for s,p,r in zip(samples,report['predictions'],report['records']):
        assert s['id']==p['id']
        counts=measure(s,p)
        total.update(counts)
        improvements.append(counts['added']-counts['expected'])
        assert set(counts)==set(r)
        for k,v in counts.items():
            assert abs(float(v)-r[k])<1e-7,(s['id'],k,v,r[k])
    for k,v in total.items():
        assert abs(float(v)-report['primary'][k])<1e-7,(k,v)
    # Independent replay of the fixed record-level resampling using exact fractions.
    state=20261218
    n=len(improvements)
    distribution=[]
    for _ in range(5000):
        delta=Fraction()
        for _ in range(n):
            state=(1664525*state+1013904223)%(2**32)
            delta+=improvements[(state*n)//(2**32)]
        distribution.append(delta)
    distribution.sort()
    assert abs(float(sum(improvements))-report['primary']['gain'])<1e-7
    assert all(abs(float(distribution[j])-x)<1e-7 for j,x in
               zip((125,4874),report['primary']['gainBootstrap95'],strict=True))
    print("24 records, 288 alignments checked from text by subset DP.")
    print("Additional checks:",total['extra'],"mismatches:",total['added'],
          "within-record random expectation:",float(total['expected']),"by exclusion loss:",total['closest'])


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--data',type=Path,default=HERE/'samples.json')
    ap.add_argument('--results',type=Path,default=HERE/'results.json')
    args=ap.parse_args()
    verify(args.data,args.results)
