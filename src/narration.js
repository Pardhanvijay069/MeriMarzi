const cues = ['relaxed', 'soft tone', 'curious', 'happy', 'chuckling', 'break', 'long-break',
    'nostalgic', 'hopeful', 'excited', 'confident', 'whispering', 'calm', 'emphasis', 'surprised', 'sarcastic'];
const tags = new RegExp('\\[(' + cues.join('|') + ')\\] ', 'g');
export function words(script) {
    return script.replace(tags, '');
}
export function previewText(script) {
    const body = script.split(/\n\n+/).filter(Boolean);
    const first = (body.length > 1 ? body[1] : body[0] || '').trim();
    const sentenceEnd = first.search(/[.?!।](?=\s|$)/u);
    if (sentenceEnd >= 0 && sentenceEnd < 220) return first.slice(0, sentenceEnd + 1);
    if (Array.from(first).length <= 220) return first;
    const part = Array.from(first).slice(0, 220).join('');
    const sentence = Math.max(...['. ', '? ', '! ', '। '].map(end => part.lastIndexOf(end)));
    const cut = sentence > 40 ? sentence + 1 : part.lastIndexOf(' ');
    return part.slice(0, cut > 40 ? cut : part.length).replace(/\[[^\]]*$/, '').trim();
}
async function request(data, signal) {
    const response = await fetch('/api/narration', {
        method: 'POST', headers: {'Content-Type':'application/json','X-MeriMarzi-Action':'1'},
        body: JSON.stringify(data), signal, redirect:'error', cache:'no-store'
    });
    const type = response.headers.get('content-type') || '';
    if (type.includes('application/json')) {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not prepare the narration.');
        return result;
    }
    if (response.ok && type.startsWith('audio/')) {
        const device = response.headers.get('X-Voice-Device');
        const load = Number(response.headers.get('X-Voice-Load'));
        const synth = Number(response.headers.get('X-Voice-Synthesis'));
        const timing = ['GPU','CPU'].includes(device) && synth > 0
            ? [device, load ? 'Load ' + load + 's' : 'Model ready', 'Voice ' + synth + 's'].join(' · ')
            : '';
        return {blob:await response.blob(), timing};
    }
    throw new Error('The local voice service did not return a usable response.');
}

