"""Collect public controlled texts independently of the rankers. Requires agy quota."""
from __future__ import annotations

import argparse
from pathlib import Path
import json
import random
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/'paired'))
from transport import MODEL, SEED, call, load, save
TOPICS = load(HERE/'topics.json')
KEYS = ['s%02d'%i for i in range(1,13)]
SHAPE = {'type':'object','properties':{k:{'type':'string'} for k in KEYS},
         'required':KEYS,'additionalProperties':False}
BASE = ("只输出指定的中文 JSON 对象。各字段为单行短文本，字段值中不要出现句子序号、"
        "第几条、s01 等编号或 Markdown 标记。不要读取文件、调用工具、委派任务或使用网络。\n")


def valid(d):
    return (set(d)==set(KEYS) and all(isinstance(v,str) and v.strip() and len(v)<1200 for v in d.values())
            and len(set(d.values()))==len(KEYS))


def statements(topic):
    return BASE+("为数学复核练习撰写一段连贯的推导。将推导拆成十二条不同的数学陈述，"
                 "包含模型假设、步骤依据、中间推断、边界或结论，每个字段放一条。"
                 "尽量使用简洁的自然中文和行内数学符号，长度以每条25至75字为宜。"
                 "无需给审稿意见。题目如下。\n"+topic)


def comments(lines):
    return BASE+("请像逐句审查数学推导时那样，给每一条陈述各写一句具体的复核意见，"
                 "指出应核对的逻辑、条件或计算，也可以给出支持该步的理由。用自己的话，"
                 "不大段复制，不必故意挑错。每条约20至50字。每个输出字段对应输入中的同名字段，"
                 "不要用其他字段的位置代替内容。\n"+json.dumps(lines,ensure_ascii=False))


def run(out):
    for i,topic in enumerate(TOPICS,1):
        folder=out/f"T{i:02d}"
        print(folder.name,flush=True)
        for name in ('statements','reviews'):
            target=folder/(name+'.json')
            if target.is_file():
                assert valid(load(target))
                continue
            if (folder/(name+".calls.json")).exists():
                raise RuntimeError('Preserve the interrupted attempt before continuing')
            prompt=statements(topic) if name=='statements' else comments(load(folder/'statements.json'))
            obj,_=call(prompt, SHAPE, folder, name, valid)
            save(target, obj)


def export(out, target):
    import re
    def tidy(v):
        # Remove field names supplied for reference, never create synthetic text.
        return re.sub(r'(?<![a-zA-Z0-9_])s(?:0[1-9]|1[0-2])(?![a-zA-Z0-9_])',' ',v,flags=re.I).strip()
    rng=random.Random(SEED)
    rounds=[]
    for i,topic in enumerate(TOPICS,1):
        folder=out/f"T{i:02d}"
        left,right=[load(folder/(k+'.json')) for k in ('statements','reviews')]
        assert valid(left) and valid(right)
        a,b=KEYS[:],KEYS[:]
        rng.shuffle(a)
        rng.shuffle(b)
        rounds.append(dict(id=folder.name, topic=topic, statements=[tidy(left[k]) for k in a],
                           reviews=[tidy(right[k]) for k in b], targets=[a.index(k) for k in b]))
    save(target,dict(model=MODEL,seed=SEED,rounds=rounds))


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--live',action='store_true',help='Generate new materials. Uses quota for 48 model calls before retries.')
    p.add_argument('--out',type=Path)
    p.add_argument('--export',type=Path)
    args=p.parse_args()
    if not args.out or not(args.live or args.export):
        p.print_help()
    else:
        if args.live:
            run(args.out)
        if args.export:
            export(args.out,args.export)
