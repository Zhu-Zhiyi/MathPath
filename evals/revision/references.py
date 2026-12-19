"""Arithmetic, indexing and counterexample checks. This is not a proof checker."""
from fractions import Fraction as F
from itertools import combinations, permutations, product
from math import comb, factorial
from pathlib import Path
from collections import Counter
from collect import CASES, schedule, problem, merge_trace, load, HERE


def check():
    assert len(CASES)==18
    assert {row['key'] for row in CASES}=={c+str(i) for c in 'ABC' for i in range(1,7)}
    assert not {c['question'] for c in CASES}&{c['question'] for c in load(HERE.parent/'paired/cases.json')}
    jobs=list(schedule())
    assert len(jobs)==len(set(text for _,text,_ in jobs))==36
    assert sum(order[0]=='old' for _,_,order in jobs)==18
    for c in CASES:
        assert len(c['steps'])==len(c['criteria'])==5
        assert all(s.strip() for s in [c['question'],c['variant'],c['check'],*c['steps'],*c['criteria']])
        a,b=[merge_trace.outline(problem(c,v)) for v in (False,True)]
        assert len(a)==len(b)==5
        assert [i for (i,t),(_,u) in zip(a,b) if t!=u]==[c['changed']]
    # A1: compare two last terms for n=1,m=3 and test the correct finite sum.
    for n in range(1,9):
        for m in range(n+2,n+7):
            z=sum(F(1,k*(k+2)) for k in range(n+1,m+1))
            front=F(1,n+1)+F(1,n+2)
            assert z==(front-F(1,m+1)-F(1,m+2))/2
            assert z!=(front-F(1,m)-F(1,m+1))/2
    assert F(2,5)>F(1,4)  # A2, n=2 x=1
    # A3 at x=0 the integrand is constant zero. The proposed t/(1+tx) is not.
    assert F(1,1+1*0)!=0
    assert F(2**3-2,6)==1!=F(2,3)  # A4
    x=F(5)
    assert ((x+4/x)/2-2)/(x-2)**2==1/(2*x)!=1/x**2  # A5
    x=F(1,2)
    assert 3*x*(1-x)>1-x and abs(3-6*x)<=3  # A6; |3-6t|<=3 on [0,1].
    for x,y,z in product(range(-2,3),repeat=3):
        q=x*x+4*x*y+3*y*y+2*y*z+2*z*z
        assert q==(x+2*y)**2-(y-z)**2+3*z*z
        if y: assert q!=(x+2*y)**2+y*y+2*y*z+2*z*z  # B1
    # B2. Coefficients in basis 1, alpha with alpha^2=-1-alpha.
    def mul(x,y):
        a,b=x;c,d=y
        return (a*c-b*d,a*d+b*c-b*d)
    def power(x,k):
        y=(1,0)
        for _ in range(k):
            y=mul(y,x)
        return y
    assert power((1,1),8)==power((0,1),16)==(0,1)!=power((0,1),2)
    swap=(1,0,2,3,4)
    central=[s for s in permutations(range(5)) if all(s[swap[i]]==swap[s[i]] for i in range(5))]
    assert swap in central and len(central)==12 and all(set(s[:2])=={0,1} for s in central)
    # B4. Multiply [[2,1],[1,1]] explicitly.
    a,b,c,d=1,0,0,1
    traces=[]
    for k in range(5):
        traces.append(a+d)
        a,b,c,d=2*a+b,a+b,2*c+d,c+d
        if k==1: assert a!=3*2+1
    assert traces==[2,3,7,18,47]
    d=[1,1,4]
    nz={(i,j):d[i]-d[j] for i,j in product(range(3),repeat=2) if d[i]!=d[j]}
    assert nz=={(0,2):-3,(1,2):-3,(2,0):3,(2,1):3}  # B5. E13 and E31 differ.
    assert (1-F(1,2))-F(1,2)==0!=1-0 and [k for k in range(4) if (-1)**k==-1]==[1,3]
    # C1. Enumerate allowed paths and verify the reflection is bijective.
    paths=set(combinations(range(10),5))
    images=[]
    for path in paths:
        diff=0
        for i in range(10):
            diff+=1 if i in path else -1
            if diff==1:
                images.append(tuple(k for k in range(10) if (k in path)!=(k<=i)))
                break
    assert len(paths)-len(images)==42 and len(set(images))==len(images)==comb(10,4)
    assert set(images)==set(combinations(range(10),4))
    values=[sum(a==b for a,b in combinations(r,2)) for r in product(range(4),repeat=3)]
    mu=F(sum(values),len(values))
    assert sum((v-mu)**2 for v in values)/len(values)==F(9,16)
    assert F(values.count(3),len(values))==F(1,16)!=F(1,4)**3
    assert Counter(sum(i<5 for i in p) for p in combinations(range(9),4) if
                   sum(i<5 for i in p)%2==0)=={0:1,2:60,4:5}
    joint=Counter((abs(p[0]-p[1])==1,abs(p[2]-p[3])==1) for p in permutations(range(7)))
    assert joint[False,False]==2640 and F(joint[True,True],factorial(7))==F(2,21)!=F(4,49)
    walk=Counter({0:1})
    for i in range(4):
        walk=Counter({j:sum(n for k,n in walk.items() if j!=k) for j in range(4)})
        if i==1:assert F(walk[0],3**2)==F(1,3)!=F(1,4)
    assert F(walk[0],3**4)==F(7,27)
    # C6. y=m*x+b, with exactly three lines through O.
    lines=[(0,0),(1,0),(2,0),(3,1),(4,4),(5,11)]
    increments=[]
    for i,(m,b) in enumerate(lines):
        xs={F(a-b,m-n) for n,a in lines[:i]}
        increments.append(len(xs)+1)
    assert increments==[1,2,2,4,5,6] and sum(increments)+1==21
    print('18 paired references, variant positions and arithmetic witnesses checked.')


if __name__=='__main__':
    check()
