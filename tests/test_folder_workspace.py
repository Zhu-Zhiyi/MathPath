"""Filesystem workspaces, course folders and shared mathematical memory."""
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from uuid import uuid4
from fastapi.testclient import TestClient
import main
import workspace_store as workspace
import research_memory as memory
import note_service as notes
from test_notes import document

class FolderTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory(ignore_cleanup_errors=True);self.addCleanup(temp.cleanup);self.base=Path(temp.name)
        p=patch.dict(os.environ,{'MATHPATH_DATA_DIR':str(self.base/'app')});p.start();self.addCleanup(p.stop)
        self.client=TestClient(main.app,base_url='http://127.0.0.1');self.addCleanup(self.client.close)
        self.a=self.base/'Algebra';self.b=self.base/'Other';self.a.mkdir();self.b.mkdir()

    def activate(self,p):
        r=self.client.post('/settings/workspace',json={'directory':str(p)})
        self.assertEqual(r.status_code,200,r.text);return r.json()

    def test_folder_layout_course_grouping_and_memory_files(self):
        self.activate(self.a)
        self.assertTrue((self.a/'notes').is_dir());self.assertTrue((self.a/'memory').is_dir())
        name='代数几何 2026 秋'
        self.assertEqual(self.client.post('/notes/categories',json={'name':name}).status_code,200)
        for kind in ['A','C']:
            body={'enabled':True,'request_id':str(uuid4()),'note_type':kind,'content_date':'2026-11-16','category':name,
                  'source_kind':'text','source_text':'Synthetic linear algebra material','make_pdf':False}
            with patch.object(notes,'generate_text',return_value=json.dumps(document(kind),ensure_ascii=False)):
                r=self.client.post('/notes/generate',json=body)
            self.assertEqual(r.status_code,200,r.text)
            self.assertEqual(Path(r.json()['paths']['md']).parent,self.a/'notes'/name)
        self.assertTrue(list((self.a/'memory').rglob('*.md')))
        self.assertEqual(self.client.post('/notes/categories',json={'name':'../escape'}).status_code,422)

    def test_snapshot_and_folder_isolation_without_moving_old_files(self):
        self.activate(self.a)
        marker=self.a/'memory'/'keep.md';marker.write_text('keep',encoding='utf-8')
        with workspace.snapshot():
            workspace.activate(workspace.FolderInput(directory=str(self.b)))
            self.assertEqual(memory.root(),self.a/'memory')
        self.assertEqual(memory.root(),self.b/'memory');self.assertEqual(marker.read_text(encoding='utf-8'),'keep')
        self.assertEqual(notes.settings()['directory'],str(self.b/'notes'))
        self.assertEqual(len(workspace.public()['folders']),2)
        self.client.post('/settings/workspace',json={'directory':''})
        self.assertIsNone(workspace.active_directory());self.assertTrue(marker.exists())

    def test_recall_shared_across_topics_within_folder(self):
        self.activate(self.a)
        w1=memory.save_workspace(memory.WorkspaceInput(title='Learning context',intent='study'))
        w2=memory.save_workspace(memory.WorkspaceInput(title='Research context',intent='explore'))
        item={'name':'RankNullity','statement':'Synthetic finite dimensional statement.','category':'common','assumptions':[],
              'uncertainties':['Fixture only'],'statement_complete':True,'intuition':'Synthetic','proof_idea':'Synthetic'}
        memory.remember([item],source_key='fixture',source='Synthetic source',workspace_id=w1['id'])
        rows=memory.recall_candidates(w2['id'],'RankNullity')
        self.assertTrue(rows);self.assertTrue(rows[0]['review_required'])
        self.activate(self.b);self.assertEqual(memory.recall_candidates(None,'RankNullity'),[])

    def test_bad_folder_and_origin_leave_registry_unchanged(self):
        self.assertEqual(self.client.post('/settings/workspace',json={'directory':'relative'}).status_code,422)
        self.assertFalse(workspace.path().exists())
        self.assertEqual(self.client.post('/settings/workspace',json={'directory':str(self.a)},headers={'Origin':'https://foreign.invalid'}).status_code,403)

if __name__=='__main__':unittest.main()
