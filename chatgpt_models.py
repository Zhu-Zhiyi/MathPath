"""Public model catalog only; refresh explicitly uses the existing login."""
import json
import re
from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException
import chatgpt_login as login

router=APIRouter()
def path():return login.SESSION_FILE.with_name('chatgpt-models.json')

def save(catalog):
    models=catalog.get('models',[]) if isinstance(catalog,dict) else []
    rows=[]
    for m in models:
        if not isinstance(m,dict) or m.get('visibility')!='list':continue
        slug=m.get('slug');name=m.get('display_name')
        if isinstance(slug,str) and re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,199}',slug):
            rows.append({'id':slug,'name':name[:150] if isinstance(name,str) else slug})
    value={'models':rows[:100],'updated_at':datetime.now(timezone.utc).isoformat()}
    login.atomic_write(path(),json.dumps(value,ensure_ascii=False).encode());return value

def cached():
    p=path()
    if not p.exists():return {'models':[],'updated_at':None}
    try:
        if p.is_symlink() or p.stat().st_size>65536:raise ValueError
        value=json.loads(p.read_bytes())
        if set(value)!={'models','updated_at'} or not isinstance(value['models'],list) or len(value['models'])>100:raise ValueError
        for r in value['models']:
            if set(r)!={'id','name'} or not isinstance(r['name'],str) or not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,199}',r['id']):raise ValueError
        return value
    except (OSError,ValueError,TypeError):raise login.LoginError('缓存模型列表无法读取，请点击刷新。') from None

@router.get('/settings/chatgpt/models',include_in_schema=False)
def get():
    try:return cached()
    except login.LoginError as error:raise HTTPException(status_code=400,detail=str(error)) from None

@router.post('/settings/chatgpt/models/refresh',include_in_schema=False)
def refresh():
    try:
        session=login.get_usable_session()
        return save(login.request_json(login.RESOURCE+'/models',bearer=session['access_token']))
    except login.LoginError as error:raise HTTPException(status_code=503,detail=str(error)) from None
