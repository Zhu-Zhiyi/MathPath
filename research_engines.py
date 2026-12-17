"""Workspace-scoped control of the bundled, versioned research engines."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from typing import Literal
from uuid import uuid4
import zipfile

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

import research_memory as memory

router = APIRouter(prefix='/research/lab')
lock = threading.RLock()
ASSETS = Path(__file__).resolve().parent
# The bundled do-math includes the local lease-read race fix and regression tests.
# This build replaces the style reference with a neutral course writing guide.
# Upstream releases: MegasKomnenos/do-math c8f1c42bd021c1e5330819838dddc44e6b4e9199 (runnable skill),
# Joe975/math-lab 7a8e964372aa41a133dfa4168cb1f68787d0fdb2 (full source tree).
PINS = {'do-math':'ac6618ca33e41a6815ca361bfe7a7f0bd58b11ea1563d61bd418792de32a8e1e',
        'math-lab':'c95abc3b0ddf7a6211321d22f9d76a854f7c66ef5a593c4ca411887b97ca8525'}
ACTIVE = {'starting','running'}


class Launch(BaseModel):
    problem: str = Field(min_length=1, max_length=4000)
    engine: Literal['auto','math-lab','do-math'] = 'auto'


def engines_home():
    return Path(os.environ.get('LOCALAPPDATA', Path.home()))/'MathPath'/'engines'


def install_assets():
    worker = ASSETS/'engine_worker.py'
    sig = hashlib.sha256(worker.read_bytes()+str(PINS).encode()).hexdigest()[:12]
    home = engines_home()
    dest = home/('runtime-'+sig)
    if dest.is_dir():
        return dest
    home.mkdir(parents=True,exist_ok=True)
    stage = Path(tempfile.mkdtemp(prefix='install-',dir=home))
    try:
        for name, pin in PINS.items():
            archive=ASSETS/'integrations'/(name+'.zip')
            if hashlib.sha256(archive.read_bytes()).hexdigest()!=pin:
                raise RuntimeError('研究工具包校验失败，请重新安装 MathPath。')
            with zipfile.ZipFile(archive) as z:
                prefix=z.namelist()[0].split('/')[0]+'/'
                for member in z.infolist():
                    if not member.filename.startswith(prefix):raise ValueError('研究工具包路径有误。')
                    target=(stage/name/member.filename[len(prefix):]).resolve()
                    if not target.is_relative_to(stage/name):raise ValueError('研究工具包路径有误。')
                    if member.is_dir():continue
                    target.parent.mkdir(parents=True,exist_ok=True)
                    with z.open(member) as src,target.open('wb') as out:shutil.copyfileobj(src,out)
        adapter=stage/'do-math/runtime/cli_adapter.py'
        source=adapter.read_text(encoding='utf8')
        original='"--sandbox", "danger-full-access",'
        if source.count(original)!=1:raise ValueError('do-math 的运行接口有变。')
        adapter.write_text(source.replace(original,'"--sandbox", "workspace-write", "--add-dir", os.environ["MATHPATH_ENGINE_INSTANCE"],'),encoding='utf8')
        shutil.copyfile(worker,stage/'engine_worker.py')
        try:stage.rename(dest)
        except OSError:
            if not dest.is_dir():raise
        return dest
    finally:
        if stage.exists():shutil.rmtree(stage)


def executable(name):
    local=Path(os.environ.get('LOCALAPPDATA',Path.home()))
    apps=Path(os.environ.get('ProgramFiles','C:/Program Files'))/'WindowsApps'
    # The desktop installer and Start menu can have a shorter PATH than a terminal.
    guesses={'python': (local/'Programs/Python','Python3*/python.exe'),
             'codex': (apps,'OpenAI.Codex_*/app/resources/codex.exe'),
             'git': (apps,'OpenAI.CodexPrimaryRuntime.*/dependencies/native/git/cmd/git.exe'),
             'lean': (engines_home(),'lean-*-windows/bin/lean.exe')}
    found=shutil.which(name)
    if found and not (name=='python' and Path(found).parent.name=='WindowsApps'):return found
    parent,pattern=guesses[name]
    path=next(iter(sorted(parent.glob(pattern),reverse=True)),None)
    if path:return str(path)
    raise HTTPException(503,detail='找不到 '+name+'，请检查本机研究工具安装。')


def jobs_dir(workspace):
    memory.wrap(memory.workspace,workspace)
    return memory.root()/'engine-jobs'/workspace


def job_view(folder):
    try:
        meta=json.loads((folder/'job.json').read_bytes())
        state=json.loads((folder/'state.json').read_bytes()) if (folder/'state.json').exists() else {'status':'starting','message':'正在准备研究工具。','heartbeat':meta['created']}
    except (FileNotFoundError,json.JSONDecodeError):return None
    if state['status'] in ACTIVE and time.time()-state['heartbeat']>75:
        state.update(status='interrupted',message='研究进程已中断，已保留上次写入的内容。')
    return {k:meta[k] for k in ('id','engine','problem','created')} | {k:v for k,v in state.items() if k!='heartbeat'}


def recent(parent):
    if not parent.exists():return []
    rows=[row for folder in parent.iterdir() if folder.is_dir() and (row:=job_view(folder))]
    return sorted(rows,key=lambda row:row['created'],reverse=True)


@router.get('/{workspace}/engines')
def history(workspace:str):
    return {'jobs':recent(jobs_dir(workspace))[:15]}


@router.post('/{workspace}/engines')
def start(workspace:str,body:Launch):
    problem=body.problem.strip()
    if not problem:raise HTTPException(422,'请写下研究问题。')
    with lock:
        parent=jobs_dir(workspace)
        active=next((row for row in recent(parent) if row['status'] in ACTIVE),None)
        engine=body.engine
        if engine=='auto':engine='do-math' if any(k in problem.lower() for k in ('形式化','lean','formalize','formalise')) else 'math-lab'
        if active:
            if active['problem']==problem and active['engine']==engine:return active
            raise HTTPException(409,'这个工作区已有研究正在进行。请先停止它。')
        runtime=install_assets()
        python=executable('python')
        paths={name:executable(name) for name in (['codex','git','lean'] if engine=='do-math' else ['codex'])}
        folder=parent/str(uuid4())
        folder.mkdir(parents=True)
        meta={'id':folder.name,'engine':engine,'problem':problem,'created':time.time(),'paths':paths}
        (folder/'job.json').write_text(json.dumps(meta,ensure_ascii=False),encoding='utf8')
        try:
            with (folder/'worker.log').open('ab') as log:
                subprocess.Popen([python,'-I','-u',str(runtime/'engine_worker.py'),str(folder)],cwd=folder,
                                 stdin=subprocess.DEVNULL,stdout=log,stderr=log,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        except OSError as exc:
            (folder/'state.json').write_text(json.dumps({'status':'failed','message':str(exc),'heartbeat':time.time()}),encoding='utf8')
            raise HTTPException(503,'研究进程未能启动。') from exc
        return job_view(folder)


def job_folder(workspace,job_id):
    from uuid import UUID
    try:
        if str(UUID(job_id))!=job_id:raise ValueError
    except ValueError:raise HTTPException(404) from None
    folder=jobs_dir(workspace)/job_id
    if not (folder/'job.json').is_file():raise HTTPException(404,'找不到这项研究。')
    return folder


@router.post('/{workspace}/engines/{job_id}/files')
def open_files(workspace:str,job_id:str):
    folder=job_folder(workspace,job_id)
    os.startfile(str(folder))
    return {'opened':True}


@router.post('/{workspace}/engines/{job_id}/stop')
def stop(workspace:str,job_id:str):
    folder=job_folder(workspace,job_id)
    row=job_view(folder)
    if not row:raise HTTPException(404,'找不到这项研究。')
    if row['status'] in ACTIVE:(folder/'STOP').touch()
    return row
