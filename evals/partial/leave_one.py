"""Leave out each review once with the original full set of statements.
Usage: python -B evals/partial/leave_one.py
No generation, fitting, external packages or network.
"""
from pathlib import Path
from fractions import Fraction
from decimal import Decimal
import sys, json, runpy
repo=Path(__file__).resolve().parents[2]
match=runpy.run_path(str(repo/'evals/verify_alignment.py'))['assignment']
raw=(repo/'static/claim_model.js').read_text('utf8')
model=json.loads(raw.split(' = ',1)[1].strip().rstrip(';'),parse_float=Decimal)
weights=[int(x*10**8) for x in model['weights']]
data=json.loads((repo/'evals/claim_ranking/features.json').read_text('utf8'))
assert data['scale']==1000 and len(weights)==12
out={}
for split,expected in (('transfer',(442,318,377)),('teaching',(66,49,56))):
    rec=[]
    for i,g in enumerate(data[split]['groups'],1):
        n=len(g)
        assert sorted(r[0]for r in g)==list(range(n))
        scores=[[sum(x*w for x,w in zip(vec,weights,strict=True)) for vec in r[1:]]for r in g]
        ind=[row.index(max(row)) for row in scores]
        full=match(scores)[0]
        a=b=c=d=e=0
        for dropped in range(n):
            keep=[r for r in range(n)if r!=dropped]
            matrix=[scores[r] for r in keep]+[[0]*n]
            choice,best=match(matrix)
            rev,other=match([row[::-1]for row in matrix[::-1]])
            rev=[n-1-j for j in rev[::-1]]
            assert best==other
            for r,j,k in zip(keep,choice[:-1],rev[:-1],strict=True):
                y=g[r][0]
                a+=ind[r]==y
                b+=j==y
                c+=k==y
                d+=j==y!=ind[r]
                e+=ind[r]==y!=j
        assert b-a==d-e
        assert a==(n-1)*sum(j==r[0] for j,r in zip(ind,g,strict=True))
        rec.append(dict(group=i,n=n,single=a,hits=b,reverse=c,fix=d,breaks=e,full=sum(j==r[0] for j,r in zip(full,g,strict=True))))
    total=sum(x['n']for x in rec)
    avg=lambda key:sum((Fraction(x[key],x['n']-1)for x in rec),Fraction(0))
    assert (total,avg('single'),sum(x['full'] for x in rec))==expected
    rates={k:round(float(100*avg(k)/total),5)for k in ('single','hits','reverse','fix','breaks')}
    out[split]=dict(queries=total,groups=len(rec),rates=rates,improved=sum(r['hits']>r['single']for r in rec),
        same=sum(r['hits']==r['single']for r in rec),worse=sum(r['hits']<r['single']for r in rec),rows=rec)
assert out==json.loads(Path(__file__).with_name("historical.json").read_text(encoding="utf-8"))
if "--json" in sys.argv:
    print(json.dumps(out,indent=2))
else:
    for key,d in out.items():
        print(key, d["groups"], "records", d["queries"], "reviews", d["rates"])
