"""Protect paid-job idempotence; these tests never call a provider."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from video_pipeline.providers import fingerprint, runway_video, save_json, speech


class PaidJobTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.folder=Path(self.temp.name)
        self.spec={'prompt':'A person smiling','duration':8,'seed':42}
        self.body={'model':'gen4.5','promptText':self.spec['prompt'],'ratio':'720:1280','duration':8,'seed':42}

    @patch('video_pipeline.providers.requests.get',side_effect=AssertionError('unexpected network call'))
    @patch('video_pipeline.providers.requests.post',side_effect=AssertionError('unexpected paid call'))
    def test_completed_video_is_reused(self,*_):
        save_json(self.folder/'runway.json',{'id':'saved-job','fingerprint':fingerprint(self.body),'status':'SUCCEEDED'})
        (self.folder/'footage.mp4').write_bytes(b'cached-test-file')
        self.assertEqual(runway_video(self.spec,self.folder),self.folder/'footage.mp4')

    @patch('video_pipeline.providers.requests.post',side_effect=AssertionError('unexpected paid call'))
    def test_changed_prompt_does_not_silently_reuse_or_rebuy(self,*_):
        save_json(self.folder/'runway.json',{'id':'old-job','fingerprint':'old-request'})
        with self.assertRaisesRegex(RuntimeError,'generation changed'):
            runway_video(self.spec,self.folder)

    @patch('video_pipeline.providers.requests.post',side_effect=AssertionError('unexpected paid call'))
    def test_uncertain_submission_must_be_reconciled(self,*_):
        save_json(self.folder/'runway.json',{'fingerprint':fingerprint(self.body),'status':'SUBMITTING'})
        with self.assertRaisesRegex(RuntimeError,'no task ID'):
            runway_video(self.spec,self.folder)

    @patch('video_pipeline.providers.requests.post',side_effect=AssertionError('unexpected paid call'))
    def test_unchanged_speech_is_reused(self,*_):
        text='Different stomach.';voice='stock-voice';target=self.folder/'voice.mp3'
        body={'voice':voice,'text':text,'model_id':'eleven_multilingual_v2',
              'voice_settings':{'stability':.42,'similarity_boost':.75,'style':.25,'speed':1.06}}
        target.write_bytes(b'cached-test-audio')
        save_json(target.with_suffix('.json'),{'fingerprint':fingerprint(body)})
        self.assertEqual(speech(text,voice,target),target)


if __name__=='__main__':unittest.main()
