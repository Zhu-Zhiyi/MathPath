"""Local keyword search over saved learning and research. No model or network."""
from fastapi import APIRouter, Query
import library_store as library
import research_memory as memory
import research_lab as lab

router = APIRouter()


def excerpt(text, query):
    text = str(text)
    index = text.casefold().find(query.casefold())
    start = max(0, index - 55)
    return ('…' if start else '') + text[start:start + 230]


def search(query):
    query = query.strip()
    if not query:
        return {'items': [], 'truncated': False, 'warnings': []}
    items = []
    warnings = []
    def add(kind, title, text, url, **extra):
        if query.casefold() in (title + '\n' + text).casefold():
            items.append({'kind': kind, 'title': title, 'snippet': excerpt(text if query.casefold() in text.casefold() else title, query), 'url': url, **extra})
    # Search saved bodies across all records, rather than only the recent list.
    for r in library.LibraryStore().search_content(query):
        items.append(r)
    try:
        for w in memory.workspaces():
            url = '/research-workbench?workspace=' + w['id']
            add('workspace', w['title'], '\n'.join(str(w.get(k, '')) for k in ('question', 'background', 'search_terms')), url + '#start')
            data = lab.read(w['id'])
            for p in data['papers']:
                add('paper', p['title'], '\n'.join(str(p.get(k, '')) for k in ('authors', 'identifier', 'source_text')), url + '#paper-' + p['id'])
            for q in data['questions']:
                add('question', q['question'], '\n'.join(str(q.get(k, '')) for k in ('minimal_task', 'next_learning_goal', 'obstacles')), url + '#question-' + q['id'])
            for e in data['evidence']:
                add('evidence', e['title'], '\n'.join(str(e.get(k, '')) for k in ('quote', 'assumptions', 'conclusion', 'proof_method')), url + '#evidence-' + e['id'])
        for r in memory.theorems('', None):
            suffix = '?workspace=' + r['workspace_id'] if r.get('workspace_id') else '?workspace='
            add('theorem', r['name'], '\n'.join(str(r.get(k, '')) for k in ('statement', 'aliases', 'assumptions', 'proof_idea')), '/research-workbench' + suffix + '#theorem-' + r['id'])
    except memory.store.LectureError:
        warnings.append('部分研究记录无法读取，已有学习搜索结果仍可使用。')
    try:
        from existing_notes import catalog
        for note in catalog():
            add('note', note['title'], note['course'], '/notes/library?id='+note['id'])
    except (OSError, ValueError, memory.store.LectureError):
        warnings.append('笔记目录暂不可用。')
    return {'items': items[:80], 'truncated': len(items) > 80, 'warnings': warnings}


@router.get('/library/search', include_in_schema=False)
def local_search(q: str = Query(default='', max_length=200)):
    try:
        return search(q)
    except library.LibraryError as error:
        from fastapi import HTTPException
        raise HTTPException(status_code=error.status_code, detail=str(error)) from None
