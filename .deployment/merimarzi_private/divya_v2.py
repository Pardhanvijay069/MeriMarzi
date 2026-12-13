"""Local Divya V2. Render short passages independently, then match their levels."""
import io
import json
import time

from hinglish import pronounce

# 73rd percentile of active 10 ms RMS frames in the approved voice, with
# 3% headroom. No recording, story or reference file is required at runtime.
TARGET = 0.147148575
RATE = 44100
FRAME = RATE // 100

def master(samples):
    import numpy as np
    def envelope(x):
        frames = x[:len(x)//FRAME*FRAME].reshape(-1, FRAME)
        return np.sqrt(np.mean(frames**2, axis=1) + 1e-12)

    if samples.ndim != 1 or len(samples)<2*FRAME or not np.isfinite(samples).all():
        raise ValueError('Invalid Divya passage')
    rms = envelope(samples)
    voice = np.flatnonzero(rms > max(.00038, np.percentile(rms,93)*.017))
    if not voice.size:
        raise ValueError('Silent Divya passage')

    # Leave the breath and consonants at both edges. Keep the original
    # speaking rate. Explicit pauses between passages are handled separately.
    pieces = []
    start = max(0, (voice[0]-10)*FRAME)
    for left, right in zip(voice,voice[1:]):
        if right-left>60:
            pieces.append(samples[start:(left+21)*FRAME].copy())
            start = (right-19)*FRAME
    pieces.append(samples[start:(voice[-1]+15)*FRAME].copy())
    for part in pieces:
        fade = np.sin(np.linspace(0, np.pi/2, min(400,len(part)//2)))**2
        part[:len(fade)] *= fade
        part[-len(fade):] *= fade[::-1]
    audio = np.concatenate(pieces)
    rms = envelope(audio)
    active = rms[rms > np.percentile(rms,93)*.075]
    audio *= TARGET / np.percentile(active,73)
    # Round isolated peaks without flattening the quieter parts of the line.
    high = np.abs(audio) > .72
    audio[high] = np.sign(audio[high]) * (.72 + .16*np.tanh((np.abs(audio[high])-.72)/.16))
    return audio

def render_v2(script, segments, preview):
    import numpy as np
    import soundfile as sf
    start = time.perf_counter()
    passages = list(segments(pronounce(script,'v2'), limit=115))
    if not passages or len(passages)>48:
        raise ValueError('Unsupported preview size')
    load = 0
    graphs = True
    result = io.BytesIO()
    with sf.SoundFile(result, mode='w', samplerate=RATE, channels=1, format='WAV', subtype='PCM_16') as wav:
        for style, gap, line in passages:
            # Each take starts at the same seed, reusing the existing warm
            # model. Previous paragraphs cannot change the next take's voice.
            header, raw = preview(f'[{style}] {line}').split(b'\n',1)
            stats = json.loads(header)
            load += stats['load']
            graphs = graphs and stats['graphs']
            samples, rate = sf.read(io.BytesIO(raw), dtype='float64')
            if rate != RATE:
                raise ValueError('Unexpected sample rate')
            if wav.tell():
                wav.write(np.zeros(round(gap*RATE)))
            wav.write(master(samples))
        wav.write(np.zeros(round(.14*RATE)))
    stats.update(load=round(load,2), graphs=graphs, synth=round(max(0,time.perf_counter()-start-load),2))
    return json.dumps(stats).encode('ascii') + b'\n' + result.getvalue()
