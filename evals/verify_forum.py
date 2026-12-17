"""Offline checks for the six public discussion examples. No provider or key required.

The import command accepts only these exercise prompts and the preselected providers.
Inspect every model text manually before publishing. This checks evidence links and
concrete witnesses. It does not certify a generated proof or count human feedback.
"""
import argparse
from collections import Counter
from itertools import combinations, product
import json
from pathlib import Path
import re

from forum_trial import CASES, ROOT, assignment

TARGET = ROOT / 'web/forum_examples.json'
MODELS = {'codex-cli':'gpt-6.3-astra','gemini-cli':'gemini-4-neon-medium'}
ROLES = ('attempt','explore','merge','review')
PARTS = ('attempt','explore','attempt_reply','explore_reply','merge','review')
KEYS = {'attempt':('route','argument','dependency'),'explore':('route','argument','dependency'),
        'merge':('route','argument','dependency','decision'),'review':('verdict','finding','check','next_step'),
        'reply':('quote','stance','reason','action')}


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def inspect(item):
    name = item['id']
    title,problem,a,b = CASES[name]
    require(set(item)=={'id','title','problem','roles','posts'},name+' metadata')
    require((item['title'], item['problem'])==(title,problem),name+' prompt')
    posts,roles = item['posts'],item['roles']
    require(tuple(posts)==PARTS and set(roles)==set(ROLES),name+' stages')
    for key in ROLES:
        r=roles[key]
        require(set(r)=={'name','task','provider','model'},name+' role fields')
        require(r['provider']==assignment(name)[key] and r['model']==MODELS[r['provider']],name+' provider')
    require((roles['attempt']['task'],roles['explore']['task'])==(a,b),name+' tasks')
    for k,p in posts.items():
        role=k.split('_')[0]
        reply=k.endswith('_reply')
        expected={'id','role','parents','data','seconds'}
        require(set(p)==(expected|{'location'} if reply else expected),name+' post fields')
        require((p['id'],p['role'])==(k,role) and p['seconds']>0,name+' post identity')
        d=p['data']
        require(set(d)==set(KEYS['reply' if reply else k]),name+' output keys')
        require(all(isinstance(x,str) and x.strip() for x in d.values()),name+' outputs')
        if reply:
            other='explore' if role=='attempt' else 'attempt'
            require(p['parents']==[other],name+' reply target')
            original=posts[other]['data']['argument']
            q=d['quote']
            matches=[i for i in range(len(original)) if original.startswith(q,i)]
            require(bool(matches) and p['location']=={'char_start':matches[0],'char_end':matches[0]+len(q),
                                                     'quote_matches':len(matches)}, name+' quote position')
            require(d['stance'] in ('use','repair','question'),name+' stance')
        else:
            require(p['parents']=={'merge':list(PARTS[:4]),'review':['merge']}.get(k,[]),name+' inputs')
    require(posts['review']['data']['verdict'] in ('gap','counterexample_candidate','survived_check'),name+' verdict')
    require(not re.search(r'(?i)https?://|[a-z]:\\|[\w.]+@[\w.]+\.|(?:sk-|ghp_)[\w-]{12,}',
                          json.dumps(item,ensure_ascii=False)),name+' unexpected reference')


def witnesses(index):
    # These independent checks refer to the actual public final drafts.
    def check(name,*parts):
        text=index[name]['posts']['merge']['data']['argument'].replace(' ','')
        require(all(v in text for v in parts),name+' witness drift')
    check('reading','(1,0)','(0,1)','①真而②假')
    readings=list(product((0,1),repeat=4))
    separate=[]
    for i,j,k,l in readings:
        each=(i or j) and (k or l)
        shared=(i and k) or (j and l)
        require(not shared or each,'entailment')
        if each and not shared:
            separate.append((i,j,k,l))
    require((1,0,0,1) in separate,'reading counterexample')
    check('metric','TP=0、FN=10、TN=90、FP=0','TP=10、FN=0、TN=80、FP=10')
    hits=[tp for tp in range(11) for tn in range(91) if tp+tn==90]
    require((min(hits),max(hits))==(0,10),'recall extremes')
    check('handshake','0与n−1不能同时出现')
    graphs=0
    for n in range(2,7):
        edges=list(combinations(range(n),2))
        for mask in range(1<<len(edges)):
            degrees=[0]*n
            for i,(a,b) in enumerate(edges):
                if mask>>i & 1:
                    degrees[a]+=1
                    degrees[b]+=1
            require(len(set(degrees))<n,'distinct degrees')
            graphs+=1
    check('matrix','A=[[1,0],[0,0]]','B=[[0,1],[0,0]]','[[1,1],[0,0]]','[[1,2],[0,0]]')
    def mul(a,b):
        return tuple(sum(a[2*i+k]*b[j+2*k] for k in (0,1)) for i in (0,1) for j in (0,1))
    def add(*ms):
        return tuple(map(sum,zip(*ms)))
    def rhs(a,b):
        return add(mul(a,a),mul(a,b),mul(a,b),mul(b,b))
    def lhs(a,b):
        return mul(add(a,b),add(a,b))
    m,n=(1,0,0,0),(0,1,0,0)
    require(lhs(m,n)==(1,1,0,0) and rhs(m,n)==(1,2,0,0),'matrix witness')
    matrices=list(product((-1,0,1),repeat=4))
    for a,b in product(matrices,repeat=2):
        require((lhs(a,b)==rhs(a,b))==(mul(a,b)==mul(b,a)),'commutator')
    check('path','s→a、a→s、a→t','0、0、1','s→a→s→a→t')
    costs={'sa':0,'as':0,'at':1}
    for w in ('sat','sasat'):
        require(sum(costs[w[k:k+2]] for k in range(len(w)-1))==1,'walk length')
    require([w for w in costs if w.endswith('t')]==['at'] and min(costs.values())>=0,'walk lower bound')
    # Finite sanity checks only. The analytical limit needs the written argument.
    check('limit','xⁿ','1处不连续','一致收敛','<ε/3')
    for n in range(1,21):
        x=0.5**(1/n)
        require(x<1 and abs(x**n-0.5)<1e-12 and 1**n==1,'moving point')
    return {'reading_tables':len(readings),'feasible_counts':len(hits),'simple_graphs':graphs,
            'matrix_pairs':len(matrices)**2,'walks':2,'power_spot_checks':20}


def verify(rows):
    index={t['id']:t for t in rows}
    require(set(index)==set(CASES) and len(rows)==len(CASES),'missing or duplicate cases')
    for t in rows:
        inspect(t)
    replies=[p for t in rows for p in t['posts'].values() if 'location' in p]
    return {'topics':len(rows),'posts':sum(len(t['posts']) for t in rows),'quotes_checked':len(replies),
            'unique_quotes':sum(p['location']['quote_matches']==1 for p in replies),
            'stances':dict(Counter(p['data']['stance'] for p in replies)),'witness_checks':witnesses(index)}


if __name__=='__main__':
    arg=argparse.ArgumentParser(description=__doc__)
    arg.add_argument('--from-reviewed',type=Path,help='rebuild from manually reviewed <case>/discussion.json files')
    args=arg.parse_args()
    if args.from_reviewed:
        data=[dict(id=k,title=v[0],**json.loads((args.from_reviewed/k/'discussion.json').read_bytes()))
              for k,v in CASES.items()]
        verify(data)
        TARGET.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8',newline='\n')
    print(json.dumps(verify(json.loads(TARGET.read_bytes())),indent=2))