export function mountNarration(form) {
    const root = form.querySelector('#ai-narration');
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = new URL('./narration.css', import.meta.url).href;
    document.head.append(css);
    root.innerHTML = `
    <details>
      <summary>AI narration <span id="voice-summary">Offline · Divya</span></summary>
      <div class="voice-content">
        <div class="voice-options">
          <label>Voice engine<select id="voice-engine">
            <option value="offline">Indic Parler · Divya</option>
            <option value="fish">Fish Audio · S3 Pro Free</option>
          </select></label>
          <label>Passage<select id="voice-range">
            <option value="short">First sentence</option>
            <option value="full">Full story with title</option>
            <option value="selection">Selected lines</option>
          </select></label>
        </div>
        <label id="pronunciation-field">Pronunciation
          <select id="voice-pronunciation" aria-describedby="voice-info">
            <option value="mixed">Hinglish · Keep English words</option>
            <option value="phonetic">Hinglish · Hindi pronunciation</option>
            <option value="original">Original spelling and pauses</option>
          </select>
        </label>
        <p id="voice-info"></p>
        <div class="voice-toolbar" role="group" aria-label="Add an expression at the cursor">
          <select id="voice-cue" aria-label="Expression"></select>
          <button type="button" id="add-cue">+ Add cue</button>
          <button type="button" id="reset-script">Use story text</button>
        </div>
        <label>Voice script<textarea id="voice-script" rows="7" spellcheck="false" aria-describedby="voice-help"></textarea></label>
        <p id="voice-help">Place the cursor before a word and add a cue. Only the voice script includes these directions.</p>
        <div id="voice-excerpt"></div>
        <label id="fish-consent" hidden><input type="checkbox"> Send just this passage to Fish Audio for a private free test</label>
        <div class="voice-actions">
          <button id="generate-ai" type="button">Generate preview</button>
          <button id="save-cues" type="button" hidden>Save cues</button>
        </div>
        <p id="voice-message" role="status" aria-live="polite"></p>
        <audio controls hidden aria-label="AI narration preview"></audio>
      </div>
    </details>`;
    const el = selector => root.querySelector(selector);
    const engine = el('#voice-engine'), range = el('#voice-range'), field = el('#voice-script');
    const pronunciation = el('#voice-pronunciation');
    const generate = el('#generate-ai'), save = el('#save-cues'), player = el('audio');
    const message = el('#voice-message'), consent = el('#fish-consent input'), cue = el('#voice-cue');
    const title = form.elements.title, body = form.elements.body;
    const source = () => [title.value.trim(),body.value.trim()].filter(Boolean).join('\n\n');
    for (const tag of cues) cue.append(new Option(tag[0].toUpperCase()+tag.slice(1),tag));
    let story, original, digest, saved, capabilities, job, url, selection = '';
    function clearPlayer() {
        if (!url) return;
        player.pause();
        player.removeAttribute('src');
        player.load();
        player.hidden = true;
        URL.revokeObjectURL(url);
        url = null;
    }
    function passage() {
        if (range.value === 'selection') return selection.trim();
        return range.value === 'short' ? previewText(field.value) : field.value.trim();
    }
    function draft() {
        if (!field.value || field.value === saved || (field.value === source() && (!saved || original !== source()))) return null;
        if (words(field.value) !== source()) return null;
        return {script:field.value,digest};
    }
    function update() {
        const fish = engine.value === 'fish';
        const text = passage();
        const valid = words(field.value) === source();
        const length = Array.from(text).length;
        const ready = capabilities?.[engine.value];
        el('#voice-summary').textContent = fish ? 'Fish · Free test' : 'Offline · Divya';
        el('#voice-info').textContent = !capabilities ? 'Checking the local service…' : fish
            ? capabilities.expired ? 'Free access needs to be rechecked. Fish is disabled.'
            : ready ? 'Private test only. Only the passage below goes to Fish when you confirm and generate.'
            : 'Fish is not set up. Start the local server with a private Fish API key and voice ID to enable it.'
            : ready ? 'Divya reads on this PC. Try a sentence first. The local server stays busy while audio is generated.' : 'Indic Parler is unavailable. Check the local model and Python environment.';
        el('#fish-consent').hidden = !(fish && ready);
        el('#pronunciation-field').hidden = fish;
        if (!fish && ready && pronunciation.value !== 'original') {
            el('#voice-info').textContent = 'Divya reads on this PC. Pronunciation hints and shorter pauses apply to the preview only. Your script stays unchanged.';
        }
        el('#voice-excerpt').textContent = !valid ? 'Keep the words unchanged. Use story text to start again.'
            : !text ? (range.value === 'selection' ? 'Select lines in the voice script.' : 'Enter a story above to start.')
            : length > 2400 ? 'Choose a passage of up to 2,400 characters.'
            : range.value === 'full' ? 'Title and full story · ' + length + ' characters' : text;
        generate.disabled = !!job || !valid || !ready || (fish && !consent.checked) || !words(text).trim() || length>2400;
        generate.textContent = job?.kind === 'generate' ? 'Generating…' : range.value === 'full' ? 'Generate story' : 'Generate preview';
        save.hidden = !story;
        save.disabled = !!job || !digest || source() !== original || !valid || saved === field.value;
        for (const control of root.querySelectorAll('select, textarea, input, #add-cue, #reset-script')) control.disabled = !!job;
        root.setAttribute('aria-busy', String(!!job));
    }
    function changed() {
        clearPlayer();
        consent.checked = false;
        message.textContent = '';
        update();
    }
    function reset() {
        job?.abort();
        job = story = digest = null;
        original = saved = selection = '';
        field.value = source();
        engine.value = 'offline';
        pronunciation.value = 'mixed';
        range.value = 'short';
        el('details').open = false;
        changed();
    }
    async function run(kind, work) {
        if (job) return;
        const task = new AbortController();
        job = task;
        task.kind = kind;
        update();
        try { await work(task.signal); }
        catch (error) { if (!task.signal.aborted) message.textContent = error.message; }
        finally { if (job === task) { job = null; update(); } }
    }
    async function open(post) {
        reset();
        story = {...post};
        original = source();
        await run('read',async signal => {
            const r = await request({action:'read',...post},signal);
            if (signal.aborted) return;
            digest = r.digest;
            saved = r.script || original;
            if (source() === original) field.value = saved;
        });
    }
    async function persist(post, data, signal) {
        const key = {id:String(post.id), version:Number(post.version)};
        const expected = data.digest || (await request({action:'read',...key},signal)).digest;
        return request({action:'save',...key,script:data.script,digest:expected},signal);
    }
    function sync() {
        job?.abort(); job = null;
        selection = '';
        field.value = story && source() === original ? saved || original : source();
        changed();
    }
    for (const input of [title,body]) input.addEventListener('input',sync);
    field.addEventListener('input',()=>{selection=''; changed();});
    field.addEventListener('select',()=>{
        selection = field.value.slice(field.selectionStart,field.selectionEnd);
        if (range.value === 'selection') changed();
    });
    el('#add-cue').onclick = () => {
        const pos = field.selectionStart;
        field.setRangeText('['+cue.value+'] ',pos,pos,'end');
        field.focus();
        selection = '';
        changed();
    };
    el('#reset-script').onclick = () => {field.value=source();selection='';changed();};
    engine.onchange = range.onchange = pronunciation.onchange = changed;
    consent.onchange = update;
    save.onclick = () => run('save',async signal => {
        const result = await persist(story,{script:field.value,digest},signal);
        if (signal.aborted) return;
        digest = result.digest;
        saved = result.script;
        message.textContent = 'Voice cues saved. Story text unchanged.';
    });
    generate.onclick = () => run('generate',async signal => {
        clearPlayer();
        const fish = engine.value === 'fish';
        const started = Date.now();
        const reportTime = () => {
            const secs = Math.floor((Date.now() - started) / 1000);
            const elapsed = Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
            message.textContent = (fish ? 'Waiting for Fish Audio' : 'Divya is preparing your audio. Keep this page open') + ' · ' + elapsed;
        };
        reportTime();
        const timer = setInterval(reportTime, 5000);
        signal.addEventListener('abort', () => clearInterval(timer), {once:true});
        const payload = {action:'generate',engine:engine.value,script:passage(),sendToFish:fish && consent.checked};
        if (!fish) payload.pronunciation = pronunciation.value;
        consent.checked = false;
        let audio;
        try { audio = await request(payload,signal); }
        finally { clearInterval(timer); }
        if (signal.aborted) return;
        url = URL.createObjectURL(audio.blob);
        player.src = url;
        player.hidden = false;
        message.textContent = (audio.timing ? audio.timing + ' · ' : '') + 'Ready to play. This audio stays in the tab.';
    });
    el('details').addEventListener('toggle',async () => {
        if (!el('details').open) {player.pause(); return;}
        try {capabilities = await request({action:'status'});}
        catch (error) {capabilities={}; message.textContent=error.message;}
        update();
    });
    window.addEventListener('pagehide',()=>{ job?.abort();clearPlayer(); });
    root.hidden = false;
    reset();
    return {open,reset,draft,persist,busy:()=>!!job};
}
