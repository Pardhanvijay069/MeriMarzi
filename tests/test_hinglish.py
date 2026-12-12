"""Offline tests for the local narration preprocessor. No model needed."""
import io
import sys
from array import array
from pathlib import Path
import unittest
import wave

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'.deployment/merimarzi_private'))
from hinglish import finish, pronounce

class VoiceTest(unittest.TestCase):
    def test_preserve_source(self):
        line = "[soft tone] bhai, mujhe pehle try toh kar lo."
        self.assertEqual(pronounce(line,"original"), line)
        self.assertEqual(pronounce(line,"mixed"), "[soft tone] भाई, मुझे पहले try तो कर लो।")
        self.assertEqual(pronounce(line,"phonetic"), "[soft tone] भाई, मुझे पहले ट्राइ तो कर लो।")

    def test_english_and_names(self):
        line = "Try the main folder and colour palette."
        self.assertEqual(pronounce(line, "phonetic"), line)
        self.assertEqual(pronounce("ek API aur https://test.invalid/try", "phonetic"),
                         "एक API और https://test.invalid/try")

    def test_pause_and_headroom(self):
        def make(values):
            buf = io.BytesIO()
            with wave.open(buf, "wb") as dest:
                dest.setparams((1, 2, 10000, 0, "NONE", "not compressed"))
                dest.writeframes(array("h", values).tobytes())
            return buf.getvalue()
        raw = make([0]*4000+[9200]*3000+[0]*9000+[-9200]*3000+[0]*4000)
        short = finish(raw)
        long = finish(raw, True)
        padded = make([0]*3000 + [9000]*3000 + [2]*6000 + [0]*4500 + [3]*6000 + [-9000]*3000 + [0]*3000)
        with wave.open(io.BytesIO(finish(padded, True))) as w:
            # 0.12 + 0.30 + 0.50 + 0.30 + 0.18 seconds after trimming
            self.assertAlmostEqual(w.getnframes()/10000, 1.40, places=2)
        self.assertLess(len(short),len(long))
        self.assertLess(len(long),len(raw))
        with wave.open(io.BytesIO(short)) as w:
            self.assertEqual(w.getframerate(),10000)
            samples=array("h",w.readframes(w.getnframes()))
            self.assertEqual((min(samples),max(samples)),(-26000,26000))
        self.assertEqual(finish(make([0]*1000)),make([0]*1000))

if __name__ == "__main__":
    unittest.main()
