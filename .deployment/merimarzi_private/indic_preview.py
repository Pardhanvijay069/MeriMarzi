"""Offline-only Indic Parler worker. UTF-8 JSON in, PCM WAV out."""
import io
import json
import os
import re
import sys
import time
from functools import lru_cache, wraps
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

def segments(script, limit=210):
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
                if end > limit:
                    cut = [m.end() for m in re.finditer(r'[.?!;।]["”]?\s+', remaining[:limit])]
                    end = cut[-1] if cut else remaining.rfind(' ', 0, limit)
                    if end <= 0:
                        end = limit
                piece = remaining[:end].strip()
                if any(ch.isalnum() for ch in piece):
                    yield style, gap, piece
                    gap = 0.14
                remaining = remaining[end:].strip()
            if paragraph.endswith('\n'):
                gap = max(gap, 0.38)

@lru_cache(maxsize=1)
def load_voice():
    import torch
    from parler_tts import ParlerTTSForConditionalGeneration
    from transformers import AutoTokenizer
    from transformers.modeling_utils import no_init_weights
    from transformers.utils import logging
    logging.set_verbosity_error()
    device = "cuda" if torch.cuda.is_available() else "cpu"
    dtype = torch.float16 if device == "cuda" else torch.float32
    model_id = "ai4bharat/indic-parler-tts"
    tokenizer = AutoTokenizer.from_pretrained(model_id, local_files_only=True)
    # Parler normally randomizes the entire model before overwriting it.
    # Only skip this step for a complete, matching checkpoint.
    with no_init_weights():
        model, info = ParlerTTSForConditionalGeneration.from_pretrained(
            model_id, torch_dtype=dtype, local_files_only=True, output_loading_info=True)
    if any(info.values()):
        raise RuntimeError("Incomplete Indic Parler checkpoint")
    model.to(device).eval()
    description = AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path, local_files_only=True)
    return model, tokenizer, description, device

def graph_generate(model, **options):
    """Capture only the repeated one-token decoder step, once per unpadded passage.

    The first steps run normally to populate the prompt and attention caches.
    Sampling, end-of-speech detection and WAV decoding stay with Parler.
    This worker handles one request at a time.
    """
    import torch
    decoder = model.decoder
    forward = decoder.forward
    prepare = model.prepare_inputs_for_generation
    step = 0
    ids = position = graph = output = None

    @wraps(prepare)
    def prepare_step(tokens, **kw):
        if step < 4:
            return prepare(tokens, **kw)
        # The prompt is cached. No padding in either of the two single-item
        # inputs. The static cache still enforces the causal attention mask.
        masked = decoder.apply_delay_pattern_mask(tokens, kw['decoder_delay_pattern_mask'])
        return dict(input_ids=None, encoder_outputs=kw['encoder_outputs'],
                    past_key_values=kw['past_key_values'], use_cache=True,
                    decoder_input_ids=masked[:, -1:].contiguous(),
                    cache_position=kw['cache_position'][-1:])

    def decode(**kw):
        nonlocal graph, step, ids, position, output
        step += 1
        if step <= 4:
            return forward(**kw)
        if graph is None:
            ids = kw['input_ids'].clone()
            position = kw['cache_position'].clone()
            kw.update(input_ids=ids, cache_position=position)
            graph = torch.cuda.CUDAGraph()
            with torch.cuda.graph(graph):
                output = forward(**kw)
        else:
            ids.copy_(kw['input_ids'])
            position.copy_(kw['cache_position'])
        graph.replay()
        return output

    model.prepare_inputs_for_generation = prepare_step
    decoder.forward = decode
    try:
        stream = torch.cuda.Stream()
        stream.wait_stream(torch.cuda.current_stream())
        with torch.cuda.stream(stream):
            out = model.generate(**options, cache_implementation='static')
            stream.synchronize()
        return out
    finally:
        del decoder.forward
        del model.prepare_inputs_for_generation
        # Never reuse a graph or attention cache across texts or voices.
        if hasattr(model, '_cache'):
            del model._cache

