"""Local tests for numbering, isolation, retry, and legacy records."""
from copy import deepcopy
import json
import os
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
import main
import research_lab as lab
import merge_trace as trace
from model_settings import GenerationConfig


TASK = '核对下列推导。\n(1) 由 a=3 得 a²=9。\n(2) 所以 a²+1=10。'
MERGED = '首错=0\n第1步：3²=9。\n第2步：9+1=10。'
ROLES = {'attempt':dict(route='代入', argument='首错=0\n代入 3 得 9。再加一得 10。',dependency='a=3'),
         'explore':dict(route='另算', argument='平方得到9。末项加1。',dependency='实数'),
         'decision':'[1:P2,X1] [2:P3] 两步一致。'}
CONFIG = GenerationConfig(provider='api', base_url='https://synthetic.invalid/v1', model='synthetic',
                          api_format='chat_completions',output_mode='json_object',revision='test',api_key='synthetic-key')


class OutlineTests(unittest.TestCase):
    def test_common_notations(self):
        for txt in ['(1) 一\n(2) 二','（1）甲\n（2）乙','1、a\n2、b','1. x\n2. y',
                    '第1步：a\n第2步：b','**第1步** a\n**第2步** b']:
            self.assertEqual(len(trace.outline(txt)),2,txt)
        for txt in ['1.2 和 3.4\n2.4 和 3','(1) a','(1)a\n(3)c','(1)a\n(1)b',
                    '(1)\n(2)b','\n'.join(f'({i}) x' for i in range(1,14))]:
            self.assertEqual(trace.outline(txt),[],txt)

    def test_no_mutation_and_exact_quotes(self):
        raw=deepcopy(ROLES)
        new=trace.index_drafts(raw)
        self.assertEqual(raw,ROLES)
        self.assertTrue(new['attempt']['argument'].endswith('P3 再加一得 10。'))
        self.assertEqual(trace.split('数 2.3。“可以吗？”\r\n是！'),['数 2.3。','“可以吗？”','是！'])
        report=trace.build(TASK,MERGED,ROLES)
        self.assertEqual(report['items'][0],{'step':1,'refs':['P2','X1'],'notes':[]})
        self.assertEqual(report['items'][1]['refs'],['P3'])
        self.assertIsNone(trace.build('自由提问',MERGED,ROLES))

    def test_invalid_tags_never_adopted(self):
        for s in ['1:P5','1:P1','1:P2,P2','1:-','1:P2] [1:X1','1:P2,X3','1:P2,X1,P3,X2,P1',
                  '1:<img src=x>','1:Z1','3:P2']:
            t=trace.build(TASK,MERGED,{**ROLES,'decision':'['+s+'] [2:X2]'})
            self.assertTrue(t['items'][0]['notes'],s)
            self.assertEqual(t['items'][0]['refs'],[],s)
            self.assertEqual(t['items'][1]['refs'],['X2'])
        row=trace.build(TASK,MERGED+'\n第2步：另解\n第3步：多余',ROLES)
        self.assertTrue(row['warnings'])
        self.assertEqual(row['items'][1]['refs'],[])
        self.assertTrue(trace.build(TASK,'结论正确。',ROLES)['items'][0]['notes'])


class RoundTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(temp.cleanup)
        env=patch.dict(os.environ,{'MATHPATH_DATA_DIR':temp.name})
        env.start()
        self.addCleanup(env.stop)
        self.client=TestClient(main.app,base_url='http://127.0.0.1')
        self.addCleanup(self.client.close)
        w=self.client.post('/research/workspaces',json={'title':'逐句核查','intent':'study'}).json()['id']
        self.base='/research/lab/'+w
        self.calls=[]
        self.fail=False
        for obj,key,fn in [(lab,'model_value',self.respond),(lab,'resolve_generation_config',lambda **kw:CONFIG)]:
            active=patch.object(obj,key,fn)
            active.start()
            self.addCleanup(active.stop)

    def respond(self,data,ins,kind,cfg):
        self.calls.append((data,ins,kind))
        if kind is lab.Draft:
            return ROLES['attempt' if '主攻' in ins else 'explore']
        if kind is lab.MergedDraft:
            return dict(route='代入',argument=MERGED,dependency='给定 a',decision=ROLES['decision'])
        if self.fail:
            raise RuntimeError('offline retry')
        return dict(verdict='survived_check',finding='首错=0',check='9+1=10',next_step='换数')

    def post(self,**values):
        return self.client.post(self.base+'/rounds',json={'mode':'team','problem':TASK,**values})

    def test_separate_cache_source_and_visibility(self):
        old=self.post().json()['rounds'][0]
        self.assertNotIn('trace',old)
        fresh=self.post(trace_steps=True).json()['rounds'][-1]
        self.assertEqual(fresh['roles'],ROLES)
        self.assertIn('P2 代入',self.calls[-2][0]['attempt']['argument'])
        self.assertEqual(self.calls[-1][0],dict(exact_problem=TASK,proposed_argument=fresh['draft']))
        self.assertNotIn('decision',self.calls[-1][0]['proposed_argument'])
        self.assertEqual(fresh['trace']['items'][1]['refs'],['P3'])
        self.assertEqual(len(self.post(trace_steps=True).json()['rounds']),2)
        self.assertEqual(len(self.calls),8)
        exported=self.client.get(self.base+'/markdown').text
        self.assertIn('P3　再加一得 10。',exported)
        self.assertEqual(exported.count('### 分步依据'),1)
        self.assertEqual(self.post(trace_steps='yes').status_code,422)

    def test_unstructured_task_preserves_legacy_cache(self):
        self.assertEqual(self.post(problem='1.5+2.3=?',trace_steps=True).status_code,200)
        rows=self.post(problem='1.5+2.3=?').json()['rounds']
        self.assertEqual(len(rows),1)
        self.assertNotIn('trace',rows[0])
        self.assertEqual(len(self.calls),4)
        self.assertEqual(self.calls[-2][1],lab.MERGE+lab.BOUNDARY)

    def test_resume_keeps_trace_without_regenerating_sources(self):
        self.fail=True
        self.assertEqual(self.post(trace_steps=True).status_code,502)
        self.fail=False
        row=self.post(trace_steps=True).json()['rounds'][0]
        self.assertIn('trace',row)
        self.assertTrue(row['audit'])
        self.assertEqual(len(self.calls),5)
