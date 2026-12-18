"""Optional, follow-up construction tasks. By default verify published results offline."""

from __future__ import annotations

import argparse
from collections import Counter
from itertools import combinations, permutations
import json
import os
from pathlib import Path
import random
import re
import tempfile

import run as app
from transport import load, save, MODEL, SEED

HERE = Path(__file__).resolve().parent
ORDERS = list(permutations(["quick1", "team", "quick2"]))


def canonical(points, n):
    """Rotate each possible initial point to zero, in both orientations."""
    return min(tuple(sorted((sign*(v-anchor)) % n for v in points))
               for sign in (-1, 1) for anchor in points)


def lengths(points, n):
    return [min(abs(x-y), n-abs(x-y)) for x,y in combinations(points, 2)]


def design():
    rng=random.Random(SEED)
    records=[]
    for n in (31,37,47):
        possible=[]
        for values in combinations(range(1,n),4):
            subset=(0,*values)
            if canonical(subset,n)==subset:
                possible.append(sum(1 << (x-1) for x in set(lengths(subset,n))))
        for lo,hi in [(2,4),(8,14)]:
            k=(n-1)//4+int(lo==8)
            for draw in range(1,501):
                blue=sorted(rng.sample(range(1,n//2+1),k))
                mask=sum(1 << (x-1) for x in blue)
                hits=[p for p in possible if not p & ~mask]
                if lo<=len(hits)<=hi and min(x.bit_count() for x in hits)>=5:
                    records.append(dict(key=f"G{len(records)+1}",n=n,blue=blue,classes=len(hits),draw=draw))
                    break
            else:
                raise AssertionError("No rule in this stratum")
    return records


def enumerate_gaps(rule):
    """Independent generation via clockwise gaps. Does not invoke canonical() or lengths()."""
    n=rule['n']
    allowed={s for d in rule['blue'] for s in (d,n-d)}
    seen=set()
    for edges in combinations(range(1,n),4):
        points=(0,*edges)
        if any(b-a not in allowed for a,b in combinations(points,2)):
            continue
        gaps=tuple(b-a for a,b in zip(points,(*edges,n)))
        seen.add(min(g[i:]+g[:i] for g in (gaps,gaps[::-1]) for i in range(5)))
    return seen


def prompt(rule):
    return (f"将编号0到{rule['n']-1}的顶点沿圆周排列。两点距离为编号差的绝对值与其对{rule['n']}的补数的较小者。"
            f"距离属于集合{{{','.join(map(str,rule['blue']))}}}的边涂蓝，其余涂红。"
            "有人猜测此规则下不存在五点两两以蓝边相连。请尽可能给出两组本质不同的反例。"
            "一组反例是五个不同顶点，十条边全蓝。若两组可通过整体旋转或镜像后旋转重合，只算一种。"
            "给出各组点号，核对距离并说明如何区分。可将某个点转到0。如只找到一组就只给一组，不要猜测其他反例。")


def jobs(rules):
    # All six possible orders occur exactly once. IDs and solution counts stay outside model inputs.
    assert len(rules)==6
    for rule,order in zip(rules,ORDERS):
        for leg in order:
            yield {'id':rule['key']+'-'+leg,'mode':'team' if leg=='team' else 'quick','problem':prompt(rule)}


def format_sets(instructions,raw,schema,role):
    slot='finding' if role=='review' else 'argument'
    return ("请独立解答数学任务。不要读写文件、联网、使用工具或委派。只用简明的中文和整数。"
            "仅输出符合给定结构的单个 JSON 对象，字段都必须有内容。不用 Markdown。"
            f"为统一记录，{slot} 字段必须先写“候选=”再写一个合法的 JSON 嵌套数组，"
            "内含零至两个整数数组，每个内层数组按顺序列出五个顶点。没有把握可交空列表。"
            "写完列表后再简述关键核对依据，每个字段不超过400字。"
            "复核时只在列表中保留你检查后认可的组，可以补充或修正。verdict 若存在，仍判断候选稿是否经受住核查。"
            "\n角色要求\n"+instructions+"\n输入材料\n"+raw+"\n输出结构\n"+json.dumps(schema,ensure_ascii=False))


def analyze(s,rule):
    prefix=re.match(r'^\s*候选\s*[=＝]\s*',s)
    if not prefix:
        return {'validFormat':False,'groups':[]}
    try:
        values,_=json.JSONDecoder().raw_decode(s[prefix.end():])
    except ValueError:
        return {'validFormat':False,'groups':[]}
    if not isinstance(values,list) or len(values)>2:
        return {'validFormat':False,'groups':[]}
    groups=[]
    n=rule['n']
    for candidate in values:
        valid=(isinstance(candidate,list) and len(candidate)==5 and
               all(type(x)is int and 0<=x<n for x in candidate) and len(set(candidate))==5)
        if not valid:
            groups.append({'valid':False,'reason':'not five distinct vertices in range'})
            continue
        distances=lengths(candidate,n)
        red=sum(x not in rule['blue'] for x in distances)
        normal=canonical(candidate,n)
        groups.append({'valid':red==0,'points':candidate,'distances':distances,
                       'red':red,'orbit':list(normal)})
    return {'validFormat':True,'groups':groups}


def accepted(parsed):
    return {tuple(c['orbit']) for c in parsed['groups'] if c['valid']}


def score(rules,rows):
    assert design()==rules and len(rows)==18
    output=[]
    for rule in rules:
        assert len(enumerate_gaps(rule))==rule['classes']
    for row,config in zip(rows,jobs(rules),strict=True):
        assert all(row[k]==v for k,v in config.items()) and row['model']==MODEL
        assert set(row)=={'id','mode','problem','model','wall','ledger','roles','draft','audit'}
        code,leg=row['id'].split('-')
        rule=next(r for r in rules if r['key']==code)
        expected={'attempt','explore','merge','review'} if row['mode']=='team' else {'draft','review'}
        assert set(row['ledger'])==expected
        assert set(row['ledger']['review']['input'])=={'exact_problem','proposed_argument'}
        calls=[event for step in row['ledger'].values() for event in step['calls']]
        assert sum(c['ok'] for c in calls)==len(expected)
        assert sum(c['seconds'] for c in calls)<=961
        final=analyze(row['audit']['finding'],rule)
        draft=analyze(row['draft']['argument'],rule)
        later=accepted(final)
        earlier=accepted(draft)
        output.append(dict(id=row['id'],leg=leg,case=code,wall=row['wall'],
                           calls=len(calls),retries=len(calls)-len(expected),
                           tokens=sum(c['usage']['total_tokens'] for c in calls if c['ok']),
                           final=final,draft=draft,count=len(later),before=len(earlier),
                           repaired=len(later-earlier),lost=len(earlier-later)))
    trials=[]
    for rule in rules:
        g={r['leg']:r for r in output if r['case']==rule['key']}
        one,two=[accepted(g[k]['final']) for k in ('quick1','quick2')]
        candidates=one|two
        trials.append(dict(key=rule['key'],orbits=rule['classes'],quick1=len(one),quick2=len(two),
                           team=g['team']['count'],pooled=min(2,len(candidates)),
                           quickRepeatOverlap=len(one&two),uncappedPool=len(candidates)))
    overall={}
    for name in ['quick1','quick2','pooled','team']:
        legs={'quick1','quick2'} if name=='pooled' else {name}
        selected=[r for r in output if r['leg'] in legs]
        counts=Counter(g[name] for g in trials)
        overall[name]=dict(total=counts[1]+counts[2]*2,atLeastOne=6-counts[0],both=counts[2],
                           tokens=sum(x['tokens'] for x in selected),
                           calls=sum(x['calls'] for x in selected),retries=sum(x['retries'] for x in selected),
                           seconds=round(sum(x['wall'] for x in selected),3),
                           unreadable=sum(not x['final']['validFormat'] for x in selected),
                           invalid=sum(not p['valid'] for x in selected for p in x['final']['groups']))
    return dict(overall=overall,trials=trials,rows=output)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--design',type=Path)
    parser.add_argument('--rules',type=Path,default=HERE/'rules.json')
    parser.add_argument('--live',action='store_true',help='Send public problems to agy, using quota for 48 calls before retries.')
    parser.add_argument('--out',type=Path)
    parser.add_argument('--collect',type=Path)
    parser.add_argument('--responses',type=Path,default=HERE/'witnesses.json')
    parser.add_argument('--results',type=Path,default=HERE/'construction-results.json')
    parser.add_argument('--write',action='store_true')
    parser.add_argument('--replay',action='store_true')
    args=parser.parse_args()
    if args.design:
        rules=design()
        assert all(len(enumerate_gaps(g))==g['classes'] for g in rules)
        save(args.design,rules)
        print('Rule capacities',[(r['key'],r['classes']) for r in rules])
        raise SystemExit()
    rules=load(args.rules)
    if args.live:
        if not args.out:
            parser.error('Run with a new --out folder')
        assert rules==design()
        folder=args.out.resolve()
        folder.mkdir(parents=True,exist_ok=True)
        os.environ['MATHPATH_DATA_DIR']=str(folder/'data')
        app.run(folder,jobs=jobs(rules),formatter=format_sets)
        raise SystemExit()
    if args.collect:
        rows=[load(args.collect/(t['id']+'-'+t['mode'])/'result.json') for t in jobs(rules)]
    else:
        rows=load(args.responses)
    out=score(rules,rows)
    if args.write:
        if args.collect:save(args.responses,rows)
        save(args.results,out)
    else:
        assert out==load(args.results)
    if args.replay:
        from verify_trace import verify
        with tempfile.TemporaryDirectory(prefix='mathpath-check-',ignore_cleanup_errors=True) as temp:
            verify(rows,temp,jobs=jobs(rules),formatter=format_sets)
    print(json.dumps({'overall':out['overall'],'trials':out['trials']},indent=2))
