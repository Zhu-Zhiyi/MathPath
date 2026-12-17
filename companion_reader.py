"""Bounded, paired-only outline and chapter reads for the classroom reader."""
from fastapi import APIRouter, Query
from lecture_routes import result
import lecture_store as store

router = APIRouter()


def outline(job_id, page=0):
    job = store.get_job(job_id)
    entries = [{'id': f"c{clip['index']}_i{i}", 'clip_index': clip['index'], 'item_index': i,
                'title': item['title'], 'kind': item['kind'], 'start_seconds': item['start_seconds'],
                'end_seconds': item['end_seconds']}
               for clip in job['clips'] for i, item in enumerate(clip['analysis']['items'])]
    start = page * 200
    return {'lecture_id': job_id, 'title': job['filename'], 'entries': entries[start:start+200],
            'page': page, 'has_more': start+200 < len(entries), 'review_required': True}


def chapter(job_id, index):
    job = store.get_job(job_id)
    if type(index) is not int or not 0 <= index < len(job['clips']):
        raise store.LectureError('这一段尚未生成，请稍后再试。', 404)
    return {'lecture_id': job_id, 'clip': job['clips'][index], 'review_required': True}


@router.get('/canvas-bridge/video-jobs/{job_id}/outline')
def get_outline(job_id: str, page: int = Query(default=0, ge=0, le=100)):
    return result(outline, job_id, page)


@router.get('/canvas-bridge/video-jobs/{job_id}/chapters/{index}')
def get_chapter(job_id: str, index: int):
    return result(chapter, job_id, index)
