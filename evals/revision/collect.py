"""Collect through the application, or replay the published requests offline.

No account, model generation, or external data during replay. Live collection
requires a separate directory, the public task set, and explicit --live.
"""
from __future__ import annotations

import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import random
import sys
import tempfile
from types import SimpleNamespace
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(HERE.parent/'paired'), str(ROOT)]
from run import format_prompt, problem
from transport import load, save, call, MODEL
import merge_trace

CASES = load(HERE/'cases.json')
SEED = 192612
LONG = '请尽可能写得详细具体，充分利用可用篇幅，argument 以 240 至 360 字为宜。'
SHARED = ('attempt', 'explore')


def schedule():
    rng = random.Random(SEED)
    items = [(c,v) for c in CASES for v in [False,True]]
    rng.shuffle(items)
    for i,(case,variant) in enumerate(items):
        order = ['old','trace'] if i%2==0 else ['trace','old']
        if not variant:
            order.insert(rng.randrange(1,3),'long')
        yield case['key']+('v' if variant else 'r'),problem(case,variant),order


def request(key, role, prompt, schema, cls, folder, replay):
    digest = sha256(prompt.encode('utf-8')).hexdigest()
    output = folder/(key+'.json')

    def validate(obj):
        return all(s.strip() for s in cls.model_validate(obj).model_dump().values())

    if replay is not None or output.exists():
        saved = replay[key] if replay is not None else load(output)
        assert saved['prompt']==digest and validate(saved['output']),key
        return saved
    print('Request', key, flush=True)
    folder.mkdir(parents=True,exist_ok=True)
    log = folder/(key+'.calls.json')
    earlier = folder/(key+'.failures.json')
    failed = load(earlier) if earlier.exists() else []
    if log.exists():
        previous = load(log)
        if any(e['ok'] for e in previous):
            raise RuntimeError('An uncopied successful answer needs recovery: '+key)
        failed += previous
        save(earlier,failed)
        log.unlink()
    obj, events = call(prompt,schema,folder,key,validate,720)
    record = dict(prompt=digest,output=cls.model_validate(obj).model_dump(),calls=failed+events)
    save(output,record)
    return record


def trial(client, code, text, arms, out, replay):
    import canvas_companion as cc
    import research_lab as lab
    cfg = SimpleNamespace(provider='gemini-cli',base_url='',model=MODEL,api_format='cli',
                          output_mode='json_schema',revision='paired-1')
    ledger, saved = {}, {}
    events = None if replay is None else replay['events']
    assert len(merge_trace.outline(text))==5
    folder=out/code
    for arm in arms:
        seen=set()

        def generate(raw, *, instructions, json_schema, configuration):
            assert configuration is cfg
            payload=json.loads(raw)
            if 'proposed_argument' in payload:
                role='review'
                assert payload==dict(exact_problem=text,proposed_argument={
                    k:ledger[arm+'-merge']['output'][k] for k in lab.Draft.model_fields})
            elif 'attempt' in payload:
                role='merge'
                expected=dict(exact_problem=text,background='',
                              **{r:ledger[r]['output'] for r in SHARED})
                assert payload==(merge_trace.index_drafts(expected) if arm=='trace' else expected)
                assert instructions==lab.MERGE+{'trace':merge_trace.instruction(5),'long':LONG,'old':''}[arm]+lab.BOUNDARY
            else:
                assert payload==dict(problem=text,background='',prior_attempts=[],
                                     previous_check=None,previous_route=None)
                role={lab.PROVE+lab.BOUNDARY:'attempt',lab.EXPLORE+lab.BOUNDARY:'explore'}[instructions]
            assert role not in seen
            seen.add(role)
            key=role if role in SHARED else arm+'-'+role
            prompt=format_prompt(instructions,raw,json_schema,role)
            cls={'review':lab.Audit,'merge':lab.MergedDraft}.get(role,lab.Draft)
            if key in ledger:
                assert role in SHARED and ledger[key]['prompt']==sha256(prompt.encode()).hexdigest()
            else:
                ledger[key]=request(key,role,prompt,json_schema,cls,folder,events)
            return json.dumps(ledger[key]['output'],ensure_ascii=False)

        with patch.object(lab,'resolve_generation_config',return_value=cfg),patch.object(cc,'generate_text',generate):
            if arm=='long':
                packet=dict(exact_problem=text,background='',**{r:ledger[r]['output'] for r in SHARED})
                value=lab.model_value(packet,lab.MERGE+LONG+lab.BOUNDARY,lab.MergedDraft,cfg)
                assert value==ledger['long-merge']['output'] and seen=={'merge'}
                continue
            space=client.post('/research/workspaces',json={'title':'逐步依据复查','intent':'study'})
            space.raise_for_status()
            response=client.post('/research/lab/'+space.json()['id']+'/rounds',
                            json={'problem':text,'mode':'team','trace_steps':arm=='trace'})
            response.raise_for_status()
            row=response.json()['rounds'][0]
            assert seen=={'attempt','explore','merge','review'} and row['audit'] and not row['sources']
            assert bool(row.get('trace'))==(arm=='trace')
            assert all(row['roles'][r]==ledger[r]['output'] for r in SHARED)
            assert row['audit']==ledger[arm+'-review']['output']
            assert {**row['draft'],'decision':row['roles']['decision']}==ledger[arm+'-merge']['output']
            if arm=='trace':
                saved=row['trace']
    return dict(key=code,problem=text,order=arms,events={k:ledger[k] for k in sorted(ledger)},trace=saved)


def run(place, live, appdata=None):
    os.environ['MATHPATH_DATA_DIR']=str(appdata or place/'data')
    from fastapi.testclient import TestClient
    import main
    records=[]
    archive=None if live else load(HERE/'responses.json')
    if not live:
        assert archive['model']==MODEL and len(archive['trials'])==36
    with TestClient(main.app,base_url='http://127.0.0.1') as client:
        for i,(code,text,arms) in enumerate(schedule()):
            prior=None if live else archive['trials'][i]
            if live:
                print('Case',i+1,'/ 36',code,arms,flush=True)
            record=trial(client,code,text,arms,place,prior)
            if live:
                save(place/code/'trial.json',record)
            else:
                assert record==prior,code
            records.append(record)
    assert sum(len(r['events']) for r in records)==234
    if live:
        save(place/'responses.json',{'model':MODEL,'trials':records})
    print('Checked 36 input texts, 72 paired round outputs and 18 additional merges. 234 unique requests.')


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    choice=p.add_mutually_exclusive_group(required=True)
    choice.add_argument('--live',action='store_true',help='Uses the configured agy subscription. 234 calls before retries.')
    choice.add_argument('--replay',action='store_true',help='No model calls. Recreate prompts through FastAPI.')
    p.add_argument('--out',type=Path)
    args=p.parse_args()
    if args.live:
        if not args.out or args.out.resolve().is_relative_to(ROOT):
            p.error('Use a private --out directory outside the checkout.')
        args.out.mkdir(exist_ok=True,parents=True)
        with tempfile.TemporaryDirectory(prefix='mathpath-step-app-') as t:
            # Use a new application workspace on every resume. Reuse the exact
            # successful request records kept under --out, never regenerate a response.
            location=args.out.resolve()
            run(location,True,t)
    else:
        with tempfile.TemporaryDirectory(prefix='mathpath-step-replay-') as tmp:
            run(Path(tmp),False)
