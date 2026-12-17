"""Independent encrypted connections and request-scoped selection isolation."""
import json
import os
from pathlib import Path
import tempfile
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
import main
import model_settings as settings

def protect(raw, *, decrypt=False): return bytes(v ^ 0xA5 for v in raw)
def body(name='A', **changes):
    return dict(name=name,provider='api',base_url='https://synthetic.invalid/v1',model=name,
                api_format='chat_completions',output_mode='json_object',api_key='synthetic-'+name,**changes)

class ProfileTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory(ignore_cleanup_errors=True);self.addCleanup(temp.cleanup)
        self.file=Path(temp.name)/'api_settings.dpapi'
        for p in (patch.dict(os.environ,{'MATHPATH_DATA_DIR':temp.name}),patch.object(settings,'SETTINGS_FILE',self.file),patch.object(settings,'protect_bytes',side_effect=protect)):
            p.start();self.addCleanup(p.stop)
        self.client=TestClient(main.app,base_url='http://127.0.0.1');self.addCleanup(self.client.close)

    def test_independent_saved_connections_and_public_metadata(self):
        a=settings.save_profile(body());b=settings.save_profile(body('B'))
        self.assertFalse(self.file.exists(),'saving profiles does not overwrite default settings')
        data=self.client.get('/settings/model/profiles').json()
        self.assertEqual({p['id'] for p in data['profiles']},{a['id'],b['id']})
        self.assertNotIn('synthetic-A',json.dumps(data))
        self.assertNotIn(b'synthetic-A',self.file.with_name('model_profiles.dpapi').read_bytes())
        self.assertEqual(settings.profile_configuration(a['id']).api_key,'synthetic-A')
        self.assertEqual(settings.profile_configuration(b['id']).model,'B')

    def test_edit_preserves_only_same_endpoint_key_and_snapshot(self):
        a=settings.save_profile(body());configuration=settings.profile_configuration(a['id'])
        with self.assertRaises(settings.SettingsError):settings.save_profile({'id':a['id'],'name':'changed','base_url':'https://other.invalid/v1'})
        self.assertEqual(settings.profile_configuration(a['id']).api_key,'synthetic-A')
        updated=settings.save_profile({'id':a['id'],'name':'A2','model':'A2'})
        self.assertNotEqual(a['revision'],updated['revision'])
        token=settings.request_configuration.set(configuration)
        try:self.assertEqual(settings.resolve_generation_config().model,'A')
        finally:settings.request_configuration.reset(token)
        self.assertEqual(settings.profile_configuration(a['id']).model,'A2')

    def test_concurrent_requests_remain_separate(self):
        a=settings.save_profile(body());b=settings.save_profile(body('B'));barrier=Barrier(2)
        def build(text):
            first=settings.resolve_generation_config();barrier.wait(timeout=10)
            second=settings.resolve_generation_config();self.assertEqual(first,second)
            return {'target_id':'n','nodes':[{'id':'n','label':first.model,'prerequisite_sets':[]}]}
        def call(ident):return self.client.post('/analyze',json={'text':'synthetic'},headers={'X-MathPath-Model-Profile':ident})
        with patch.object(main,'build_graph',side_effect=build),ThreadPoolExecutor(max_workers=2) as pool:
            futures=[pool.submit(call,p['id']) for p in (a,b)]
            responses=[f.result(timeout=20) for f in futures]
        self.assertEqual([r.status_code for r in responses],[200,200])
        self.assertEqual([r.json()['nodes'][0]['label'] for r in responses],['A','B'])
        self.assertIsNone(settings.request_configuration.get())

    def test_invalid_secret_inputs_do_not_echo_and_unauthorized_bridge(self):
        value=body();value['api_key']='synthetic-secret\ninvalid'
        r=self.client.post('/settings/model/profiles',json=value)
        self.assertEqual(r.status_code,400);self.assertNotIn('synthetic-secret',r.text)
        self.assertEqual(self.client.get('/canvas-bridge/model-profiles').status_code,403)
        self.assertEqual(self.client.get('/settings/model/profiles',headers={'Origin':'https://foreign.invalid'}).status_code,403)
        self.assertEqual(self.client.post('/analyze',json={'text':'x'},headers={'X-MathPath-Model-Profile':'0'*32}).status_code,400)

    def test_paired_sidebar_can_use_profile_without_default_key(self):
        a=settings.save_profile(body())
        pair=self.client.post('/canvas/pair',json={'extension_id':'a'*32}).json()
        headers={'Authorization':'Bearer '+pair['token'],'X-MathPath-Extension':'a'*32,'Origin':'chrome-extension://'+'a'*32}
        metadata=self.client.get('/canvas-bridge/model-profiles',headers=headers)
        self.assertEqual(metadata.status_code,200);self.assertNotIn('synthetic-A',metadata.text)
        self.assertFalse(self.client.get('/canvas-bridge/video-settings',headers=headers).json()['configured'])
        response=self.client.get('/canvas-bridge/video-settings',headers={**headers,'X-MathPath-Model-Profile':a['id']})
        self.assertEqual(response.status_code,200);self.assertTrue(response.json()['configured'])
        self.assertEqual(response.json()['model'],'A')

if __name__=='__main__':unittest.main()
