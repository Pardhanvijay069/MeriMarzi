# MeriMarzi local narration

The editor now runs on the Windows development PC. No cloud desktop is required. The public Listen feature stays independent. Recording and user uploads are deferred.

## Local setup

1. Use the existing MeriMarzi development folder with the frontend under public_html. Place the private PHP templates and start-ai-local.ps1 from .deployment next to public_html. Keep the private configuration, Python environment, model and database outside the web root. Keep .deployment excluded from web deployments.
2. Start XAMPP MySQL. Use the local database with narrationtext and the procedure from 11_admin_narration.sql. Grant the local web account execute on sp_site_author_narration. Never import a reset schema. This procedure was installed only on the development PC.
3. The worker expects .local/voice-lab/parler-venv/Scripts/python.exe with torch, transformers, parler_tts, numpy and soundfile. Use the existing approved Indic Parler and FLAN-T5 caches under .local/voice-lab/hf-cache/hub. Config must specify the local environment. The worker runs offline.
4. From the project folder run .\start-ai-local.ps1 once, then open http://localhost:8086/admin.html. Sign in and edit a story or enter draft text. Open AI narration. Select a passage and add cues before words. Save cues stores only the script via a stored procedure. Generate preview keeps the audio in the browser tab. Start with one sentence. Other requests to this preview server wait while generation runs.
5. The optional -Fish flag prompts for a voice ID and private key at startup. Use only for authorized private tests after confirming the free model is still available. Recheck terms before extending the expiry guard. Selecting Fish also requires consent for each passage. There is no automatic provider switch or paid retry.

The launcher is for an existing local installation. The repository does not include credentials, database contents, the model or test audio.

## Offline performance

The Windows launcher creates a random per-run key for a local authenticated named pipe. The first Generate starts a worker. It holds model weights until ten minutes of inactivity and renders fresh audio on every request. No audio cache or extra HTTP port is used. The editor reports the device and model load and synthesis times. Local PHP waits for the worker, so other requests to port 8086 may wait too.

The optimized path uses a complete checkpoint, unpadded single-item inputs and CUDA Graphs for Parler decoder steps. Sampling, model precision, cue timing and the 44.1 kHz PCM output are unchanged. Tested on RTX 3050 6 GB with torch 2.6.0+cu124, transformers 4.46.1 and parler-tts d108732. After library changes recheck the same representative input with the local comparison script. Set MM_VOICE_GRAPHS=0 before launching the preview to use ordinary generation. Unsupported graph operations fall back to ordinary local synthesis.

## Local Divya V2 default

The editor and local API default to V2 for offline generation. Older pronunciation modes and explicit manual cues remain available. V2 applies Hindi spellings to common Hinglish terms in the synthesis input only. Each short take uses the same Divya prompt template and seed. The renderer trims silence, matches active speech levels to the V2 reference and softens isolated peaks before joining the takes. The manually selected recordings are not required. Generation runs only on request. Existing scripts are preserved when opening an editor. Use Auto emotions to suggest fresh cues for a saved story.
