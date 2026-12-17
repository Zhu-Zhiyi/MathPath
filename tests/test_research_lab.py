"""Literature provenance, workspace isolation and tentative question workflow."""
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from uuid import uuid4
from fastapi.testclient import TestClient
import main
import research_lab as lab
from model_settings import GenerationConfig

CONFIG=GenerationConfig(provider='api',base_url='https://synthetic.invalid/v1',model='synthetic',api_format='chat_completions',output_mode='json_object',revision='test',api_key='synthetic-key')
TEXT='Let V be a finite dimensional vector space. The kernel of a linear map is a subspace. This fixture is not a real paper.'


class LabTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(ignore_cleanup_errors=True);self.addCleanup(self.tmp.cleanup)
        p=patch.dict(os.environ,{'MATHPATH_DATA_DIR':self.tmp.name});p.start();self.addCleanup(p.stop)
        self.client=TestClient(main.app,base_url='http://127.0.0.1');self.addCleanup(self.client.close)
        self.w=self.client.post('/research/workspaces',json={'title':'合成研究','intent':'study'}).json()['id']
        self.base='/research/lab/'+self.w
        p=patch.object(lab,'resolve_generation_config',return_value=CONFIG);p.start();self.addCleanup(p.stop)

    def paper(self):
        r=self.client.post(self.base+'/papers',json={'title':'Synthetic','reading_scope':'excerpt','source_text':TEXT})
        self.assertEqual(r.status_code,200,r.text);return r.json()['papers'][0]['id']

    def test_reading_progress_uses_exact_source_and_survives_retry(self):
        pid = self.paper()
        url = self.base + '/papers/' + pid + '/read'
        value = {'title':'Kernels', 'quote':'kernel of a linear map', 'author':'The text states closure.',
                 'explanation':'Check the zero vector and closure.', 'next_question':'Why linearity?'}
        with patch.object(lab, 'model_value', return_value=value) as model:
            opened = self.client.post(url, json={'after':0})
            self.assertEqual(opened.status_code, 200, opened.text)
            self.assertEqual(self.client.post(url, json={'after':0}).json(), opened.json())
            self.assertEqual(self.client.post(url, json={'after':0,'question':'Different'}).status_code, 409)
            model.assert_called_once()
            second = self.client.post(url, json={'after':1})
            self.assertEqual(second.status_code, 200)
            args = model.call_args.args[0]
            self.assertEqual(args['scope'], 'excerpt')
            self.assertEqual(args['question'], value['next_question'])
        with patch.object(lab,'model_value',return_value=dict(value,quote='untraceable')):
            self.assertEqual(self.client.post(url,json={'after':2}).status_code,502)
        steps = self.client.get(self.base+'/papers/'+pid).json()['reading']
        self.assertEqual(len(steps), 2)
        self.assertEqual(TEXT[steps[0]['char_start']:steps[0]['char_end']], value['quote'])
        self.assertIn(value['next_question'], self.client.get(self.base+'/markdown').text)

    def test_pdf_import_handles_page_bounds_and_empty_pages_locally(self):
        from io import BytesIO
        from pypdf import PdfWriter
        from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject
        source = PdfWriter()
        source.add_blank_page(width=300,height=300)
        page = source.add_blank_page(width=300,height=300)
        font = DictionaryObject({NameObject('/Type'):NameObject('/Font'),NameObject('/Subtype'):NameObject('/Type1'),NameObject('/BaseFont'):NameObject('/Helvetica')})
        page[NameObject('/Resources')] = DictionaryObject({NameObject('/Font'):DictionaryObject({NameObject('/F1'):font})})
        stream = DecodedStreamObject()
        stream.set_data(b'BT /F1 12 Tf 20 80 Td (Linear maps preserve zero.) Tj ET')
        page[NameObject('/Contents')] = source._add_object(stream)
        data = BytesIO()
        source.write(data)
        with patch.object(lab, 'model_value', side_effect=AssertionError):
            reply = self.client.post('/research/lab/pdf-text?start=2',content=data.getvalue())
            self.assertEqual(reply.status_code,200,reply.text)
            self.assertIn('Linear maps preserve zero.',reply.json()['text'])
            self.assertEqual((reply.json()['start'],reply.json()['end'],reply.json()['pages']),(2,2,2))
            self.assertEqual(self.client.post('/research/lab/pdf-text?start=3',content=data.getvalue()).status_code,422)
            self.assertEqual(self.client.post('/research/lab/pdf-text',content=b'hello').status_code,422)

    def evidence(self):
        pid=self.paper()
        row={'title':'Kernel','quote':'The kernel of a linear map is a subspace.','objects':'Linear map','assumptions':['Linear'],'conclusion':'Kernel is a subspace','proof_method':'Not supplied','limitations':['Not a proof.']}
        with patch.object(lab,'model_value',return_value={'evidence':[row]}):
            r=self.client.post(self.base+'/papers/'+pid+'/extract')
        self.assertEqual(r.status_code,200,r.text);return r.json()['evidence'][0]

    def test_passive_save_dedup_scope_and_markdown(self):
        with patch.object(lab,'model_value',side_effect=AssertionError('passive')):
            self.paper();self.paper();r=self.client.get(self.base).json()
        self.assertEqual(len(r['papers']),1);self.assertNotIn('source_text',r['papers'][0]);self.assertFalse(r['papers'][0]['metadata_verified'])
        self.assertTrue(lab.path(self.w).with_name('文献与候选问题.md').is_file())
        self.assertIn('Synthetic',self.client.get(self.base+'/markdown').text)

    def test_evidence_quote_locates_in_exact_material(self):
        e=self.evidence();self.assertEqual(TEXT[e['char_start']:e['char_end']],e['quote']);self.assertTrue(e['review_required'])
        self.assertNotIn('synthetic-key',lab.path(self.w).read_text(encoding='utf-8'))

    def test_duplicate_quote_reports_ambiguity_in_evidence_reading_and_markdown(self):
        quote='这列函数一致收敛于零函数。'
        text='📘 对 x^n，这句是错的。'+quote+'\n对 x/n，估计成立。'+quote
        papers=self.client.post(self.base+'/papers',json={'title':'同句异义','reading_scope':'excerpt',
                                                          'source_text':text}).json()['papers']
        pid=papers[0]['id']
        entry={'title':'一致收敛','quote':quote,'objects':'x/n','assumptions':['0≤x≤1'],
               'conclusion':quote,'proof_method':'一致估计','limitations':[]}
        step={'title':'一致收敛','quote':quote,'author':quote,'explanation':'检查上下文','next_question':'对象相同吗？'}
        with patch.object(lab,'model_value',side_effect=[{'evidence':[entry]},step]):
            response=self.client.post(self.base+'/papers/'+pid+'/extract')
            evidence=response.json()['evidence'][0]
            result=self.client.post(self.base+'/papers/'+pid+'/read',json={'after':0}).json()
        for row in [evidence,result['papers'][0]['reading'][0]]:
            self.assertEqual(row['quote_matches'],2)
            self.assertEqual(text[row['char_start']:row['char_end']],quote)
        self.assertEqual(self.client.get(self.base+'/markdown').text.count('2 处相同短引'),2)

    def test_quote_offsets_include_overlap_and_preserve_old_records(self):
        self.assertEqual(lab.quote_location('🙂aaaa','aaa'),{'char_start':1,'char_end':4,'quote_matches':2})
        self.assertIn('旧记录',lab.quote_scope({'char_start':1,'char_end':4}))
        self.assertIn('含首不含尾',lab.quote_scope(lab.quote_location('🙂这是第一句','第一句')))
        for q in ('', '   ', '不存在'):
            with self.assertRaises(lab.store.LectureError):
                lab.quote_location('前文   结论',q)

    def test_review_is_available_without_credentials(self):
        page=self.client.get('/static/review.html')
        self.assertEqual(page.status_code,200)
        self.assertIn('复核工作台',page.text)
        self.assertIn("connect-src 'none'",page.text)
        self.assertIn('/static/review.html',self.client.get('/static/research.html').text)

    def test_invented_quote_rejected_and_no_partial_save(self):
        pid=self.paper()
        row={'title':'Fake','quote':'This quotation does not exist in the material.','objects':'X','assumptions':[],'conclusion':'X','proof_method':'X','limitations':[]}
        with patch.object(lab,'model_value',return_value={'evidence':[row]}):r=self.client.post(self.base+'/papers/'+pid+'/extract')
        self.assertEqual(r.status_code,502);self.assertEqual(self.client.get(self.base).json()['evidence'],[])

    def test_metadata_does_not_become_full_text(self):
        r=self.client.post(self.base+'/papers',json={'title':'Metadata only'}).json();pid=r['papers'][0]['id']
        with patch.object(lab,'model_value',side_effect=AssertionError('no material')):self.assertEqual(self.client.post(self.base+'/papers/'+pid+'/extract').status_code,422)

    def test_project_isolation_and_foreign_origin(self):
        p=self.paper();other=self.client.post('/research/workspaces',json={'title':'Other','intent':'study'}).json()['id']
        self.assertEqual(self.client.get('/research/lab/'+other+'/papers/'+p).status_code,404)
        self.assertEqual(self.client.get(self.base,headers={'Origin':'https://foreign.invalid'}).status_code,403)

    def test_candidate_retry_and_status_never_certifies_novelty(self):
        e=self.evidence();q={'question':'Can we test another construction?','evidence_ids':[e['id']],'change':'Change construction','obstacles':['Known counterexamples must be searched'],'missing_checks':['Search recent and classical literature'],'minimal_task':'Reproduce an example','next_learning_goal':'Understand kernels of linear maps'}
        body={'evidence_ids':[e['id']],'resources':'One week','request_id':str(uuid4())}
        with patch.object(lab,'model_value',return_value={'candidates':[q]}) as model:
            first=self.client.post(self.base+'/questions',json=body);again=self.client.post(self.base+'/questions',json=body)
        self.assertEqual(first.status_code,200,first.text);self.assertEqual(model.call_count,1);self.assertEqual(first.json(),again.json())
        state=first.json();record=state['questions'][0]
        self.assertEqual(record['status'],'literature_check');self.assertTrue(record['review_required'])
        self.assertEqual(self.client.post(self.base+'/questions/'+record['id']+'/status',json={'status':'novel','expected_revision':state['revision']}).status_code,422)
        chosen=self.client.post(self.base+'/questions/'+record['id']+'/status',json={'status':'selected','expected_revision':state['revision']}).json()
        self.assertTrue(chosen['questions'][0]['review_required'])

    def test_no_provider_explains_the_offline_option_before_generation(self):
        with patch.object(lab,'resolve_generation_config',side_effect=lab.SettingsError('missing')), \
                patch.object(lab,'model_value') as generate:
            response=self.client.post(self.base+'/rounds',json={'problem':'测试未配置状态。','mode':'team'})
            self.assertEqual(response.status_code,422)
            self.assertIn('免登录',response.text)
            generate.assert_not_called()
            self.assertEqual(self.client.get(self.base).json()['rounds'],[])

    def test_four_role_parallel_handoff_and_separate_quick_cache(self):
        from threading import Barrier
        gate=Barrier(2,timeout=4)
        question='检查这个候选。'
        seen={}
        def generate(payload,instructions,schema,config):
            if instructions.startswith(lab.PROVE) or instructions.startswith(lab.EXPLORE):
                role='attempt' if instructions.startswith(lab.PROVE) else 'explore'
                seen[role]=set(payload)
                gate.wait()
                return {'route':role,'argument':role+' private hypothesis','dependency':'hypothesis'}
            if schema is lab.MergedDraft:
                seen['merge']=payload
                return {'route':'chosen route','argument':'joint argument','dependency':'check this',
                        'decision':'keep the lemma, drop the assumption'}
            if schema is lab.Audit:
                seen['audit']=payload
                return {'verdict':'gap','finding':'finding','check':'check','next_step':'next'}
            return {'route':'quick','argument':'quick argument','dependency':'missing condition'}
        body={'mode':'team','problem':question}
        with patch.object(lab,'model_value',side_effect=generate) as model:
            result=self.client.post(self.base+'/rounds',json=body)
            self.assertEqual(result.status_code,200,result.text)
            row=result.json()['rounds'][0]
            self.assertEqual(model.call_count,4)
            self.assertEqual(seen['attempt'],seen['explore'])
            self.assertFalse({'attempt','explore'}&seen['attempt'])
            self.assertEqual(seen['merge']['attempt']['route'],'attempt')
            self.assertEqual(seen['merge']['explore']['route'],'explore')
            self.assertEqual(set(seen['audit']),{'exact_problem','proposed_argument'})
            self.assertNotIn('private hypothesis',str(seen['audit']))
            self.assertNotIn('decision',seen['audit']['proposed_argument'])
            self.assertEqual(row['roles']['decision'],'keep the lemma, drop the assumption')
            self.assertEqual(self.client.post(self.base+'/rounds',json=body).status_code,200)
            self.assertEqual(model.call_count,4)
            quick=self.client.post(self.base+'/rounds',json={'problem':question}).json()['rounds']
            self.assertEqual(model.call_count,6)
            self.assertEqual([r['mode'] for r in quick],['team','quick'])
            self.assertEqual(self.client.post(self.base+'/rounds',json={'mode':'unknown','problem':question}).status_code,422)
            self.assertEqual(model.call_count,6)
        exported=self.client.get(self.base+'/markdown').text
        self.assertIn('合稿依据',exported)
        self.assertIn('attempt private hypothesis',exported)
        self.assertNotIn('synthetic-key',exported)

    def test_team_keeps_completed_work_when_a_leg_merge_and_review_fail(self):
        from collections import Counter
        calls=Counter()
        def generate(payload,instructions,schema,config):
            role=('attempt' if instructions.startswith(lab.PROVE) else
                  'explore' if instructions.startswith(lab.EXPLORE) else
                  'merge' if schema is lab.MergedDraft else 'review')
            calls[role]+=1
            if role!='attempt' and calls[role]==1:
                raise RuntimeError('test condition')
            draft={'route':role,'argument':'a','dependency':'b'}
            if role=='merge':return {**draft,'decision':'basis'}
            if role=='review':return {'verdict':'gap','finding':'finding','check':'check','next_step':'next'}
            return draft
        body={'problem':'起草、合稿与审查的失败恢复测试','mode':'team'}
        with patch.object(lab,'model_value',side_effect=generate):
            for expected in (502,502,502,200):
                reply=self.client.post(self.base+'/rounds',json=body)
                self.assertEqual(reply.status_code,expected,reply.text)
                self.assertEqual(self.client.get(self.base).json()['requests'],{})
            self.assertEqual(calls,Counter(attempt=1,explore=2,merge=2,review=2))
            self.assertEqual(len(reply.json()['rounds']),1)
            self.assertFalse(any(k.startswith('team:') for k in lab.read(self.w)['requests']))

    def test_round_checkpoint_review_continuation_and_handoff(self):
        from io import BytesIO
        from zipfile import ZipFile
        body = {'problem':'并闭集猜想是否在这个特例中成立？'}
        draft = {'route':'Try small families','argument':'Check the one-set case','dependency':'Check assumptions'}
        audit = {'verdict':'gap','finding':'Missing a hypothesis','check':'Test the empty family','next_step':'Specify nonemptiness'}
        with patch.object(lab,'model_value',side_effect=[draft,RuntimeError('offline')]):
            response = self.client.post(self.base+'/rounds',json=body)
        self.assertEqual(response.status_code,502)
        saved = self.client.get(self.base).json()['rounds'][0]
        self.assertEqual(saved['draft'],draft)
        self.assertIsNone(saved['audit'])
        self.assertTrue(saved['sources'])
        with patch.object(lab,'model_value',return_value=audit) as model:
            for _ in range(2):
                response = self.client.post(self.base+'/rounds',json=body)
                self.assertEqual(response.status_code,200,response.text)
            self.assertEqual(model.call_count,1)
            self.assertNotIn('prior_attempts',model.call_args.args[0])
        with patch.object(lab,'model_value',side_effect=[draft,audit]) as model:
            response = self.client.post(self.base+'/rounds',json={**body,'parent':saved['id']})
            self.assertEqual(len(response.json()['rounds']),2)
            self.assertEqual(model.call_args_list[0].args[0]['previous_check'],audit)
        archive = self.client.get(self.base+'/rounds/'+saved['id']+'/do-math.zip')
        with ZipFile(BytesIO(archive.content)) as z:
            self.assertEqual(z.read('root.md').decode().strip(),body['problem'])
            self.assertIn(audit['finding'],z.read('attempts.md').decode())

    def test_foreign_evidence_and_invalid_model_citations_rejected(self):
        e=self.evidence();body={'evidence_ids':['foreign'],'request_id':str(uuid4())}
        self.assertEqual(self.client.post(self.base+'/questions',json=body).status_code,422)
        q={'question':'Fake','evidence_ids':['foreign'],'change':'X','obstacles':[],'missing_checks':['Check'],'minimal_task':'X','next_learning_goal':'X'}
        with patch.object(lab,'model_value',return_value={'candidates':[q]}):
            self.assertEqual(self.client.post(self.base+'/questions',json={'evidence_ids':[e['id']],'request_id':str(uuid4())}).status_code,502)
        self.assertEqual(self.client.get(self.base).json()['questions'],[])


if __name__=='__main__':unittest.main()
