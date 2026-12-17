"""Offline contract checks for the forum. Synthetic strings stay in temporary workspaces."""
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier, Event
from types import SimpleNamespace
from unittest.mock import patch
from zipfile import ZipFile

from fastapi.testclient import TestClient
import forum_models
import main
import research_lab as lab
import research_forum as forum
from lecture_store import LectureError
from model_settings import GenerationConfig, SettingsError

DEFAULT=GenerationConfig(provider='api',base_url='https://test-only.invalid/v1',model='A',
                         api_format='chat_completions',output_mode='json_object',revision='0',api_key='mock-private')
SECOND=GenerationConfig(provider='api',base_url='https://other.invalid/v1',model='B',
                        api_format='responses',output_mode='json_schema',revision='1',api_key='mock-private-2')
PROFILE='3'*32
BODY={'mode':'forum','problem':'测试题 P','focus':{'attempt':'只给主攻的材料','explore':'只给探索的材料'},
      'assignments':{'explore':PROFILE,'review':PROFILE}}


class ForumContracts(unittest.TestCase):
    def patch(self,m,k,**kwargs):
        p=patch.object(m,k,**kwargs)
        self.addCleanup(p.stop)
        return p.start()

    def setUp(self):
        tmp=tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(tmp.cleanup)
        p=patch.dict(os.environ,{'MATHPATH_DATA_DIR':tmp.name})
        p.start()
        self.addCleanup(p.stop)
        self.client=TestClient(main.app,base_url='http://127.0.0.1')
        self.addCleanup(self.client.close)
        self.base=self.workspace()
        self.patch(lab,'resolve_generation_config',return_value=DEFAULT)
        self.saved=self.patch(forum,'profile_configuration',return_value=SECOND)
        self.patch(lab,'prior_art',return_value=[])
        self.calls=[]
        self.fail=None
        self.invalid=False
        self.before=lambda name:None
        self.patch(lab,'model_value',side_effect=self.fake)

    def workspace(self):
        create=self.client.post('/research/workspaces',json={'title':'论坛测试','intent':'study'})
        return '/research/lab/'+create.json()['id']

    def fake(self,payload,prompt,schema,config):
        if schema is lab.Draft:
            name='attempt' if prompt.startswith(lab.PROVE) else 'explore'
        elif schema is forum.Reply:
            name=payload['your_post']['route']+'_reply'
        else:
            name='merge' if schema is lab.MergedDraft else 'review'
        self.calls.append((name,payload,config.model))
        self.before(name)
        if name==self.fail:
            raise RuntimeError('mock-private')
        if schema is lab.Draft:
            return {'route':name,'argument':name+' 甲乙甲乙','dependency':'待核实'}
        if schema is forum.Reply:
            return {'quote':'根本不存在' if self.invalid and name=='explore_reply' else '甲乙',
                    'reason':'讨论细节','stance':'repair','action':'补足前提'}
        if schema is lab.MergedDraft:
            return {'route':'终稿','argument':'合稿推导','dependency':'仅有条件','decision':'隐藏取舍'}
        return {'verdict':'gap','finding':'未决','check':'复核依据','next_step':'进一步研究'}

    def submit(self,**changes):
        return self.client.post(self.base+'/rounds',json={**BODY,**changes})

    def test_role_visibility_and_models(self):
        result=self.submit()
        self.assertEqual(result.status_code,200,result.text)
        rec=result.json()
        self.assertEqual(rec['requests'],{})
        self.assertFalse(rec['discussions'])
        self.assertNotIn('mock-private',result.text)
        self.assertNotIn('.invalid',result.text)
        t=rec['rounds'][0]['forum']
        self.assertEqual(tuple(t['posts']),forum.POSTS)
        calls={k:(d,m) for k,d,m in self.calls}
        self.assertEqual({k:v[1] for k,v in calls.items()},
                         {'attempt':'A','explore':'B','attempt_reply':'A','explore_reply':'B','merge':'A','review':'B'})
        for key,other in [('attempt','explore'),('explore','attempt')]:
            self.assertEqual(calls[key][0]['assigned_task'],BODY['focus'][key])
            self.assertNotIn(BODY['focus'][other],str(calls[key][0]))
            self.assertNotIn('posts',calls[key][0])
            reply=calls[key+'_reply'][0]
            self.assertEqual(set(reply),{'exact_problem','your_post','peer_post'})
            self.assertEqual(reply['your_post']['route'],key)
            self.assertEqual(reply['peer_post']['route'],other)
            self.assertEqual(t['posts'][key+'_reply']['parents'],[other])
            self.assertEqual(t['posts'][key+'_reply']['location']['quote_matches'],2)
        self.assertEqual(list(calls['merge'][0]['posts']),list(forum.POSTS[:4]))
        self.assertEqual(calls['review'][0],{'exact_problem':BODY['problem'],
                      'proposed_argument':{'route':'终稿','argument':'合稿推导','dependency':'仅有条件'}})
        self.assertEqual(t['posts']['review']['parents'],['merge'])
        self.assertEqual(self.submit().json(),rec)
        self.assertEqual(len(self.calls),6)

    def test_parallel_pairs_and_duplicate_inflight(self):
        barrier=Barrier(2,timeout=5)
        entered=Event()
        release=Event()
        def hook(name):
            if name in forum.POSTS[:4]:
                barrier.wait()
            if name=='merge':
                entered.set()
                release.wait(6)
        self.before=hook
        with ThreadPoolExecutor(max_workers=1) as pool:
            task=pool.submit(self.submit)
            try:
                self.assertTrue(entered.wait(5))
                self.assertEqual(self.submit().status_code,409)
                state=self.client.get(self.base).json()
                self.assertEqual(len(state['discussions'][0]['posts']),4)
            finally:
                release.set()
            self.assertEqual(task.result().status_code,200)
        self.assertEqual(len(self.calls),6)

    def test_failed_steps_retry_only_missing_work(self):
        for failed in forum.POSTS:
            with self.subTest(failed=failed):
                self.base=self.workspace()
                self.calls=[]
                self.fail=failed
                res=self.submit()
                self.assertEqual(res.status_code,502,res.text)
                self.assertNotIn('mock-private',res.text)
                state=self.client.get(self.base).json()
                self.assertEqual(state['rounds'],[])
                self.assertEqual(state['requests'],{})
                t=state['discussions'][0]
                self.assertNotIn(failed,t['posts'])
                self.fail=None
                final=self.submit().json()
                self.assertEqual(final['rounds'][0]['id'],t['id'])
                self.assertFalse(final['discussions'])
                self.assertCountEqual([k for k,_,_ in self.calls],[*forum.POSTS,failed])

    def test_inexact_quote_prevents_merge(self):
        self.invalid=True
        r=self.submit()
        self.assertEqual(r.status_code,502)
        self.assertIn('引文未命中',r.text)
        self.assertEqual(len(self.calls),4)
        self.assertNotIn('explore_reply',self.client.get(self.base).json()['discussions'][0]['posts'])
        self.invalid=False
        self.assertEqual(self.submit().status_code,200)
        self.assertEqual(len(self.calls),7)

    def test_changed_task_or_profile_does_not_reuse_previous_thread(self):
        self.submit()
        self.submit(focus={'attempt':'不同任务'})
        r=self.submit(assignments={}).json()
        self.assertEqual(len({t['id'] for t in r['rounds']}),3)
        self.assertEqual(len(self.calls),18)
        other=self.workspace()
        self.assertFalse(self.client.get(other).json()['rounds'])

    def test_parent_and_export(self):
        t=self.submit().json()['rounds'][0]
        self.assertEqual(self.submit(parent=t['id'],problem='其他问题').status_code,422)
        self.assertEqual(self.submit(parent=t['id']).status_code,200)
        self.assertEqual(self.calls[6][1]['previous_check'],t['audit'])
        self.assertEqual(self.calls[7][1]['previous_route'],t['draft'])
        self.assertNotIn('previous_check',self.calls[-1][1])
        raw=self.client.get(self.base+'/rounds/'+t['id']+'/do-math.zip')
        self.assertEqual(raw.status_code,200)
        with ZipFile(io.BytesIO(raw.content)) as archive:
            md=archive.read('attempts.md').decode()
            for phrase in ('主攻 回复 探索','探索 回复 主攻','原帖摘录','隐藏取舍','复核依据'):
                self.assertIn(phrase,md)
            self.assertNotIn('mock-private',md)
            self.assertNotIn(PROFILE,md)

    def test_bad_request_never_starts_models(self):
        for changes in ({'mode':'quick'},{'mode':'team'},{'problem':'   '},{'focus':{'merge':'不允许'}},
                        {'focus':{'attempt':' '}},{'focus':{'explore':'X'*241}},
                        {'assignments':{'review':'unknown'}},{'assignments':{'new':'default'}}):
            with self.subTest(changes=changes):
                self.assertEqual(self.submit(**changes).status_code,422)
        self.saved.side_effect=SettingsError('mock-private')
        res=self.submit()
        self.assertEqual(res.status_code,422)
        self.assertNotIn('mock-private',res.text)
        self.assertFalse(self.calls)

    def test_connector_discovery_returns_labels_only(self):
        self.patch(forum_models,'public_profiles',return_value={'profiles':[{
            'id':PROFILE,'name':'已保存配置','model':'B','base_url':'https://other.invalid','api_key':'mock-private'}]})
        self.patch(forum_models,'executable',side_effect=lambda k:'local-only' if k=='gemini-cli' else None)
        result=self.client.get('/research/lab/forum/connectors')
        self.assertEqual(result.headers.get('cache-control'),'no-store')
        self.assertEqual([v['id'] for v in result.json()['options']],['default',PROFILE,'gemini-cli'])
        for name in ('mock-private','local-only','other.invalid'):
            self.assertNotIn(name,result.text)
        self.assertEqual(self.submit(assignments={'review':'codex-cli'}).status_code,422)
        self.assertFalse(self.calls)

    def test_cli_adapters_enforce_structured_posts_and_cleanup(self):
        self.patch(forum_models,'executable',return_value='unit-test-model')
        draft={'argument':'测试','route':'第一步','dependency':'前提'}
        dirs=[]
        def run(cmd,**opts):
            wd=Path(opts['cwd'])
            dirs.append(wd)
            self.assertFalse(opts.get('shell'))
            self.assertIn('--sandbox',cmd)
            if 'exec' in cmd:
                self.assertIn('--ignore-user-config',cmd)
                self.assertIn('read-only',cmd)
                self.assertIn('测试题',opts['input'].decode())
                Path(cmd[cmd.index('--output-last-message')+1]).write_text(json.dumps(draft))
                return SimpleNamespace(returncode=0)
            self.assertIn('--disable-slash-commands',cmd)
            return SimpleNamespace(returncode=0,stdout=json.dumps({'status':'SUCCESS','structured_output':draft}).encode())
        calls=self.patch(forum_models.subprocess,'run',side_effect=run)
        for kind in forum_models.CLI_MODELS:
            self.assertEqual(forum_models.invoke({'problem':'测试题'},'内容',lab.Draft,
                                                 forum_models.cli_config(kind),None),draft)
        self.assertTrue(all(not p.exists() for p in dirs))
        calls.side_effect=None
        calls.return_value=SimpleNamespace(returncode=0,stdout=b'invalid')
        with self.assertRaises(LectureError):
            forum_models.invoke({},'内容',lab.Draft,forum_models.cli_config('gemini-cli'),None)


if __name__=='__main__':
    unittest.main()
