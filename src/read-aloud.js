// Only explicit user clicks start local speech. No translation or saved audio.
export function splitSpeechText(text, limit = 220) {
    const chunks = [];
    let offset = 0;
    while (offset < text.length) {
        let end = Math.min(offset + limit, text.length);
        if (end < text.length) {
            const part = text.slice(offset, end);
            const boundary = Math.max(part.lastIndexOf('\n'), part.lastIndexOf('. '), part.lastIndexOf('? '), part.lastIndexOf('! '), part.lastIndexOf(' '));
            if (boundary >= limit / 3) end = offset + boundary + 1;
            if (/[\uD800-\uDBFF]/.test(text[end - 1])) end--;
        }
        chunks.push(text.slice(offset, end));
        offset = end;
    }
    return chunks;
}

export function rankLocalVoices(voices, text) {
    const devanagari = /[\u0900-\u097f]/.test(text);
    function score(voice) {
        const lang = voice.lang.toLowerCase().replace('_', '-');
        let result = 0;
        if (devanagari ? lang.startsWith('hi') : lang === 'en-in') result += 1000;
        else if (devanagari ? lang === 'en-in' : lang.startsWith('hi')) result += 900;
        else if (lang.startsWith('en')) result += 100;
        if (/natural|neural|enhanced|premium|multilingual/i.test(voice.name)) result += 40;
        if (voice.default) result += 10;
        return result;
    }
    return voices.filter(voice => voice.localService === true)
        .sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}

