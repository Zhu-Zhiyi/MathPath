"""Explicit sequential classroom jobs. Stores IDs/labels, never media URLs or keys."""
from concurrent.futures import ThreadPoolExecutor
from contextvars import copy_context
import json
import threading
from uuid import UUID, uuid4, uuid5

from fastapi import APIRouter
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, ConfigDict, Field

from chatgpt_login import atomic_write
from lecture_routes import result
import lecture_store as store
import local_video

router=APIRouter()
lock=threading.RLock()
active={}
executor=None
ID=r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'


def reservation(job_id):
    with lock:
        return next((ident for ident in active if any(e['job_id']==job_id for e in read(ident)['entries'])),None)


class Entry(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)
    job_id:str=Field(pattern=ID)
    title:str=Field(min_length=1,max_length=180)


class GroupInput(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)
    title:str=Field(min_length=1,max_length=180)
    course:str=Field(default='',max_length=120)
    entries:list[Entry]=Field(min_length=2,max_length=3)


class StartInput(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)
    save_notes:bool=False
    note_type:str=Field(default='A',pattern='^[ABC]$')
    content_date:str=Field(default='',pattern=r'^(|\d{4}-\d{2}-\d{2})$')
    notes_revision:str|None=None


def path(ident):
    import re
    if not isinstance(ident,str) or not re.fullmatch(ID,ident):raise store.LectureError('连续课堂编号无效。',422)
    return store.data_root()/'.sequences'/(ident+'.json')


def read(ident):
    target=path(ident)
    if not target.exists():raise store.LectureError('连续课堂不存在。',404)
    try:
        if target.is_symlink() or target.stat().st_size>30000:raise ValueError
        value=json.loads(target.read_bytes())
        if value['id']!=ident:raise ValueError
        GroupInput.model_validate({k:value[k] for k in ('title','course','entries')})
        return value
    except (ValueError,KeyError,TypeError):raise store.LectureError('连续课堂记录无法读取。',503) from None


def save(value):
    value['updated_at']=store._now()
    atomic_write(path(value['id']),json.dumps(value,ensure_ascii=False).encode())


def get(ident):
    with lock:
        value=read(ident)
        if value['status']=='analyzing' and ident not in active:
            value.update(status='interrupted',error='上次连续解析已中断，点击继续后才恢复。');save(value)
        value={**value,'entries':[dict(e) for e in value['entries']]}
        for e in value['entries']:
            try:
                job=store.get_job(e['job_id'],summary=True)
                e.update(status=job['status'],completed_chunks=job['completed_chunks'],model=job['model'])
            except store.LectureError:e.update(status='missing',completed_chunks=0,model=None)
        return value


def listing():
    directory=store.data_root()/'.sequences'
    if not directory.exists():return []
    rows=[]
    for target in list(directory.glob('*.json'))[:200]:
        try:rows.append(get(target.stem))
        except store.LectureError:continue
    return sorted(rows,key=lambda r:r['updated_at'],reverse=True)


def create(body):
    ids=[e.job_id for e in body.entries]
    if len(set(ids))!=len(ids):raise store.LectureError('请选择不同的两节或三节课堂。',422)
    for ident in ids:
        job = store.get_job(ident, summary=True)
        if not job['video_available'] and job['mime_type'] != 'application/x-mathpath-snapshots':raise store.LectureError('请先完整导入所选视频。',409)
    with lock:
        for old in listing():
            if [e['job_id'] for e in old['entries']]==ids:return old
        if len(listing())>=200:raise store.LectureError('连续课堂记录已达上限。',409)
        value={'id':str(uuid4()),**body.model_dump(),'status':'ready','active_index':None,'error':None,'created_at':store._now(),'updated_at':store._now(),'notes':[]}
        save(value);return get(value['id'])


def previous_context(value,index):
    if not index:return None
    job=store.get_job(value['entries'][index-1]['job_id'])
    clips=job['clips'][-1:]
    return {'course':value['course'],'previous_title':value['entries'][index-1]['title'],
            'summary':[{'overview':c['analysis']['overview'][:1500],
                        'items':[{'title':i['title'],'statement':i['source_summary'][:600]} for i in c['analysis']['items'][-5:]]} for c in clips],
            'notice':'上一节的模型整理，仅供衔接，不是本段视频的直接证据；数学结论仍需核对。'}


