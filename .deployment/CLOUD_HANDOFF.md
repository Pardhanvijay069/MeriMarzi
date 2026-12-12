# MeriMarzi AI narration checkpoint

The next work belongs on the Cloud Desktop. Only implement AI generation. Defer recording and user uploads. Default to offline Indic Parler (Divya) and keep Fish Audio S3 Pro Free optional for private tests only. Never send story text without a user click and explicit Fish opt-in. No paid models, no paid fallback, no copied API keys, no production database credentials. Keep public Listen unchanged.

## Current state

- Existing public site runs on Vercel with PHP and MariaDB on cPanel. Keep the other hosted site untouched. All application database statements must remain stored procedure calls.
- The four public stories have narrationtext in production and on the original development PC. See NARRATION.md. The new author-only procedure in .deployment/11_admin_narration.sql was installed on the development PC only. The model produced an 8.38 second WAV in a standalone Windows test. The integrated route and editor have not been verified. The local API startup probe failed.
- The Git repository contains the frontend and the private PHP templates under .deployment/merimarzi_private. It excludes the full local DB, private config, Python environment, model and credentials. Do not assume those exist in Cloud.
- The new endpoint is guarded by local origin, authenticated admin and stored procedure checks. The generated production package intentionally does not enable this work in progress.

## Remaining work in Cloud

1. Check Linux, GPU, availability of the approved Indic Parler model, Python, PHP, MariaDB and the existing test suite. Use disposable fixtures and local credentials for tests. Keep the preview private. Configure the Python path, cache and stderr portably. Never silently replace a missing offline engine with a cloud service.
2. Implement src/narration.js and apply the draft hooks with git apply .deployment/admin-preview.patch. Remove the draft patch once incorporated. Keep existing story editing intact. Provide editable bracket cues, save against version and digest, a short preview and full narration, engine and consent controls, generation state, playback and clear errors. Avoid retaining audio by default. Support a private Cloud preview without relaxing public protections.
3. Review Fish free availability before any use. The last documented free window was through December 31, 2026. No production or paid usage is approved. No Fish key or voice ID is configured here.
4. Test both engines as available, anonymous access rejection, cue integrity, mobile UI and no automatic paid calls. Report real vs simulated results. Commit and push scoped changes on this branch. Do not deploy unfinished changes.
