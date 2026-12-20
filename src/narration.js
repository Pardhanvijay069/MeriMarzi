import { suggestEmotions } from './emotions.js';

const cues = ['relaxed', 'soft tone', 'curious', 'happy', 'chuckling', 'break', 'long-break',
    'nostalgic', 'hopeful', 'excited', 'confident', 'whispering', 'calm', 'emphasis', 'surprised', 'sarcastic'];
const tags = new RegExp('\\[(' + cues.join('|') + ')\\] ', 'g');
export function words(script) {
    return script.replace(tags, '');
}
// Retain hand-placed cues before and after a story edit. Never reinsert
// text from a deleted passage or split a cue while the author is typing.
export function moveCues(script, next) {
    // Editing a title and the end of the body can otherwise make the whole
    // narration appear to be a single replacement.
    const oldBoundary = script.indexOf('\n\n'), newBoundary = next.indexOf('\n\n');
    if (oldBoundary>0 && newBoundary>0 &&
        words(script.slice(0,oldBoundary))!==next.slice(0,newBoundary)) {
        const header = moveSpan(script.slice(0,oldBoundary), next.slice(0,newBoundary));
        const body = moveSpan(script.slice(oldBoundary+2), next.slice(newBoundary+2));
        return header + '\n\n' + body;
    }
    return moveSpan(script,next);
}
function moveSpan(script, next) {
    const prior = words(script);
    if (!prior || !next) return next;
    let left = 0, right = 0;
    while (left < prior.length && prior[left] === next[left]) left++;
    while (right < Math.min(prior.length,next.length)-left &&
        prior[prior.length-1-right] === next[next.length-1-right]) right++;
    const keep = [];
    let removed = 0;
    for (const match of script.matchAll(tags)) {
        const pos = match.index-removed;
        removed += match[0].length;
        if (pos >= prior.length-right) keep.push([next.length-prior.length+pos,match[0]]);
        else if (pos < left || (pos===left && right && next.length>left+right)) keep.push([pos,match[0]]);
    }
    let result = '', offset = 0;
    for (const [index, tag] of keep) {
        result += next.slice(offset,index) + tag;
        offset = index;
    }
    return result + next.slice(offset);
}
export function previewText(script, hasTitle=true) {
    const body = script.split(/\n\n+/).filter(Boolean);
    const first = (hasTitle && body.length > 1 ? body[1] : body[0] || '').trim();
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
    const pcStudio = location.origin==='https://merimarzii.vercel.app' ? import('./pc-voice.js') : null;
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = new URL('./narration.css', import.meta.url).href;
    document.head.append(css);
    root.innerHTML = `
    <details>
      <summary>AI narration <span id="voice-summary">Divya · V2</span></summary>
      <div class="voice-content">
        <div class="voice-options">
          <label>Voice engine<select id="voice-engine">
            <option value="offline">Divya · Offline</option>
            <option value="fish">Fish Audio · S3 Pro Free</option>
          </select></label>
          <label>Passage<select id="voice-range">
            <option value="short">First sentence</option>
            <option value="full">Full story with title</option>
            <option value="selection">Selected lines</option>
          </select></label>
        </div>
        <label id="pronunciation-field">Pronunciation &amp; delivery
          <select id="voice-pronunciation" aria-describedby="voice-info">
            <option value="v2" selected>V2 · Natural Hinglish</option>
            <option value="mixed">Hinglish · Keep English words</option>
            <option value="phonetic">Hinglish · Hindi pronunciation</option>
            <option value="original">Original spelling and pauses</option>
          </select>
        </label>
        <p id="voice-info"></p>
        <div class="emotion-tools">
          <button id="auto-emotions" type="button">Auto emotions</button>
          <button id="undo-emotions" type="button" hidden>Undo</button>
          <span id="cue-count" aria-live="polite"></span>
        </div>
        <label>Voice script<textarea id="voice-script" rows="8" spellcheck="false" aria-describedby="voice-help"></textarea></label>
        <p id="voice-help">Auto emotions suggests new cues. Type inside the brackets to edit them, or place the cursor before a word and add a cue.</p>
        <div class="voice-toolbar" role="group" aria-label="Add an expression at the cursor">
          <select id="voice-cue" aria-label="Expression"></select>
          <button type="button" id="add-cue">+ Add cue</button>
          <button type="button" id="reset-script">Use story text</button>
        </div>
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
    const auto = el('#auto-emotions'), undo = el('#undo-emotions');
    const generate = el('#generate-ai'), save = el('#save-cues'), player = el('audio');
    const message = el('#voice-message'), consent = el('#fish-consent input'), cue = el('#voice-cue');
    const title = form.elements.title, body = form.elements.body;
    const source = () => [title.value.trim(),body.value.trim()].filter(Boolean).join('\n\n');
    for (const tag of cues) cue.append(new Option(tag[0].toUpperCase()+tag.slice(1),tag));
    let story, original, digest, saved, capabilities, job, url, selection = '';
    let undoState, mode = 'waiting';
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
        return range.value === 'short' ? previewText(field.value, !!title.value.trim()) : field.value.trim();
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
        const directions = Array.from(field.value.matchAll(tags), match=>match[1]);
        const pauses = directions.filter(d=>d.endsWith('break')).length;
        const tones = directions.length-pauses;
        const tooMany = (text.match(tags) || []).length>40;
        el('#cue-count').textContent = tones+' tone'+(tones===1?'':'s')+' · '+pauses+' pause'+(pauses===1?'':'s');
        auto.disabled = !!job || !valid || !body.value.trim();
        undo.hidden = !undoState;
        undo.disabled = !!job;
        const pc = capabilities?.editorOnly && location.origin==='https://merimarzii.vercel.app';
        const ready = (pc && !fish) || capabilities?.[engine.value];
        el('#voice-summary').textContent = fish ? 'Fish · Free test' :
            pronunciation.value === 'v2' ? 'Divya · V2' : 'Divya · Offline';
        el('#voice-info').textContent = !capabilities ? 'Checking the local service…' : fish
            ? capabilities.expired ? 'Free access needs to be rechecked. Fish is disabled.'
            : ready ? 'Private test only. Only the passage below goes to Fish when you confirm and generate.'
            : 'Fish is not set up. Start the local server with a private Fish API key and voice ID to enable it.'
            : ready ? 'Divya reads on this PC. Try a sentence first. The local server stays busy while audio is generated.' : 'Indic Parler is unavailable. Check the local model and Python environment.';
        el('#fish-consent').hidden = !(fish && ready);
        el('#pronunciation-field').hidden = fish;
        if (!fish && ready && pronunciation.value === 'v2') {
            el('#voice-info').textContent = 'Divya reads on this PC with Hinglish pronunciation, conversational pauses and balanced volume. Your story stays unchanged.';
        } else if (!fish && ready && pronunciation.value !== 'original') {
            el('#voice-info').textContent = 'Divya reads on this PC. Pronunciation hints and shorter pauses apply to the preview only. Your script stays unchanged.';
        }
        if(capabilities?.editorOnly){
            engine.closest('label').hidden=true;
            el('#voice-info').textContent=pc?'Start the local studio on this PC and sign in at localhost:8086 before generating. Voice cues save online. Audio stays on this PC.':'You can edit and save voice cues here. Use the local studio to generate audio.';
        }
        el('#voice-excerpt').textContent = !valid ? 'Keep the words unchanged. Use story text to start again.'
            : !text ? (range.value === 'selection' ? 'Select lines in the voice script.' : 'Enter a story above to start.')
            : length > 2400 ? 'Choose a passage of up to 2,400 characters.'
            : tooMany ? 'Select fewer lines or reduce this passage to 40 cues.'
            : range.value === 'full' ? 'Title and full story · ' + length + ' characters' : text;
        generate.disabled = !!job || !valid || !ready || (fish && !consent.checked) || !words(text).trim() || length>2400 || tooMany;
        generate.textContent = job?.kind === 'generate' ? 'Generating…' : range.value === 'full' ? 'Generate story' : 'Generate preview';
        if(pc && !job)generate.textContent='Preview on this PC';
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
        mode = 'waiting';
        undoState = null;
        field.value = source();
        engine.value = 'offline';
        pronunciation.value = 'v2';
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
            if (source() === original) {
                field.value = saved;
                mode = r.script ? 'manual' : 'waiting';
                if (el('details').open && mode==='waiting') applySuggestions();
            }
        });
    }
    async function persist(post, data, signal) {
        const key = {id:String(post.id), version:Number(post.version)};
        const expected = data.digest || (await request({action:'read',...key},signal)).digest;
        return request({action:'save',...key,script:data.script,digest:expected},signal);
    }
    function replaceScript(script, nextMode) {
        if (field.value !== script) undoState = {value:field.value, mode};
        mode = nextMode;
        selection = '';
        field.value = script;
        changed();
    }
    function applySuggestions() {
        if (!body.value.trim() || words(field.value)!==source()) return;
        const suggestions = suggestEmotions(source(), !!title.value.trim(),
            engine.value === 'offline' && pronunciation.value === 'v2');
        if (words(suggestions)!==source()) return;
        replaceScript(suggestions, 'auto');
        message.textContent = 'Cues suggested on this device. Review them before saving.';
    }
    auto.onclick = applySuggestions;
    undo.onclick = () => {
        if (!undoState) return;
        field.value = undoState.value;
        mode = undoState.mode;
        undoState = null;
        selection = '';
        changed();
    };
    function sync() {
        job?.abort(); job = null;
        selection = '';
        undoState = null;
        if (mode==='manual') field.value = moveCues(field.value,source());
        else {
            field.value = source();
            if (body.value.trim() && (mode==='auto' || el('details').open)) {
                applySuggestions();
                return;
            }
        }
        changed();
    }
    for (const input of [title,body]) input.addEventListener('input',sync);
    field.addEventListener('input',()=>{mode='manual';selection=''; changed();});
    field.addEventListener('select',()=>{
        selection = field.value.slice(field.selectionStart,field.selectionEnd);
        if (range.value === 'selection') changed();
    });
    el('#add-cue').onclick = () => {
        const pos = field.selectionStart;
        const tag = '['+cue.value+'] ';
        const inside = Array.from(field.value.matchAll(tags)).find(m=>pos>=m.index && pos<m.index+m[0].length);
        const replace = inside && inside[1].endsWith('break')===cue.value.endsWith('break');
        const insert = inside?.index ?? pos;
        field.setRangeText(tag,insert,insert+(replace ? inside[0].length : 0),'end');
        mode = 'manual';
        field.focus();
        selection = '';
        changed();
    };
    el('#reset-script').onclick = () => replaceScript(source(),'manual');
    engine.onchange = range.onchange = pronunciation.onchange = changed;
    consent.onchange = update;
    save.onclick = () => run('save',async signal => {
        const result = await persist(story,{script:field.value,digest},signal);
        if (signal.aborted) return;
        digest = result.digest;
        saved = result.script;
        mode = 'manual';
        undoState = null;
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
        try { audio = capabilities?.editorOnly ? await (await pcStudio).previewOnPC(payload,signal) : await request(payload,signal); }
        finally { clearInterval(timer); }
        if (signal.aborted) return;
        url = URL.createObjectURL(audio.blob);
        player.src = url;
        player.hidden = false;
        message.textContent = (audio.timing ? audio.timing + ' · ' : '') + 'Ready to play. This audio stays in the tab.';
    });
    el('details').addEventListener('toggle',async () => {
        if (!el('details').open) {player.pause(); return;}
        if (mode==='waiting' && !job) applySuggestions();
        try {capabilities = await request({action:'status'});}
        catch (error) {capabilities={}; message.textContent=error.message;}
        update();
    });
    window.addEventListener('pagehide',()=>{ job?.abort();clearPlayer(); });
    root.hidden = false;
    reset();
    return {open,reset,draft,persist,busy:()=>!!job};
}
