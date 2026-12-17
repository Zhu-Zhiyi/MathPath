"""Search local saved bodies and route to the exact record without a model."""
import os
import tempfile
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
import main
import library_store as library
import llm_client


class LocalSearchTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(temp.cleanup)
        env = patch.dict(os.environ, {'MATHPATH_DATA_DIR':temp.name})
        env.start(); self.addCleanup(env.stop)
        self.client = TestClient(main.app, base_url='http://127.0.0.1')
        self.addCleanup(self.client.close)

    def test_search_body_beyond_recents_and_literal_query(self):
        graph = {'target_id':'base','nodes':[{'id':'base','label':'隐藏的范畴论内容','prerequisite_sets':[]}]}
        target = library.create_history(title='早期学习', goal='目标', graph=graph,
                                        state={'notes':{'base':'literal %_needle 与自然变换'}})
        for i in range(14):
            library.create_history(title=f'其他学习{i}',goal='其他',graph=graph)
        with patch.object(llm_client,'generate_text',side_effect=AssertionError('local only')):
            rows = self.client.get('/library/search',params={'q':'%_needle'}).json()['items']
        self.assertEqual([r['id'] for r in rows], [target['id']])
        self.assertIn('%_needle',rows[0]['snippet'])
        self.assertEqual(rows[0]['url'],'/?history='+target['id'])
        self.assertEqual(self.client.get('/library/search',params={'q':"' OR 1=1--"}).json()['items'],[])

    def test_research_source_and_theorem_links(self):
        w = self.client.post('/research/workspaces',json={'title':'研究起点','intent':'study'}).json()['id']
        data=self.client.post('/research/lab/'+w+'/papers',json={'title':'无关键词的标题','reading_scope':'excerpt','source_text':'A synthetic Yoneda fixture.'}).json()
        p=data['papers'][0]['id']
        t=self.client.post('/research/theorems',json={'name':'合成引理','category':'nonstandard','statement':'Yoneda fixture only','source':'合成材料','workspace_id':w}).json()
        self.assertIn('id',t)
        rows=self.client.get('/library/search',params={'q':'yoneda'}).json()['items']
        self.assertEqual({r['kind'] for r in rows},{'paper','theorem'})
        self.assertTrue(any(r['url'].endswith('#paper-'+p) for r in rows))
        self.assertTrue(any(r['url'].endswith('#theorem-'+t['id']) for r in rows))
        self.assertTrue(all('workspace='+w in r['url'] for r in rows))

    def test_search_origin_size_and_blank(self):
        self.assertEqual(self.client.get('/library/search',params={'q':'   '}).json()['items'],[])
        self.assertEqual(self.client.get('/library/search',params={'q':'a'*201}).status_code,422)
        self.assertEqual(self.client.get('/library/search?q=x',headers={'Origin':'https://foreign.invalid'}).status_code,403)


if __name__=='__main__':unittest.main()
