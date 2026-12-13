# Synthetic sound fixtures for the Parler environment.
import io
import json
import sys
import unittest
from pathlib import Path

import numpy as np
import soundfile as sf

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'.deployment/merimarzi_private'))
from divya_v2 import master, render_v2, RATE
from hinglish import pronounce
from indic_preview import segments


class DivyaV2Test(unittest.TestCase):
    def test_speech_only_hints(self):
        self.assertEqual(pronounce('[relaxed] Rough notebook ko bhi thoda jeene do','v2'),
                         '[relaxed] रफ़ नोटबुक को भी थोड़ा जीने दो।')
        self.assertEqual(pronounce('Notebook hai, annual performance review nahi.', 'v2'),
                         'नोटबुक है, ऐन्युअल परफ़ॉर्मेंस रिव्यू नहीं।')
        self.assertEqual(pronounce('Uska bhi page rehne do. Evidence zaroori hai.', 'v2'),
                         'उसका भी पेज रहने दो। एविडेन्स ज़रूरी है।')
        self.assertEqual(pronounce('Open the main folder. Try a red palette.', 'v2'),
                         'Open the main folder. Try a red palette.')
        self.assertIn('https://example.org/idea',pronounce('ek API aur https://example.org/idea','v2'))
        self.assertIn('Do you',pronounce('Do you like chai?', 'v2'))

    def test_joins_level_and_manual_cues(self):
        calls = []
        tone = np.sin(2*np.pi*180*np.arange(RATE)/RATE)
        def voice(script):
            calls.append(script)
            out = io.BytesIO()
            gain = .035 if len(calls)==1 else .45
            sf.write(out, tone*gain, RATE, format='WAV', subtype='PCM_16')
            header = dict(device='cuda',load=0,graphs=True,synth=0)
            return json.dumps(header).encode()+b'\n'+out.getvalue()
        raw = render_v2('[happy] Chai hai. [long-break] [soft tone] Haan.',segments,voice)
        _, data = raw.split(b'\n',1)
        result,rate = sf.read(io.BytesIO(data))
        self.assertEqual(rate,44100)
        self.assertEqual(calls,['[happy] चाय है।','[soft tone] हाँ।'])
        self.assertAlmostEqual(np.std(result[:RATE]),np.std(result[round(1.85*RATE):round(2.85*RATE)]),places=3)
        self.assertFalse(result[RATE:round(1.85*RATE)].any())
        self.assertAlmostEqual(len(result)/RATE,2.99,places=3)
        with self.assertRaises(ValueError):
            master(np.zeros(RATE))
        tone[1000]=55
        self.assertLessEqual(np.max(abs(master(tone))),.88)

    def test_long_passage_preserves_words(self):
        script=' '.join(['Ek chhoti si kahani hai.']*20)
        text=pronounce(script,'v2')
        pieces=[line for _,_,line in segments(text,limit=115)]
        self.assertEqual(' '.join(pieces),text)
        self.assertTrue(all(len(line)<=115 for line in pieces))


if __name__ == '__main__':
    unittest.main()
