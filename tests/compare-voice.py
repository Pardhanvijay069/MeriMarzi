"""Run with the Parler venv and pass the local project directory as argument.
This integration check uses the cached model and GPU. It never writes audio.
"""
import io
import json
import os
from pathlib import Path
import sys
import wave

sys.path.insert(0, str(Path(sys.argv[1]) / "merimarzi_private"))
import indic_preview as voice

script = ("[curious] Ek naya idea aaya nahi ki hum uske liye folder, logo aur colour palette bana dete hain. "
          "Idea bechara corner mein khada sochta hai: [soft tone] bhai, mujhe pehle try toh kar lo.")

def run(graphs):
    os.environ["MM_VOICE_GRAPHS"] = str(int(graphs))
    raw, wav = voice.render(script).split(b"\n", 1)
    stats = json.loads(raw)
    print(stats)
    assert stats["device"] == "cuda" and stats["graphs"] == graphs
    with wave.open(io.BytesIO(wav)) as audio:
        assert audio.getframerate() == 44100 and audio.getsampwidth() == 2
        assert audio.getnframes() > 44100
    return wav

if __name__ == "__main__":
    baseline = run(False)
    assert run(True) == baseline, "Audio differs from reference"
    assert run(True) == baseline, "Repeated generation changed the audio"
    print("Identical WAV for standard, accelerated and repeated generation")
