# MeriMarzi local narration

The editor now runs on the Windows development PC. No cloud desktop is required. The public Listen feature stays independent. Recording and user uploads are deferred.

## Local setup

1. Use the existing MeriMarzi development folder with the frontend under public_html. Place the private PHP templates and start-ai-local.ps1 from .deployment next to public_html. Keep the private configuration, Python environment, model and database outside the web root. Keep .deployment excluded from web deployments.
2. Start XAMPP MySQL. Use the local database with narrationtext and the procedure from 11_admin_narration.sql. Grant the local web account execute on sp_site_author_narration. Never import a reset schema. This procedure was installed only on the development PC.
3. The worker expects .local/voice-lab/parler-venv/Scripts/python.exe with torch, transformers, parler_tts, numpy and soundfile. Use the existing approved Indic Parler and FLAN-T5 caches under .local/voice-lab/hf-cache/hub. Config must specify the local environment. The worker runs offline.
4. From the project folder run .\start-ai-local.ps1 once, then open http://localhost:8086/admin.html. Sign in and edit a story or enter draft text. Open AI narration. Select a passage and add cues before words. Save cues stores only the script via a stored procedure. Generate preview keeps the audio in the browser tab. Start with one sentence. Other requests to this preview server wait while generation runs.
5. The optional -Fish flag prompts for a voice ID and private key at startup. Use only for authorized private tests after confirming the free model is still available. Recheck terms before extending the expiry guard. Selecting Fish also requires consent for each passage. There is no automatic provider switch or paid retry.

The launcher is for an existing local installation. The repository does not include credentials, database contents, the model or test audio.
