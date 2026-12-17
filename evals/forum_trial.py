"""Run a fixed public exercise through the real forum endpoint, in an isolated project.

Requires locally signed-in Codex and Gemini CLI. No global MathPath profile is loaded.
A new thread uses six quota-consuming text generations. No action without --live.
"""
import argparse
import json
import os
from pathlib import Path
import sys
import time
from uuid import UUID

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
CASES={
    'reading':('一句话，两种读法','只知道“每位同学都读过一本书”，能否断定存在一本全班同学都读过的书？假设班级非空，“一本”表示至少一本。区分两种量词顺序，指出各自含义，并给出能区分它们的例子。',
               '写出两种可能的自然语言读法及逻辑式，说明蕴含方向。','用两个同学和两本书区分两种读法，再提供无歧义的中文改写。'),
    'metric':('分类评估','二分类器在语料上有 90% 的准确率。仅凭这句话，能否断定它找回了大部分正例？在恰有 10 个正例和 90 个负例的同一批文本上，给出两种准确率都为 90% 而正类召回率相差最大的预测结果。',
              '用准确率、召回率的定义求两个极端，证明差距最大。','从全部预测为负类的基线出发，逐项核实两个混淆矩阵。'),
    'handshake':('握手问题','聚会上至少有两个人。任意两人最多握手一次，不与自己握手。一定有两个人握手次数相同吗？请说明理由。',
                 '从每人可能的握手次数入手，说明哪些值不能同时出现。',
                 '先检查人数最少的情形，再尝试用另一种方法或反设找出关键限制。'),
    'limit':('函数极限','闭区间上的连续函数列若逐点收敛，极限函数一定连续吗？如不成立，请给反例和一个能保证连续的充分条件。',
             '用区间 [0,1] 上的幂函数检验原命题，说明极限在端点的表现。',
             '从量词先后找出误用的步骤，说明增加怎样的条件可以修正。'),
    'matrix':('矩阵平方','对于同阶实方阵 A 和 B，(A+B)²=A²+2AB+B² 总是成立吗？给出成立的充要条件，并在不成立时举例。',
              '逐项展开并给出充要条件。','用只有一个非零元的二阶矩阵构造反例，逐项核验。'),
    'path':('最短路','一张有限有向图的边长都非负。起点到终点有路径。能否保证存在一条不重复顶点的最短路？每条最短游走都不重复顶点吗？',
            '通过删去回路讨论是否存在简单最短路。','考察零权环，区分存在和任意。'),
}
SEATS={'attempt':'codex-cli','explore':'gemini-cli','merge':'codex-cli','review':'gemini-cli'}
REVERSED={k:('gemini-cli' if v=='codex-cli' else 'codex-cli') for k,v in SEATS.items()}


def assignment(name):
    return REVERSED if name=='metric' else SEATS


def run(name,out):
    out.mkdir(parents=True,exist_ok=True)
    os.environ['MATHPATH_DATA_DIR']=str((out/'data').resolve())
    os.environ.pop('MATHPATH_DESKTOP',None)
    from fastapi.testclient import TestClient
    import main
    import research_memory
    if not research_memory.root().resolve().is_relative_to((out/'data').resolve()):
        raise SystemExit('Expected an isolated local workspace')
    title,problem,a,b=CASES[name]
    body={'mode':'forum','problem':problem,'assignments':assignment(name),'focus':{'attempt':a,'explore':b}}
    marker=out/'case.json'
    with TestClient(main.app,base_url='http://127.0.0.1') as client:
        if marker.exists():
            case=json.loads(marker.read_bytes())
            if case['case']!=name or case['body']!=body:
                raise SystemExit('Output is reserved for a different case.')
            wid=str(UUID(case['workspace']))
        else:
            reply=client.post('/research/workspaces',json={'title':title,'intent':'study'})
            reply.raise_for_status()
            wid=reply.json()['id']
            marker.write_text(json.dumps({'case':name,'workspace':wid,'body':body},ensure_ascii=False),encoding='utf-8')
        path='/research/lab/'+wid
        print(name,'starting',flush=True)
        start=time.perf_counter()
        reply=client.post(path+'/rounds',json=body)
        elapsed=round(time.perf_counter()-start,2)
        if reply.status_code!=200:
            print('Request',reply.status_code,reply.json().get('detail'),flush=True)
            for thread in client.get(path).json().get('discussions',[]):
                print('Saved',list(thread['posts']),flush=True)
            raise SystemExit(1)
        row=next(r for r in reversed(reply.json()['rounds']) if r.get('forum'))
        thread=row['forum']
        posts=thread['posts']
        assert len(posts)==6 and row.get('audit')
        assert posts['review']['parents']==['merge']
        for seat in ('attempt','explore'):
            r=posts[seat+'_reply']
            original=posts[r['parents'][0]]['data']['argument']
            assert r['data']['quote'] in original
        # Only the public problem, task descriptions and model posts are needed for replay.
        snapshot={k:thread[k] for k in ('problem','roles','posts')}
        target=out/'discussion.json'
        if not target.exists():
            target.write_text(json.dumps(snapshot,ensure_ascii=False,indent=2),encoding='utf-8')
        print(name,'complete',elapsed,'seconds this request',row['audit']['verdict'],flush=True)


if __name__=='__main__':
    arg=argparse.ArgumentParser(description=__doc__)
    arg.add_argument('--case',choices=sorted(CASES),required=True)
    arg.add_argument('--out',type=Path)
    arg.add_argument('--live',action='store_true')
    a=arg.parse_args()
    if a.live:
        run(a.case,(a.out or ROOT/'evals/results/forum'/a.case).resolve())
    else:
        arg.print_help()