export function createReadAloud(post) {
    const panel = document.createElement('section');
    panel.className = 'read-aloud';
    panel.setAttribute('aria-label', 'Read aloud');
    const heading = document.createElement('h2'); heading.textContent = 'Read aloud';
    const note = document.createElement('p'); note.className = 'read-aloud-note';
    note.textContent = 'Title aur poori kahaani, jaise likhi hai. Bina translation, bina audio file save kiye.';
    const controls = document.createElement('div'); controls.className = 'read-aloud-controls';
    const label = document.createElement('label'); label.textContent = 'Voice';
    const select = document.createElement('select'); select.setAttribute('aria-label', 'Reading voice'); label.append(select);
    function button(text, name) {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.dataset.speech = name; return b;
    }
    const listen = button('Listen', 'listen');
    const pause = button('Pause', 'pause');
    const stopButton = button('Stop', 'stop');
    const status = document.createElement('p'); status.className = 'read-aloud-status'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    const voiceNote = document.createElement('p'); voiceNote.className = 'read-aloud-note';
    controls.append(listen, pause, stopButton, label); panel.append(heading, note, controls, status, voiceNote);
    let phase = 'idle', voices = [], selectedKey = '', token = 0, index = 0, current = null, endedWhilePaused = false, startTimer, voicesTimer;
    const text = `${post.title}\n\n${post.body}`;
    const chunks = splitSpeechText(text);
    const supported = Boolean(window.speechSynthesis && typeof window.speechSynthesis.speak === 'function' && typeof window.SpeechSynthesisUtterance === 'function');
    const synth = supported ? window.speechSynthesis : null;
    const key = voice => `${voice.voiceURI}\n${voice.name}\n${voice.lang}`;
    const active = () => ['starting', 'playing', 'paused'].includes(phase);
    function update(message) {
        panel.dataset.state = phase;
        listen.disabled = !voices.length || active();
        pause.disabled = !['playing', 'paused'].includes(phase);
        pause.textContent = phase === 'paused' ? 'Resume' : 'Pause';
        stopButton.disabled = !active();
        select.disabled = !voices.length || active();
        if (message !== undefined && status.textContent !== message) status.textContent = message;
    }
    function voiceDescription() {
        const selected = voices[Number(select.value)];
        const suitable = voices.some(v => /^hi(?:[-_]|$)|^en[-_]in$/i.test(v.lang));
        voiceNote.textContent = selected
            ? `${selected.name} (${selected.lang}) · Local voice. ${suitable ? 'Roman Hinglish ki pronunciation voice par depend karti hai.' : 'Local Hindi/Indian-English voice nahi mili; English fallback Hinglish ko galat bol sakta hai.'}`
            : 'Sirf device par available local voices use hoti hain. Online voices is feature mein use nahi hoti.';
    }
    function stop(message = 'Stopped. Listen se shuru se sun sakte hain.') {
        token++; clearTimeout(startTimer); current = null; index = 0; endedWhilePaused = false;
        if (synth && active()) synth.cancel();
        phase = 'idle'; update(message);
    }
    function refreshVoices() {
        if (!synth) return;
        const previous = selectedKey;
        voices = rankLocalVoices(synth.getVoices(), text);
        if (active() && !voices.some(v => key(v) === previous)) stop('Selected voice ab available nahi hai. Doosri voice chunein.');
        select.replaceChildren();
        voices.forEach((voice, i) => { const option = document.createElement('option'); option.value = String(i); option.textContent = `${voice.name} (${voice.lang})`; select.append(option); });
        const match = voices.findIndex(v => key(v) === previous);
        select.value = String(match >= 0 ? match : 0);
        selectedKey = voices.length ? key(voices[Number(select.value)]) : '';
        voiceDescription();
        if (!active()) update(voices.length ? 'Ready. Listen dabayein.' : 'Local voice nahi mili. Device ki speech settings mein voice add karke page dobara kholein.');
        else update();
    }
    function fail(message) { stop(message); phase = 'error'; update(); }
    function speakNext(run, voice) {
        if (run !== token) return;
        if (index >= chunks.length) { current = null; phase = 'idle'; update('Kahaani poori ho gayi.'); return; }
        const utterance = new SpeechSynthesisUtterance(chunks[index]);
        current = utterance;
        utterance.voice = voice; utterance.lang = voice.lang; utterance.rate = 0.95; utterance.pitch = 1;
        utterance.onstart = () => {
            if (run !== token) return;
            clearTimeout(startTimer);
            if (phase !== 'paused') phase = 'playing';
            update(phase === 'paused' ? 'Paused.' : 'Title aur kahaani padh rahe hain.');
        };
        utterance.onend = () => {
            if (run !== token) return;
            clearTimeout(startTimer); index++; current = null;
            if (phase === 'paused') { endedWhilePaused = true; return; }
            speakNext(run, voice);
        };
        utterance.onerror = event => {
            if (run !== token) return;
            fail(event.error === 'not-allowed' ? 'Browser ne audio roka. Listen dobara dabayein.' : 'Is voice se audio nahi chala. Doosri local voice chunein ya browser ki speech settings check karein.');
        };
        clearTimeout(startTimer);
        startTimer = setTimeout(() => { if (run === token && phase !== 'paused') fail('Voice shuru nahi hui. Doosri local voice chunein aur phir Listen dabayein.'); }, 8000);
        try { synth.speak(utterance); } catch { fail('Browser abhi audio nahi chala saka. Dobara try karein.'); }
    }
    listen.addEventListener('click', () => {
        if (!synth || active()) return;
        const voice = voices[Number(select.value)];
        if (!voice || voice.localService !== true) { refreshVoices(); return; }
        token++; index = 0; endedWhilePaused = false;
        synth.cancel(); synth.resume(); phase = 'starting'; update('Voice shuru ho rahi hai...');
        speakNext(token, voice);
    });
    pause.addEventListener('click', () => {
        if (!synth) return;
        try {
            if (phase === 'playing') { synth.pause(); phase = 'paused'; update('Paused. Resume se aage sunein.'); }
            else if (phase === 'paused') {
                phase = 'playing'; synth.resume(); update('Title aur kahaani padh rahe hain.');
                if (endedWhilePaused) { endedWhilePaused = false; speakNext(token, voices[Number(select.value)]); }
            }
        } catch { fail('Pause/resume is browser mein nahi chala. Listen se dobara shuru karein.'); }
    });
    stopButton.addEventListener('click', () => stop());
    select.addEventListener('change', () => { selectedKey = key(voices[Number(select.value)]); voiceDescription(); });
    // pagehide includes normal navigation and back/forward cache. Never autoplay on return.
    window.addEventListener('pagehide', () => { clearTimeout(voicesTimer); stop(); });
    window.addEventListener('popstate', () => stop());
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && active()) stop(); });
    if (!supported) {
        phase = 'unavailable'; update('Is browser mein Read aloud available nahi hai. Speech support wala browser use karein.');
        voiceDescription();
    } else {
        update('Local voices check ho rahi hain...');
        synth.addEventListener('voiceschanged', refreshVoices);
        refreshVoices();
        voicesTimer = setTimeout(refreshVoices, 2500);
    }
    return panel;
}
