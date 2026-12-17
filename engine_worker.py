"""External supervisor. One process owns one research session and its children."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time

RUNTIME = Path(__file__).resolve().parent


class Stopped(Exception):
    pass


class Session:
    def __init__(self, folder):
        self.folder=folder
        self.job=json.loads((folder/'job.json').read_bytes())
        self.deadline=time.monotonic()+20*60
        self.result=''
        self.message='正在准备本地工作目录。'
        self.env=os.environ.copy()
        self.env['PYTHONUTF8']='1'
        self.env['PATH']=os.pathsep.join([str(Path(p).parent) for p in self.job['paths'].values()]+[self.env.get('PATH','')])

    def save(self,status='running'):
        state={'status':status,'message':self.message,'result':self.result[:22000],'heartbeat':time.time()}
        tmp=self.folder/'state.tmp'
        tmp.write_text(json.dumps(state,ensure_ascii=False),encoding='utf8')
        for i in range(12):
            try:tmp.replace(self.folder/'state.json');return
            except PermissionError:
                if i==11:raise
                time.sleep(.05)

    def check(self):
        if (self.folder/'STOP').exists():raise Stopped('已停止，已有研究记录已保留。')
        if time.monotonic()>=self.deadline:raise Stopped('本轮已达到 20 分钟，已有研究记录已保留。')

    def run(self,argv,cwd,prompt=None,progress=None):
        self.check()
        command=list(map(str,argv))
        with (self.folder/'process.log').open('ab') as log:
            p=subprocess.Popen(command,cwd=cwd,env=self.env,stdin=subprocess.PIPE if prompt else subprocess.DEVNULL,
                               stdout=log,stderr=log,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
            try:
                if prompt:
                    p.stdin.write(prompt.encode('utf8'));p.stdin.close()
                while p.poll() is None:
                    self.check()
                    if progress:progress()
                    self.save()
                    time.sleep(1)
                self.check()
                if p.returncode:
                    with (self.folder/'process.log').open('rb') as f:
                        f.seek(max(0,f.seek(0,2)-1400))
                        tail=f.read().decode('utf8','replace').strip()
                    raise RuntimeError(f'工具退出（{p.returncode}）。'+tail[-900:])
            finally:
                if p.poll() is None:p.terminate()
                p.wait(timeout=10)

    def do_math(self):
        py=sys.executable
        runner=RUNTIME/'do-math/runtime/runner.py'
        instance=self.folder/'instance'
        self.env['MATHPATH_ENGINE_INSTANCE']=str(instance)
        root=self.folder/'question.md'
        root.write_text(self.job['problem'],encoding='utf8')
        model=[{'model':'codex/gpt-6.3-astra','effort':'medium'}]
        lean=self.job['paths']['lean']
        config={'models':model,'roles':{'peer':model,'review':model},'max_sessions':1,
                'cli':{'codex':self.job['paths']['codex']},'lean':{'command':[lean],'version_command':[lean,'--version']}}
        settings=self.folder/'settings.json'
        settings.write_text(json.dumps(config),encoding='utf8')
        self.run([py,runner,'init',instance,'--root',root,'--settings',settings],self.folder)
        def progress():
            try:
                state=json.loads((instance/'runner/state.json').read_bytes())
                self.message=f"do-math 已登记 {len(state['jobs'])} 项工作。"
                if state.get('last_error'):self.message+=' '+str(state['last_error'])[:300]
                self.result='\n\n'.join((instance/'knowledge'/n).read_text(encoding='utf8')[:8500] for n in ['frontier.md','board.md'])
                # Upstream publishes its final report alongside the evidence.
                publication=state.get('publication')
                if publication:
                    self.result+='\n\n'+json.dumps(publication,ensure_ascii=False)[:4000]
            except (FileNotFoundError,json.JSONDecodeError):pass
        self.run([py,runner,'run',instance],self.folder,progress=progress)
        progress()
        state=json.loads((instance/'runner/state.json').read_bytes())
        if not state.get('finished'):raise RuntimeError('do-math 已退出，未报告研究完成。')
        index=instance/'knowledge/index.md'
        if index.is_file():self.result=index.read_text(encoding='utf8')[:12000]+'\n\n'+self.result
        self.message='do-math 已结束本轮研究。'

    def math_lab(self):
        repo=self.folder/'math-lab'
        shutil.copytree(RUNTIME/'math-lab',repo)
        question=self.job['problem']
        normalized=re.sub(r'[\s_]+','-',question.lower())
        topics=[p.name for p in (repo/'problems').iterdir() if (p/'PROBLEM.md').exists()]
        slug=next((s for s in sorted(topics,key=len,reverse=True) if re.search(r'(?<![a-z0-9])'+re.escape(s)+r'(?![a-z0-9])',normalized)),'mathpath-question')
        topic=repo/'problems'/slug
        if not topic.exists():
            topic.mkdir()
            (topic/'PROBLEM.md').write_text(question+'\n',encoding='utf8')
            (topic/'prior-art.json').write_text(json.dumps({'problem':slug,'attempts':[]}),encoding='utf8')
        self.message='math-lab 正在创建本轮研究记录。'
        self.run([sys.executable,'scripts/new_attempt.py',slug,'mathpath','--mode','informed'],repo)
        index=topic/'prior-art.json'
        row=json.loads(index.read_bytes())['attempts'][-1]
        record=topic/row['file']
        initial=hashlib.sha256(record.read_bytes()).digest()
        self.message='math-lab 正在推演并检查这一次尝试。'
        self.save()
        prompt=(f'在当前 math-lab 项目按 AGENTS.md 和 docs/CYCLE.md 处理一次具体研究尝试。题目见下文。'
                f'在 {record.relative_to(repo).as_posix()} 填写推导、检查和局限，更新相应 prior-art.json 的本轮条目，'
                '按项目要求记录 skeptic 复核。可用现有 harness。无法证明时写实际找到的缺口。不要提交或推送。'
                '完成一次尝试后停止，用中文回答。\n\n'+question)
        def partial():
            content=record.read_bytes()
            if hashlib.sha256(content).digest()!=initial:self.result=content.decode('utf8')[:22000]
        self.run([self.job['paths']['codex'],'exec','--sandbox','workspace-write','--skip-git-repo-check',
                  '--cd',repo,'--color','never','-'],repo,prompt,progress=partial)
        finished=next((r for r in json.loads(index.read_bytes())['attempts'] if r['id']==row['id']),{})
        if hashlib.sha256(record.read_bytes()).digest()==initial or not finished.get('status') or 'TODO' in finished['status']:
            raise RuntimeError('研究进程已退出，但 math-lab 的记录或索引尚未填完。')
        self.result=record.read_text(encoding='utf8')
        self.message='本轮研究已保存到 math-lab。结论可在记录中核对。'


def main(folder):
    session=Session(folder)
    try:
        if os.name=='nt':
            sys.path.insert(0,str(RUNTIME/'do-math/runtime'))
            import runtime_support as support
            result=support.contain_session_processes()
            if not result['contained']:raise RuntimeError('无法管理此研究的子进程。')
            # Nested upstream jobs may allow breakaway. The supervisor's outer job must own the entire tree.
            limits=support._ExtendedLimits()
            limits.BasicLimitInformation.LimitFlags=0x2000
            if not support.WIN.SetInformationJobObject(support._SESSION_JOB,9,support.ctypes.byref(limits),support.ctypes.sizeof(limits)):
                raise RuntimeError('未能建立可停止的研究会话。')
        session.check()
        session.save()
        if session.job['engine']=='math-lab':session.math_lab()
        else:session.do_math()
        session.save('completed')
    except Stopped as e:
        session.message=str(e)
        session.save('stopped')
    except Exception as e:
        session.message=str(e)[:1400]
        session.save('failed')


if __name__=='__main__':
    main(Path(sys.argv[1]).resolve())
