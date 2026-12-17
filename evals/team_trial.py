"""Optional live smoke test. Only the fixed, public combinatorics exercise goes to Gemini CLI.

No existing MathPath workspace or settings are loaded. The adapter replaces the model
transport, not the route handler, role logic, response validation, or persistence.
A fresh run makes four paid or quota-consuming generations. No human feedback is collected.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
from types import SimpleNamespace
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
PROBLEM = (
    '将 0 至 42 围成一圈，两点的圆周距离为 min(|i-j|,43-|i-j|)。'
    '距离属于 S={1,2,4,6,7,9,11,12,14,15,19,20} 的边涂红，其余涂蓝。'
    '有人说只要没有全红的五点组，这个候选就完全避免了单色五点组。'
    '请判断这个候选能否达到目标，给出可手算的五点见证或严格说明，'
    '逐对列出十条边的距离，说明这能否判定其他染色。不要声称实际做过枚举。'
)


def solve(exe: str, model: str, out: Path):
    if not Path(exe).is_file():
        raise SystemExit('Install and sign in to the official Gemini CLI (agy) or specify --agy.')
    out.mkdir(parents=True, exist_ok=True)
    os.environ['MATHPATH_DATA_DIR'] = str((out/'data').resolve())
    from fastapi.testclient import TestClient
    import main
    import canvas_companion as cc
    import research_lab as lab
    cfg = SimpleNamespace(provider='gemini-cli', base_url='', model=model,
                          api_format='cli', output_mode='json_schema', revision='live-team-test')
    counts = {}
    def generate(raw, *, instructions, json_schema, configuration):
        assert configuration is cfg
        role = ('attempt' if '负责主攻' in instructions else 'explore' if '负责探索' in instructions
                else 'merge' if '负责合稿' in instructions else 'review')
        sent = json.loads(raw)
        if role == 'review':
            assert set(sent) == {'exact_problem','proposed_argument'}
        prompt = ('你是数学模型。不要读写文件，不要调用任何工具或其他智能体，不要使用网络。只在文字中推理。'
                  '用中文简短作答。输出单个 JSON 对象，不使用 Markdown 代码块。每个字段必须有实质内容，'
                  '推导最多 500 字，其余每个字段最多 200 字。\n'+instructions+'\n材料\n'+raw+
                  '\n必须满足以下 JSON Schema\n'+json.dumps(json_schema,ensure_ascii=False))
        start = time.perf_counter()
        # Each process is isolated in an empty directory with no project material.
        with tempfile.TemporaryDirectory(prefix='mathpath-public-trial-') as temp:
            args = [exe, '--sandbox','--disable-slash-commands','--model',model,'--print-timeout','180s',
                    '--output-format','json','--json-schema',json.dumps(json_schema,ensure_ascii=False),'--print',prompt]
            result = subprocess.run(args, cwd=temp, capture_output=True, timeout=210,
                                    creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        if result.returncode:
            print(role,'CLI error',result.returncode,flush=True)
            raise RuntimeError('Model process failed')
        envelope = json.loads(result.stdout.decode('utf-8-sig'))
        data = envelope.get('structured_output')
        if envelope.get('status')!='SUCCESS' or not isinstance(data,dict):
            print(role,'no validated object returned',flush=True)
            raise RuntimeError('Model did not return structured output')
        counts[role]={'seconds':round(time.perf_counter()-start,2),'input_fields':sorted(sent),
                      'output_fields':sorted(data) if isinstance(data,dict) else []}
        (out/(role+'.json')).write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf-8')
        print(role,counts[role],flush=True)
        return json.dumps(data,ensure_ascii=False)
    with TestClient(main.app,base_url='http://127.0.0.1') as client, \
            patch.object(lab,'resolve_generation_config',return_value=cfg),patch.object(cc,'generate_text',generate):
        space=client.post('/research/workspaces',json={'title':'五点组验证测试','intent':'study'})
        space.raise_for_status()
        endpoint='/research/lab/'+space.json()['id']+'/rounds'
        t=time.perf_counter()
        response=client.post(endpoint,json={'mode':'team','problem':PROBLEM})
        wall=round(time.perf_counter()-t,2)
        if response.status_code!=200:
            print('Request failed',response.status_code,response.json().get('detail',''))
            raise SystemExit(1)
        r=response.json()['rounds'][0]
        assert r['roles']['attempt'] and r['roles']['explore'] and r['roles']['decision'] and r['audit']
        summary={'model':model,'problem':PROBLEM,'wall':wall,'calls':counts,
                 'roles':r['roles'],'draft':r['draft'],'audit':r['audit']}
        (out/'run.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf-8')
        print('Four-role live test finished.',wall,'seconds. Audit:',r['audit']['verdict'])


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--live',action='store_true',help='Enable four real model requests.')
    parser.add_argument('--out',type=Path,default=ROOT/'evals/results/team')
    parser.add_argument('--model',default='gemini-4-neon-high')
    parser.add_argument('--agy',default=shutil.which('agy') or str(Path(os.environ.get('LOCALAPPDATA',''))/'agy/bin/agy.exe'))
    args=parser.parse_args()
    if not args.live:
        parser.print_help()
    elif args.out.exists() and any(args.out.iterdir()):
        parser.error('Choose a fresh output directory.')
    else:
        solve(args.agy,args.model,args.out)
