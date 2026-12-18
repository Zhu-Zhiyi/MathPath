"""Reconstruct every prompt through the application without generating new content.

Use the experiment environment in README.md. The verifier uses an empty
data directory. It replays saved public responses only when the prompt hash
matches, and compares the persisted records. It cannot authenticate a provider
or reproduce the original latency.
"""
from __future__ import annotations
from hashlib import sha256
import argparse
import json
import os
from pathlib import Path
import tempfile
from types import SimpleNamespace
from unittest.mock import patch

from run import MODEL, HERE, format_prompt, schedule
from transport import load


def verify(rows, directory, *, jobs=None, formatter=None):
    jobs=list(schedule() if jobs is None else jobs)
    formatter=formatter or format_prompt
    os.environ['MATHPATH_DATA_DIR']=directory
    from fastapi.testclient import TestClient
    import main
    import canvas_companion as cc
    import research_lab as lab
    cfg=SimpleNamespace(provider='gemini-cli',base_url='',model=MODEL,api_format='cli',
                        output_mode='json_schema',revision='paired-1')
    count=0
    with TestClient(main.app,base_url='http://127.0.0.1') as client:
        for data,spec in zip(rows,jobs,strict=True):
            assert all(data[k]==v for k,v in spec.items()) and data['model']==MODEL
            seen={}
            def answer(raw, *, instructions, json_schema, configuration):
                assert configuration is cfg
                payload=json.loads(raw)
                if 'proposed_argument' in payload:
                    name='review'
                    assert payload=={'exact_problem':spec['problem'],'proposed_argument':data['draft']}
                    saved=data['audit']
                elif 'attempt' in payload:
                    name='merge'
                    assert payload=={'exact_problem':spec['problem'],'background':'',
                                    'attempt':data['roles']['attempt'],'explore':data['roles']['explore']}
                    saved={**data['draft'],'decision':data['roles']['decision']}
                else:
                    assert payload==dict(problem=spec['problem'],background='',prior_attempts=[],
                                         previous_check=None, previous_route=None)
                    if spec['mode']=='quick':
                        name='draft'
                        saved=data['draft']
                    else:
                        name='attempt' if instructions==lab.PROVE+lab.BOUNDARY else 'explore'
                        saved=data['roles'][name]
                prompt=formatter(instructions,raw,json_schema,name)
                digest=sha256(prompt.encode()).hexdigest()
                assert name not in seen and digest==data['ledger'][name]['prompt_sha256'],(name,data['id'])
                seen[name]=digest
                return json.dumps(saved,ensure_ascii=False)
            with patch.object(lab,'resolve_generation_config',return_value=cfg), \
                 patch.object(cc,'generate_text',answer):
                space=client.post('/research/workspaces',json={'title':'离线核对','intent':'study'})
                space.raise_for_status()
                result=client.post('/research/lab/'+space.json()['id']+'/rounds',
                                   json={'problem':spec['problem'],'mode':spec['mode']})
                result.raise_for_status()
                returned=result.json()['rounds'][0]
                assert set(seen)==set(data['ledger'])
                assert all(data[k]==returned[k] for k in ('problem','draft','roles','mode','audit'))
                count+=len(seen)
    assert count==sum(2 if s['mode']=='quick' else 4 for s in jobs)
    print(f'Reconstructed {count} prompt hashes and {len(rows)} application records without external requests.')


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--responses',type=Path,default=HERE/'responses.json')
    args=p.parse_args()
    with tempfile.TemporaryDirectory(prefix='mathpath-trace-',ignore_cleanup_errors=True) as temp:
        verify(load(args.responses),temp)