def speak(script, graphs=False):
    parts = list(segments(script))
    if not parts or len(parts) > 48:
        raise ValueError("Unsupported preview size")
    model, tokenizer, description, device = load_voice()
    import torch
    import numpy as np
    import soundfile as sf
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
                inputs = dict(input_ids=ds.input_ids, attention_mask=ds.attention_mask,
                              prompt_input_ids=ts.input_ids, prompt_attention_mask=ts.attention_mask,
                              max_new_tokens=2600)
                out = graph_generate(model, **inputs) if graphs else model.generate(**inputs)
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

def render(script):
    start = time.perf_counter()
    device = load_voice()[-1]
    loaded = time.perf_counter()
    graphs = device == 'cuda' and os.environ.get('MM_VOICE_GRAPHS', '1') != '0'
    if graphs:
        try:
            result = speak(script, graphs=True)
        except (RuntimeError, ValueError, AttributeError, TypeError, KeyError):
            # Older GPU runtimes may lack graph support. Restart with the same
            # voice, precision, text and seed, still on this computer.
            graphs = False
    if not graphs:
        result = speak(script)
    stats = dict(device=device, graphs=graphs, load=round(loaded-start, 2), synth=round(time.perf_counter()-loaded, 2))
    return json.dumps(stats).encode('ascii') + b'\n' + result

def serve(address, key, idle=600):
    """One private Windows pipe per PHP session. Keep weights, never a story cache."""
    import queue
    import threading
    from multiprocessing.connection import Listener
    from multiprocessing import AuthenticationError
    with Listener(address, family='AF_PIPE', authkey=key) as listener:
        while True:
            incoming = queue.Queue(maxsize=1)
            def accept():
                try:
                    incoming.put(listener.accept())
                except (OSError, EOFError, AuthenticationError):
                    incoming.put(None)
            threading.Thread(target=accept, daemon=True).start()
            try:
                client = incoming.get(timeout=idle)
            except queue.Empty:
                return
            if client is None:
                continue
            with client:
                try:
                    if not client.poll(10):
                        continue
                    script = client.recv_bytes(9600).decode('utf8')
                    if not script or len(script)>2400:
                        continue
                    client.send_bytes(render(script))
                    del script
                except (OSError, EOFError):
                    continue

def preview(script):
    import hashlib
    import subprocess
    from multiprocessing.connection import Client
    secret = os.environ.get('MM_PREVIEW_KEY')
    if not secret or os.name != 'nt':
        return render(script)
    key = bytes.fromhex(secret)
    address = r'\\.\pipe\MeriMarzi-' + hashlib.sha256(key).hexdigest()[:32]
    if '--worker' in sys.argv:
        serve(address, key)
        return
    try:
        pipe = Client(address, family='AF_PIPE', authkey=key)
    except FileNotFoundError:
        env = {k:v for k,v in os.environ.items() if not k.startswith('FISH_')}
        worker = subprocess.Popen([sys.executable, '-B', __file__, '--worker'],
            creationflags=subprocess.CREATE_NO_WINDOW, env=env, stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            time.sleep(.05)
            try:
                pipe = Client(address, family='AF_PIPE', authkey=key)
                break
            except FileNotFoundError:
                if worker.poll() is not None:
                    return render(script)
        else:
            raise TimeoutError("Voice worker did not start")
    with pipe:
        pipe.send_bytes(script.encode('utf8'))
        return pipe.recv_bytes()

if __name__ == '__main__':
    import contextlib
    if '--worker' in sys.argv:
        preview(None)
    else:
        data = json.load(sys.stdin.buffer)
        script = data['script']
        mode = data.get('pronunciation', 'v2')
        enhance = mode in ('mixed', 'phonetic')
        if enhance:
            from hinglish import pronounce, finish
            script = pronounce(script, mode)
        with contextlib.redirect_stdout(sys.stderr):
            if mode == 'v2':
                from divya_v2 import render_v2
                result = render_v2(script, segments, preview)
            else:
                result = preview(script)
        header, wav = result.split(b'\n', 1)
        if enhance:
            wav = finish(wav, preserve_breaks='[break]' in script or '[long-break]' in script)
        if '--report' in sys.argv:
            sys.stdout.buffer.write(header+b'\n')
        sys.stdout.buffer.write(wav)
