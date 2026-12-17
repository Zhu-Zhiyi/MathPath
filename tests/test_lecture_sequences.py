"""Sequential classroom control uses local synthetic videos and fake models only."""
import json
import hashlib
import os
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
import lecture_sequences as groups
import lecture_store as store
import local_video
import main
from model_settings import request_configuration
from test_local_video import CONFIG
from test_lectures import analysis, VIDEO


class SequenceTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.env=patch.dict(os.environ,{'MATHPATH_DATA_DIR':self.tmp.name});self.env.start()
        self.preflight=patch.object(local_video,'preflight',return_value=CONFIG);self.preflight.start()
        self.calls=[]
        self.worker=patch.object(local_video,'start',side_effect=self.complete);self.worker.start()
        self.model=patch.object(local_video,'generate_text',side_effect=AssertionError('no real model'));self.model.start()

    def tearDown(self):
        groups.shutdown()
        deadline=time.monotonic()+3
        while groups.active and time.monotonic()<deadline:time.sleep(.01)
        for ident in list(store._active):store._active.pop(ident,None)
        self.model.stop();self.worker.stop();self.preflight.stop();self.env.stop();self.tmp.cleanup()

    def jobs(self,count=3):
        rows=[]
        for i in range(count):
            name=f'2026-11-11_{i+8}-00_代数.mp4'
            directory=store.begin_upload(name,'video/mp4',len(VIDEO),600.)
            (directory/'video.part').write_bytes(VIDEO)
            rows.append(store.finish_upload(directory,name,'video/mp4',len(VIDEO),hashlib.sha256(VIDEO).hexdigest(),600.))
        return rows

    def create(self,jobs):return groups.create(groups.GroupInput(title='2026-11-11_代数（连续课堂）',course='代数',entries=[groups.Entry(job_id=j['id'],title=j['filename']) for j in jobs]))

    def complete(self,ident,**kwargs):
        self.calls.append((ident,kwargs,request_configuration.get()))
        directory=store.job_directory(ident);job=store._read(directory)
        job.update(status='completed',duration_seconds=600.,total_chunks=2,completed_chunks=2,processed_seconds=600.,coverage_ratio=1.,model=CONFIG.model,
                   clips=[{'index':i,'start_seconds':float(i*300),'end_seconds':float((i+1)*300),'analysis':analysis(float(i*300),float((i+1)*300))} for i in range(2)])
        store._save(directory,job);return store.get_job(ident)

    def wait(self,ident):
        deadline=time.monotonic()+5
        while time.monotonic()<deadline:
            value=groups.get(ident)
            if value['status']!='analyzing' and ident not in groups.active:return value
            time.sleep(.02)
        self.fail('sequence worker stalled')

    def test_order_context_snapshot_and_repeat_without_rebilling(self):
        jobs=self.jobs();group=self.create(jobs)
        token=request_configuration.set(CONFIG)
        try:groups.start(group['id'],groups.StartInput())
        finally:request_configuration.reset(token)
        value=self.wait(group['id']);self.assertEqual(value['status'],'completed')
        self.assertEqual([c[0] for c in self.calls],[j['id'] for j in jobs])
        self.assertTrue(all(c[2] is CONFIG for c in self.calls))
        self.assertIsNone(self.calls[0][1]['preceding_context'])
        self.assertEqual(self.calls[1][1]['preceding_context']['previous_title'],jobs[0]['filename'])
        self.assertIn('不是本段视频',self.calls[1][1]['preceding_context']['notice'])
        groups.start(group['id'],groups.StartInput());self.assertEqual(len(self.calls),3)
        self.assertEqual(self.create(jobs)['id'],group['id'])
        self.assertIn(jobs[2]['filename'],groups.markdown(group['id']))

    def test_failure_stops_later_lectures_and_resume_skips_completed(self):
        jobs=self.jobs();group=self.create(jobs)
        def fail_second(ident,**kwargs):
            if ident==jobs[1]['id']:
                self.calls.append((ident,kwargs,None));directory=store.job_directory(ident);j=store._read(directory);j.update(status='failed',error='synthetic model failure');store._save(directory,j);return j
            return self.complete(ident,**kwargs)
        with patch.object(local_video,'start',side_effect=fail_second):
            groups.start(group['id'],groups.StartInput());value=self.wait(group['id'])
        self.assertEqual(value['status'],'failed');self.assertEqual(len(self.calls),2)
        groups.start(group['id'],groups.StartInput());self.assertEqual(self.wait(group['id'])['status'],'completed')
        self.assertEqual([c[0] for c in self.calls].count(jobs[0]['id']),1)

    def test_cancel_never_starts_next_lecture(self):
        jobs=self.jobs(2);group=self.create(jobs);entered=threading.Event()
        def pending(ident,**kwargs):
            self.calls.append((ident,kwargs,None));directory=store.job_directory(ident);store._active[str(directory)]=threading.Event();job=store._read(directory);job.update(status='analyzing');store._save(directory,job);entered.set();return job
        with patch.object(local_video,'start',side_effect=pending):
            groups.start(group['id'],groups.StartInput());self.assertTrue(entered.wait(2));groups.cancel_group(group['id']);self.assertEqual(self.wait(group['id'])['status'],'cancelled')
        self.assertEqual(len(self.calls),1)

    def test_group_routes_are_passive_and_not_shadowed_by_lecture_id(self):
        group=self.create(self.jobs(2))
        with TestClient(main.app,base_url='http://127.0.0.1') as client:
            rows=client.get('/lectures/sequences');self.assertEqual(rows.status_code,200);self.assertEqual(rows.json()[0]['id'],group['id'])
            self.assertEqual(client.get('/lectures/sequences/'+group['id']).status_code,200)
        self.assertEqual(self.calls,[])

    def test_duplicates_and_nonexisting_videos_are_rejected(self):
        job=self.jobs(2)[0]
        with self.assertRaises(store.LectureError):self.create([job,job])

    def test_optional_notes_are_explicit_and_use_selected_context(self):
        jobs=self.jobs(2);group=self.create(jobs)
        with patch('note_service.generate') as notes:
            groups.start(group['id'],groups.StartInput())
            self.assertEqual(self.wait(group['id'])['status'],'completed');notes.assert_not_called()
        # A separate group exercises the checked option without writing real notes.
        group=self.create(list(reversed(jobs)))
        seen=[]
        with patch('note_service.generate',side_effect=lambda body:seen.append((body,request_configuration.get()))):
            token=request_configuration.set(CONFIG)
            try:groups.start(group['id'],groups.StartInput(save_notes=True,note_type='B',notes_revision='fixture'))
            finally:request_configuration.reset(token)
            self.assertEqual(self.wait(group['id'])['status'],'completed')
        self.assertEqual([n.source_id for n,c in seen],[j['id'] for j in reversed(jobs)])
        self.assertTrue(all(n.note_type=='B' and n.settings_revision=='fixture' and c is CONFIG for n,c in seen))
        self.assertEqual(len(groups.get(group['id'])['notes']),2)
