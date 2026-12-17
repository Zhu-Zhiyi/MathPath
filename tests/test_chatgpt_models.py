"""Model choices are cached safely; refresh is explicit and never generates."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
import main
import chatgpt_models as catalog
import chatgpt_login as login
import model_settings as settings

class CatalogTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory(ignore_cleanup_errors=True);self.addCleanup(temp.cleanup)
        p=patch.object(login,'SESSION_FILE',Path(temp.name)/'session.dpapi');p.start();self.addCleanup(p.stop)
        self.client=TestClient(main.app,base_url='http://127.0.0.1');self.addCleanup(self.client.close)

    def test_cached_catalog_never_reads_login_and_ignores_extra_fields(self):
        catalog.save({'models':[{'slug':'synthetic-a','display_name':'A','visibility':'list','secret':'canary'},
                                {'slug':'hidden','visibility':'hidden'},{'slug':'javascript:bad()','visibility':'list'}]})
        with patch.object(login,'get_usable_session',side_effect=AssertionError('passive')):
            r=self.client.get('/settings/chatgpt/models')
        self.assertEqual(r.status_code,200);self.assertEqual(r.json()['models'],[{'id':'synthetic-a','name':'A'}]);self.assertNotIn('canary',r.text)

    def test_explicit_refresh_queries_catalog_not_generation(self):
        with patch.object(login,'get_usable_session',return_value={'access_token':'synthetic-token'}),patch.object(login,'request_json',return_value={'models':[{'slug':'synthetic-b','visibility':'list'}]}) as req:
            r=self.client.post('/settings/chatgpt/models/refresh')
        self.assertEqual(r.status_code,200);self.assertTrue(req.call_args.args[0].endswith('/models'));self.assertNotIn('synthetic-token',r.text)
        self.assertEqual(self.client.post('/settings/chatgpt/models/refresh',headers={'Origin':'https://foreign.invalid'}).status_code,403)

    def test_saved_chatgpt_model_is_used(self):
        with patch.object(settings,'_load_locked',return_value={**settings._defaults(),'provider':'chatgpt','model':'synthetic-selected'}):
            self.assertEqual(settings.resolve_generation_config(default_model='other').model,'synthetic-selected')

if __name__=='__main__':unittest.main()
