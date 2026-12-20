# Expressive narration

The live author editor saves cues and pauses through sp_site_author_narration. To audition Divya V2 on the same PC, start start-ai-local.ps1, sign in to the local studio at http://localhost:8086/admin.html, then use Preview on this PC in the live editor. Approve the displayed passage in the studio window. Only the studio can generate the WAV. No public inference port, cloud key, or uploaded recording is required. The separate public Listen feature uses available device voices. The operator workflow below is optional.

## Fish Audio operator workflow

The public title, body, URL, paintings and local Listen button are unchanged. Each story has an optional private `tbposts.narrationtext` containing the original Roman Hinglish title and body with bracket cues. No public reader action calls Fish.

## Installation and editing

Back up the selected MeriMarzi core schema. In MariaDB, apply `.deployment/narration.sql` once, then optionally `.deployment/four-stories.sql` for the four matching sample stories. The second script matches exact title and stored HTML-escaped body hashes. Reapplying it intentionally resets their cue choices. No credentials or fixed post IDs are included.

Use a private operator account in the core schema. The procedure runs with invoker rights. Keep it outside both HTTP gateways. It requires EXECUTE and operator privileges on the involved columns, including SELECT and UPDATE for saves. Use a dedicated connection because the procedure manages its own transaction.

To create or edit a narration, supply the slug, SHA-256 of title + LF + stored escaped content, and JSON pairs of unique text anchors and supported cues. See the four stories for complete examples. An anchor is case sensitive. Pick enough words to match only once. Each tag is placed before its anchor. The procedure rejects missing or ambiguous anchors and unknown cues and verifies that stripping the tags restores the exact source. After a title or body edit, recreate the cues for the new fingerprint. Old narration is rejected if the source changed.

## Private CLI

Run on the database host with PHP 8.2+ and PDO MySQL. Set MM_OPERATOR_DATABASE, MM_OPERATOR_USER and MM_OPERATOR_PASSWORD privately for the current process only. Never reuse these credentials in the website. The preview below only reads the stored script. It needs no provider credentials.

```sh
php .deployment/fish-narration.php STORY-SLUG --preview
```

Only after approval to send the entire story, set FISH_REFERENCE_ID and FISH_API_KEY privately and pass --send-free with stdout piped to an MP3 player. This optional mode requires cURL. It sends one request to https://api.fish.audio/v1/tts with a fixed model header of s3-pro-free, rejects non-audio responses and never retries a paid model. The provider receives the full tagged story. No API keys belong in Git, the browser frontend, the database, or Vercel.

[Fish Audio emotion controls](https://docs.fish.audio/developer-guide/core-features/emotions) and [TTS request format](https://docs.fish.audio/api-reference/endpoint/openapi-v1/text-to-speech).
