"""Preferences persist independently, are bounded, and never connect a model."""
import os
import tempfile
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
import main
import appearance
import local_video
from model_settings import GenerationConfig
import llm_client


class AppearanceTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(ignore_cleanup_errors=True);self.addCleanup(self.tmp.cleanup)
        p=patch.dict(os.environ,{'MATHPATH_DATA_DIR':self.tmp.name});p.start();self.addCleanup(p.stop)
        self.client=TestClient(main.app,base_url='http://127.0.0.1');self.addCleanup(self.client.close)

    def test_default_and_roundtrip_without_model(self):
        with patch.object(llm_client,'generate_text',side_effect=AssertionError('passive')):
            self.assertEqual(self.client.get('/settings/appearance').json()['language'],'zh')
            body={'language':'dual','theme':'paper','font':'serif','font_size':18,'line_height':2.0,'accent':'#2463b5'}
            self.assertEqual(self.client.post('/settings/appearance',json=body).json(),body)
            self.assertEqual(self.client.get('/settings/appearance').json(),body)

    def test_validation_and_origin(self):
        default=appearance.read()
        for key,value in [('language','unknown'),('theme','url(x)'),('font','</style>'),('font_size',50),('line_height',3.0),('accent','url(secret)')]:
            self.assertEqual(self.client.post('/settings/appearance',json={**default,key:value}).status_code,422)
        self.assertEqual(self.client.post('/settings/appearance',json=default,headers={'Origin':'https://foreign.invalid'}).status_code,403)
        self.assertEqual(self.client.get('/canvas-bridge/ui-preferences').status_code,403)
        pair=self.client.post('/canvas/pair',json={'extension_id':'a'*32}).json()
        headers={'Authorization':'Bearer '+pair['token'],'X-MathPath-Extension':'a'*32,'Origin':'chrome-extension://'+'a'*32}
        self.assertEqual(self.client.get('/canvas-bridge/ui-preferences',headers=headers).json(),default)

    def test_generated_language_policy_preserves_original_material(self):
        config=GenerationConfig(provider='api',base_url='https://synthetic.invalid/v1',model='fake',api_format='chat_completions',output_mode='json_object',revision='test',api_key='synthetic')
        source='原文 quote stays unchanged'
        appearance.save(appearance.Preferences(language='en'))
        with patch.object(llm_client,'_generate_api',return_value='ok') as gen:
            llm_client.generate_text(source,instructions='Return JSON.',configuration=config)
        self.assertEqual(gen.call_args.args[0],source)
        self.assertIn('English',gen.call_args.args[2]);self.assertIn('verbatim',gen.call_args.args[2])
        appearance.save(appearance.Preferences())
        with patch.object(llm_client,'_generate_api',return_value='ok') as gen:
            llm_client.generate_text(source,instructions='Return JSON.',configuration=config)
        self.assertEqual(gen.call_args.args[2],'Return JSON.')

    def test_progress_file_lock_is_not_a_lecture_failure(self):
        from pathlib import Path
        with patch.object(local_video,'atomic_write',side_effect=PermissionError('synthetic Windows sharing lock')):
            local_video.state(Path(self.tmp.name),'progress')


if __name__=='__main__':unittest.main()
