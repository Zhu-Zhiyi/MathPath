"""Paired reader endpoints are passive, paginated, and never invoke a model."""
import os
import tempfile
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
import main
import companion_reader as reader
import lecture_store as store

ID='11111111-1111-4111-8111-111111111111'


class ReaderTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(ignore_cleanup_errors=True);self.addCleanup(self.tmp.cleanup)
        e=patch.dict(os.environ,{'MATHPATH_DATA_DIR':self.tmp.name});e.start();self.addCleanup(e.stop)
        self.client=TestClient(main.app,base_url='http://127.0.0.1');self.addCleanup(self.client.close)
        pair=self.client.post('/canvas/pair',json={'extension_id':'a'*32}).json()
        self.headers={'Authorization':'Bearer '+pair['token'],'X-MathPath-Extension':'a'*32,'Origin':'chrome-extension://'+'a'*32}
        self.job={'filename':'合成课堂','clips':[{'index':c,'analysis':{'items':[{'title':f'定义 {c}-{i} <script>literal</script>','kind':'definition','start_seconds':float(c*60+i),'end_seconds':float(c*60+i+1)} for i in range(60)]}} for c in range(4)]}

    def test_requires_pairing_and_rejects_foreign_origins(self):
        for suffix in ['outline','chapters/0']:
            path=f'/canvas-bridge/video-jobs/{ID}/{suffix}'
            self.assertEqual(self.client.get(path).status_code,403)
            self.assertEqual(self.client.get(path,headers={**self.headers,'Origin':'https://foreign.invalid'}).status_code,403)

    def test_directory_is_bounded_and_retains_stable_item_identity(self):
        with patch.object(store,'get_job',return_value=self.job):
            a=self.client.get(f'/canvas-bridge/video-jobs/{ID}/outline',headers=self.headers).json()
            b=self.client.get(f'/canvas-bridge/video-jobs/{ID}/outline?page=1',headers=self.headers).json()
        self.assertEqual(len(a['entries']),200);self.assertTrue(a['has_more'])
        self.assertEqual(len(b['entries']),40);self.assertFalse(b['has_more'])
        self.assertFalse(set(r['id'] for r in a['entries'])&set(r['id'] for r in b['entries']))
        self.assertNotIn('analysis',a);self.assertIn('<script>literal</script>',a['entries'][0]['title'])

    def test_chapter_and_invalid_index(self):
        with patch.object(store,'get_job',return_value=self.job):
            a=self.client.get(f'/canvas-bridge/video-jobs/{ID}/chapters/2',headers=self.headers)
            self.assertEqual(a.status_code,200);self.assertEqual(a.json()['clip']['index'],2)
            for number in [-1,4,999]:self.assertEqual(self.client.get(f'/canvas-bridge/video-jobs/{ID}/chapters/{number}',headers=self.headers).status_code,404)

    def test_invalid_page_rejected(self):
        for p in ['-1','101','text']:
            self.assertEqual(self.client.get(f'/canvas-bridge/video-jobs/{ID}/outline?page={p}',headers=self.headers).status_code,422)


if __name__=='__main__':unittest.main()
