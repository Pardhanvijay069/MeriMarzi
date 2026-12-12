"""Offline-only Indic Parler worker. UTF-8 JSON in, PCM WAV out."""
import io
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / ".local" / "voice-lab"
os.environ.update(HF_HOME=str(ROOT / "hf-cache"), TORCH_HOME=str(ROOT / "torch-cache"),
                  HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1",
                  HF_HUB_DISABLE_IMPLICIT_TOKEN="1", TOKENIZERS_PARALLELISM="false")
STYLES = {
    "calm": "calm and clear", "curious": "curious, with a rising intonation",
    "nostalgic": "warm, wistful and reflective", "soft tone": "soft and affectionate",
    "happy": "cheerful and lively", "chuckling": "amused and playful",
    "sarcastic": "wry and teasing", "confident": "clear and confident",
    "hopeful": "warm and optimistic", "relaxed": "relaxed and conversational",
    "surprised": "surprised and expressive", "whispering": "very soft and intimate",
    "emphasis": "confident and emphatic", "excited": "excited and energetic"
}
CUE = re.compile(r'\[(' + '|'.join([*STYLES, 'long-break', 'break']) + r')\] ')

def segments(script):
    style, gap = 'relaxed', 0
    for i, part in enumerate(CUE.split(script)):
        if i % 2:
            if part in STYLES:
                style = part
            else:
                gap = 0.85 if part == 'long-break' else 0.45
            continue
        for paragraph in part.splitlines(keepends=True):
            remaining = paragraph.strip()
            while remaining:
                end = len(remaining)
                if end > 210:
                    cut = [m.end() for m in re.finditer(r'[.?!;]\s+', remaining[:210])]
                    end = cut[-1] if cut else remaining.rfind(' ', 0, 210)
                    if end <= 0:
                        end = 210
                piece = remaining[:end].strip()
                if any(ch.isalnum() for ch in piece):
                    yield style, gap, piece
                    gap = 0.14
                remaining = remaining[end:].strip()
            if paragraph.endswith('\n'):
                gap = max(gap, 0.38)

def speak(script):
    parts = list(segments(script))
    if not parts or len(parts) > 48:
        raise ValueError("Unsupported preview size")
    import torch
    import numpy as np
    import soundfile as sf
    from parler_tts import ParlerTTSForConditionalGeneration
    from transformers import AutoTokenizer
    from transformers.utils import logging
    logging.set_verbosity_error()
    device = "cuda" if torch.cuda.is_available() else "cpu"
    dtype = torch.float16 if device == "cuda" else torch.float32
    model_id = "ai4bharat/indic-parler-tts"
    tokenizer = AutoTokenizer.from_pretrained(model_id, local_files_only=True)
    model = ParlerTTSForConditionalGeneration.from_pretrained(
        model_id, torch_dtype=dtype, local_files_only=True).to(device).eval()
    description = AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path, local_files_only=True)
    rate = model.config.sampling_rate
    torch.manual_seed(42)
    wav = io.BytesIO()
    with sf.SoundFile(wav, mode='w', samplerate=rate, channels=1, format='WAV', subtype='PCM_16') as audio:
        with torch.inference_mode():
            for style, gap, text in parts:
                desc = ("Divya speaks with a clear, natural voice at a moderate speed in a " +
                        STYLES[style] + " tone. The recording is very high quality, with no background noise.")
                ds = description(desc, return_tensors='pt').to(device)
                ts = tokenizer(text, return_tensors='pt').to(device)
                out = model.generate(input_ids=ds.input_ids, attention_mask=ds.attention_mask,
                                     prompt_input_ids=ts.input_ids, prompt_attention_mask=ts.attention_mask,
                                     max_new_tokens=2600)
                samples = out.float().cpu().numpy().squeeze()
                if samples.ndim != 1 or len(samples) < 1000 or not np.isfinite(samples).all() or np.max(np.abs(samples)) < 0.001:
                    raise ValueError('Invalid audio')
                fade = min(int(rate * 0.008), len(samples)//2)
                samples[:fade] *= np.linspace(0, 1, fade)
                samples[-fade:] *= np.linspace(1, 0, fade)
                if gap and audio.tell():
                    audio.write(np.zeros(round(rate * gap), dtype=np.float32))
                audio.write(samples * min(1.0, 0.97 / np.max(np.abs(samples))))
    return wav.getvalue()

if __name__ == '__main__':
    import contextlib
    data = json.load(sys.stdin.buffer)
    with contextlib.redirect_stdout(sys.stderr):
        result = speak(data['script'])
    sys.stdout.buffer.write(result)
