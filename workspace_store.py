"""User-selected filesystem workspaces: notes/ and one shared memory/ tree."""
import json
import os
from pathlib import Path
from contextvars import ContextVar
from contextlib import contextmanager
import threading
from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field
from chatgpt_login import atomic_write
import lecture_store as store
from lecture_routes import result, tutor_payload

router=APIRouter()
_lock=threading.RLock()
_snapshot=ContextVar('mathpath_folder_workspace',default=Ellipsis)

def path():return store.data_root().parent/'folder-workspaces.json'

def _load():
    p=path()
    if not p.exists():return {'active':None,'folders':[]}
    try:
        if p.is_symlink() or p.stat().st_size>65536:raise ValueError
        data=json.loads(p.read_bytes())
        if set(data)!={'active','folders'} or not isinstance(data['folders'],list) or len(data['folders'])>40:raise ValueError
        if not all(isinstance(x,str) and Path(x).is_absolute() for x in data['folders']):raise ValueError
        if data['active'] is not None and data['active'] not in data['folders']:raise ValueError
        return data
    except (OSError,ValueError,TypeError):raise store.LectureError('工作区设置无法读取，请保留文件并检查。',503) from None

def active_directory():
    selected=_snapshot.get()
    if selected is not Ellipsis:return Path(selected) if selected else None
    with _lock: selected=_load()['active']
    return Path(selected) if selected else None

def subdirectory(name):
    folder=active_directory()
    if folder is None:return None
    p=folder/name
    if not folder.is_dir() or p.is_symlink() or not p.is_dir():raise store.LectureError('当前工作区文件夹不可用，请在设置中重新选择。',409)
    return p

@contextmanager
def snapshot():
    selected=active_directory();token=_snapshot.set(str(selected) if selected else None)
    try:yield
    finally:_snapshot.reset(token)

def public():
    with _lock: data=_load()
    active=data['active']
    return {'directory':active or '', 'notes_directory':str(Path(active)/'notes') if active else '',
            'memory_directory':str(Path(active)/'memory') if active else '',
            'folders':[{'directory':s,'name':Path(s).name} for s in data['folders']]}

class FolderInput(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)
    directory:str=Field(default='',max_length=1000)

def activate(body):
    text=body.directory.strip()
    if not text:
        with _lock:
            data=_load();data['active']=None;atomic_write(path(),json.dumps(data,ensure_ascii=False).encode())
        return public()
    folder=Path(text).expanduser()
    if not folder.is_absolute() or text.startswith(('\\\\','//')) or folder==Path(folder.anchor):raise store.LectureError('请选择本机已有的个人文件夹，不使用磁盘根目录或网络路径。',422)
    folder=folder.resolve()
    if folder.is_relative_to(Path(os.environ.get('SystemRoot','C:/Windows')).resolve()):raise store.LectureError('请选择自己的工作区文件夹。',422)
    if not folder.is_dir():raise store.LectureError('请先选择一个已存在的文件夹。',422)
    for name in ('notes','memory'):
        p=folder/name
        if p.is_symlink() or (p.exists() and not p.is_dir()):raise store.LectureError('工作区中的 notes 或 memory 不是普通文件夹，请另选位置。',409)
    with _lock:
        data=_load();selected=str(folder)
        if selected not in data['folders'] and len(data['folders'])>=40:raise store.LectureError('最多保存 40 个工作区位置。',409)
        for name in ('notes','memory'):(folder/name).mkdir(exist_ok=True)
        data['folders']=[selected]+[s for s in data['folders'] if s!=selected];data['active']=selected
        atomic_write(path(),json.dumps(data,ensure_ascii=False).encode())
    return public()

@router.get('/settings/workspace',include_in_schema=False)
def get():return result(public)

@router.post('/settings/workspace',include_in_schema=False)
async def post(request:Request):return result(activate,await tutor_payload(request,FolderInput))