def run(ident,cancel,options):
    try:
        value=read(ident)
        for index,entry in enumerate(value['entries']):
            if cancel.is_set():break
            job=store.get_job(entry['job_id'])
            with lock:value=read(ident);value.update(active_index=index);save(value)
            if job['status']!='completed':
                local_video.start(job['id'],preceding_context=previous_context(value,index),sequence_id=ident)
                while not cancel.wait(.3):
                    job=store.get_job(job['id'])
                    if job['status'] not in store.ACTIVE:break
                if cancel.is_set():break
                if job['status']!='completed':raise store.LectureError(job['error'] or '当前课时未完成，后续课时未开始。',502)
            if cancel.is_set():break
            if options.save_notes and not any(n.get('job_id')==job['id'] and n.get('note_type')==options.note_type for n in value['notes']):
                import note_service
                request=note_service.NoteInput(enabled=True,request_id=str(uuid5(UUID(ident),'notes:'+job['id']+':'+options.note_type)),note_type=options.note_type,
                    content_date=options.content_date or value['created_at'][:10],category='auto',source_kind='lecture',source_id=job['id'],
                    source_title=entry['title'],settings_revision=options.notes_revision,make_pdf=True,sync=False)
                note_service.generate(request)
                with lock:value=read(ident);value['notes'].append({'job_id':job['id'],'note_type':options.note_type});save(value)
        with lock:value=read(ident);value.update(status='cancelled' if cancel.is_set() else 'completed',error=None);save(value)
    except Exception as error:
        message=str(error) if isinstance(error,(store.LectureError,local_video.ModelError)) else '连续解析未完成，已完成的课堂和笔记保留；请重试。'
        with lock:value=read(ident);value.update(status='cancelled' if cancel.is_set() else 'failed',error=message);save(value)
    finally:
        with lock:active.pop(ident,None)


def start(ident,options):
    global executor
    with lock:
        value=get(ident)
        if ident in active or value['status']=='completed':return value
        for e in value['entries']:
            if e['status']=='missing':raise store.LectureError('组内视频已删除，请重新选择课堂。',409)
            if e['status'] in store.ACTIVE:raise store.LectureError('组内有视频正在解析，请等待或先停止该任务。',409)
        requested={e['job_id'] for e in value['entries']}
        for other in active:
            if requested.intersection(e['job_id'] for e in read(other)['entries']):raise store.LectureError('这些视频已在另一组连续课堂中排队，请先等待该组完成。',409)
        local_video.preflight()
        cancel=threading.Event();active[ident]=cancel
        try:
            value=read(ident);value.update(status='analyzing',error=None);save(value)
            if executor is None:executor=ThreadPoolExecutor(max_workers=1,thread_name_prefix='mathpath-course-sequence')
            executor.submit(copy_context().run,run,ident,cancel,options)
        except Exception:
            active.pop(ident,None)
            raise store.LectureError('无法启动连续课堂，请检查本机存储后重试。',503) from None
        return get(ident)


def cancel_group(ident):
    with lock:
        value=read(ident);event=active.get(ident)
        if event:
            event.set();index=value['active_index']
            if index is not None:store.cancel_analysis(value['entries'][index]['job_id'])
        return get(ident)


def shutdown():
    global executor
    with lock:
        for ident,event in active.items():
            event.set()
            value=read(ident);index=value['active_index']
            if index is not None:store.cancel_analysis(value['entries'][index]['job_id'])
        pool=executor;executor=None
    if pool:pool.shutdown(wait=False,cancel_futures=False)


def markdown(ident):
    value=get(ident);parts=['# '+value['title'],'连续课堂笔记 · 模型整理，待核对\n']
    for index,e in enumerate(value['entries']):
        parts.extend(['\n## '+str(index+1)+'. '+e['title'],store.export_job(e['job_id'],'markdown').decode('utf-8')])
    return '\n'.join(parts)


@router.get('/lectures/sequences')
@router.get('/canvas-bridge/sequence-groups')
def list_route():return result(listing)


@router.post('/lectures/sequences')
@router.post('/canvas-bridge/sequence-groups')
def create_route(body:GroupInput):return result(create,body)


@router.get('/lectures/sequences/{ident}')
@router.get('/canvas-bridge/sequence-groups/{ident}')
def get_route(ident:str):return result(get,ident)


@router.post('/lectures/sequences/{ident}/analyze')
@router.post('/canvas-bridge/sequence-groups/{ident}/analyze')
def start_route(ident:str,body:StartInput):return result(start,ident,body)


@router.post('/lectures/sequences/{ident}/cancel')
@router.post('/canvas-bridge/sequence-groups/{ident}/cancel')
def cancel_route(ident:str):return result(cancel_group,ident)


@router.get('/lectures/sequences/{ident}/export')
def export_route(ident:str):return Response(result(markdown,ident),media_type='text/markdown',headers={'Content-Disposition':'attachment; filename="MathPath-continuous-class.md"'})
