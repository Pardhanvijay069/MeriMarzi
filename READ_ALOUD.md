# Read aloud

Full post pages offer Listen, Pause/Resume, Stop, and a labelled voice selector. Native buttons and a polite status region support keyboard and screen-reader use; controls wrap for narrow screens. Leaving the page cancels speech, including back/forward navigation. Returning never starts playback automatically.

The feature speaks the published title followed by the entire body, verbatim. Roman Hinglish is not translated, transliterated or rewritten. Long text is split into short contiguous chunks without losing characters. No excerpt is read twice, no stored audio files are generated, and no backend or database change is required.

Only voices reported by the browser as `localService === true` are used. Online browser voices and paid providers are excluded. Playback begins only after a Listen click. For Roman Hinglish, Indian English is preferred, followed by Hindi and available English fallback. Devanagari favors Hindi. Within a matching language, a voice advertised as natural/neural/enhanced is ranked first; this is a preference, not a quality guarantee. The reader can choose another installed local voice.

Missing speech support, missing local voices, late voice discovery, playback failures, and the lack of a local Hindi/Indian-English voice have explicit UI states. Browser and operating-system voice availability and pronunciation vary. There is no ElevenLabs integration, provider key, external text submission, or paid call in this feature.

## Verification on 6 December 2026

- Started with the real first Rough Notebook paragraph: the local Microsoft David voice emitted start and end events. The agent did not hear or record the audio, so naturalness/pronunciation has not been audibly assessed.
- The tested Chrome exposes local Microsoft David, Mark and Zira US-English voices. It exposes Google Hindi as a remote voice; that voice was deliberately not used. This machine therefore has no suitable local Hindi/Indian-English voice at present.
- Real local engine: no autoplay, start, pause, resume, stop, cancellation on navigation, and touch input in a 390-pixel emulated mobile viewport passed. Mobile hardware/iOS were not tested.
- Simulated speech in the real browser: all four sample titles/bodies were spoken byte-for-byte as supplied to the utterances; completion, local voice ranking, remote-only unavailability, late voices, errors, pause across chunk completion, and back/forward cancellation passed. These simulated checks did not emit audio.
- No browser JavaScript exceptions or horizontal overflow were observed.
- Dependency-free tests: `node --test tests/read-aloud.test.mjs` from this repository.

API references: [SpeechSynthesis](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis) and [localService](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService). The latter distinguishes local from remote synthesizer services.
