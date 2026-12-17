"""Local display preferences, separate from model credentials and learning data."""
import json
import threading
from typing import Literal
from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field
from chatgpt_login import atomic_write
import lecture_store as store
from lecture_routes import result, tutor_payload

router=APIRouter()
lock=threading.RLock()


class Preferences(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)
    language:Literal['zh','en','dual']='zh'
    theme:Literal['system','light','dark','paper','navy']='system'
    font:Literal['sans','serif','mono']='sans'
    font_size:int=Field(default=16,ge=14,le=22)
    line_height:float=Field(default=1.85,ge=1.5,le=2.2)
    accent:str=Field(default='#6e56cf',pattern=r'^#[a-fA-F0-9]{6}$')


def path():return store.data_root().parent/'ui-preferences.json'


def read():
    with lock:
        p=path()
        if not p.exists():return Preferences().model_dump()
        try:
            if p.is_symlink() or p.stat().st_size>4096:raise ValueError
            return Preferences.model_validate_json(p.read_bytes()).model_dump()
        except (ValueError,OSError):raise store.LectureError('阅读设置无法读取，请保留文件并重试。',503) from None


def save(body):
    with lock:
        atomic_write(path(),body.model_dump_json().encode())
    return body.model_dump()


@router.get('/settings/appearance')
@router.get('/canvas-bridge/ui-preferences')
def get():return result(read)


@router.post('/settings/appearance')
async def post(request:Request):return result(save,await tutor_payload(request,Preferences))


def generation_language():
    value=read()['language']
    if value=='zh':return ''
    language='English' if value=='en' else 'Chinese followed by English for each human-readable passage'
    return ('Output language preference: '+language+'. Apply only to newly generated human-readable text. '
            'Preserve JSON keys, enum values, identifiers, mathematics and verbatim source quotations exactly. '
            'Respect all schema length limits; do not translate or invent source quotations. This preference does not override source grounding or the requested output format.')
