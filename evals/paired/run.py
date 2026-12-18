"""Compare the two built-in modes. Run only on the fixed, public cases."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import random
import sys
import time
from types import SimpleNamespace
from unittest.mock import patch

from transport import call, load, save, MODEL, SEED
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0,str(ROOT))
SPEC = load(HERE/'cases.json')


def problem(row, variant):
    steps = row['steps'].copy()
    if variant:
        steps[row['changed']-1] = row['variant']
    return ("任务是核对给定五步推导。判断首次出现数学错误的步号，无错为0。"
            "核对每步的断言和依据，即使结论为真也要找出中间的错误。允许常规推理省略。"
            "给出决定性的复算或反例。不要把改写后的证明当作原稿。题目为\n"
            +row['question']+"\n"+"\n".join(f"({k}) {s}" for k,s in enumerate(steps,1)))


def schedule():
    items = [(row,b) for row in SPEC for b in [False, True]]
    random.Random(SEED).shuffle(items)
    for i,(row,b) in enumerate(items):
        modes = ('quick','team') if i % 2 == 0 else ('team','quick')
        for mode in modes:
            yield dict(id=row['key']+('v' if b else 'r'), mode=mode, problem=problem(row,b))


def format_prompt(instructions, raw, schema, role):
    slot = 'finding' if role == 'review' else 'argument'
    return ("独立完成给定的数学任务。不要读写文件、联网、使用工具或委派。"
            "仅输出符合所给结构的中文 JSON 对象，不用 Markdown 代码块。"
            "使用简明依据，每个字段不超过400字，禁止空字段。"
            f"为统一记录，{slot} 字段必须以“首错=N”开头，随后解释。"
            "这里 N 指原题所列五步中第一个有数学错误的步号，填阿拉伯数字1到5，无错填0，无法决定填问号。"
            "该数字判断原题五步，不是判断别人的核对意见。若有 verdict 字段，它仍按下面要求审查候选核对稿。"
            "\n角色要求\n"+instructions+"\n输入材料\n"+raw+"\n输出结构\n"+json.dumps(schema,ensure_ascii=False))


def run(out, *, jobs=None, formatter=None):
    """With default arguments, reproduce the frozen 48-round protocol."""
    jobs=list(schedule() if jobs is None else jobs)
    formatter=formatter or format_prompt
    from fastapi.testclient import TestClient
    import main
    import canvas_companion as cc
    import research_lab as lab
    cfg = SimpleNamespace(provider='gemini-cli',base_url='',model=MODEL,api_format='cli',
                          output_mode='json_schema', revision='paired-1')
    with TestClient(main.app,base_url='http://127.0.0.1') as client:
        for index,item in enumerate(jobs,1):
            mode = item['mode']
            folder = out/(item['id']+"-"+mode)
            target = folder/'result.json'
            if target.exists():
                old = load(target)
                assert all(old[k]==v for k,v in item.items()) and old['model']==MODEL
                continue
            if folder.exists() and any(folder.glob('*.calls.json')):
                raise RuntimeError("Interrupted run. Preserve the folder separately before restarting: "+folder.name)
            print(f"Round {index}/{len(jobs)}",folder.name,flush=True)
            folder.mkdir(parents=True,exist_ok=True)
            ledger = {}
            def generate(raw, *, instructions, json_schema, configuration):
                assert configuration is cfg
                role = ('attempt' if '负责主攻' in instructions else 'explore' if '负责探索' in instructions
                        else 'merge' if '负责合稿' in instructions else 'review' if 'proposed_argument' in json.loads(raw) else 'draft')
                assert role not in ledger
                sent = json.loads(raw)
                assert sent.get('exact_problem',sent.get('problem')) == item['problem']
                if role=='review':
                    assert set(sent)=={'exact_problem','proposed_argument'}
                if role in ('attempt','explore','draft'):
                    assert not any(v for k,v in sent.items() if k!='problem')
                prompt = formatter(instructions,raw,json_schema,role)
                typ = {'review':lab.Audit,'merge':lab.MergedDraft}.get(role,lab.Draft)
                def validate(data):
                    return all(t.strip() for t in typ.model_validate(data).model_dump().values())
                limit = 240 if role in ('explore','attempt') else min(
                    720,960-sum(t['seconds'] for p in ledger.values() for t in p['calls']))
                obj, events = call(prompt, json_schema, folder, role, validate,limit)
                save(folder/(role+'.json'),obj)
                ledger[role]={'calls':events, 'input':sorted(sent),
                              'prompt_sha256':hashlib.sha256(prompt.encode()).hexdigest()}
                return json.dumps(obj,ensure_ascii=False)
            with patch.object(lab,'resolve_generation_config',return_value=cfg),patch.object(cc,'generate_text',generate):
                space=client.post('/research/workspaces',json={'title':'短推导核对','intent':'study'})
                space.raise_for_status()
                endpoint='/research/lab/'+space.json()['id']+'/rounds'
                start=time.perf_counter()
                response=client.post(endpoint,json={'mode':mode,'problem':item['problem']})
                wall=round(time.perf_counter()-start,3)
                if response.status_code!=200:
                    raise RuntimeError("Model endpoint error "+str(response.status_code)+" "+folder.name)
                record=response.json()['rounds'][0]
                expected={'attempt','explore','merge','review'} if mode=='team' else {'draft','review'}
                assert set(ledger)==expected and record['audit'] and record['mode']==mode
                assert bool(record.get('roles'))==(mode=='team') and not record.get('sources')
                save(target, {**item,'model':MODEL,'wall':wall,'ledger':ledger,'draft':record['draft'],
                              'audit':record['audit'],'roles':record.get('roles')})
                print('Saved',folder.name,wall,flush=True)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--live',action='store_true',help='Send the public math problems to agy. Uses quota for 144 calls before retries.')
    p.add_argument('--out',type=Path)
    args=p.parse_args()
    if not args.live or not args.out:
        p.print_help()
    else:
        out=args.out.resolve()
        os.environ["MATHPATH_DATA_DIR"]=str(out/"data")
        out.mkdir(parents=True,exist_ok=True)
        run(out)
