// Local suggestions for the single-speaker Divya reader. Keep every source
// character, including punctuation and the spacing between paragraphs.
const tones = [
    ['whispering', /\b(?:whisper\w*|fusfusa\w*|kaan mein|dheere se bola|chupke se)\b|फुसफुस|कान में/u],
    ['soft tone', /\b(?:udaas\w*|dukhi|dard|aansu|rona|ro padi|toot gaya|miss you|sad|heartbroken|lonely|sorry|mood kharab|pyaar|pyar|mohabbat|kiss|haath|gale laga\w*|saath baith\w*|hug|love you|baarish|paas baithe)\b|दर्द|उदास|आँसू|प्यार|बारिश|हाथ|😢|❤️|💔/u],
    ['nostalgic', /\b(?:yaad\w*|bachpan|purane|purani|purana|un dino\w*|wo din|woh din|nostalgi\w*|remember when|used to|miss those)\b|बचपन|याद|पुरान/u],
    ['calm', /\b(?:darr?\s+lag\w*|ghabra\w*|sannata|khamosh\w*|scared|breathe|sukoon|shaant|chain se)\b|खामोश|सन्नाटा|सुकून|डर लग/u],
    ['chuckling', /\b(?:haha\w*|lol|hans\w*|hasne|hansi|mazaak|mazak|shararat|bakchodi|flirting|chuckl\w*|laugh\w*|giggl\w*|bechara|natak|panga|drama)\b|हँस|हंसी|मज़ाक|शरारत|😂|🤣/u],
    ['sarcastic', /\b(?:haan haan|waah bhai|kya hi|as if|yeah right|bakwaas|attitude|band baj\w*|talent ho na ho)\b|हाँ हाँ|🙄/u],
    ['surprised', /\b(?:arre|arey|sach mein|achanak|hairaan|omg|suddenly|no way|shocked)\b|अचानक|सच में|[!?]{2,}|😲/u],
    ['excited', /\b(?:jeet\w*|finally|mil gaya|ho gaya|yayy*|kamaal|kamal|amazing|excited|won|we did it)\b|जीत|कमाल|🎉/u],
    ['happy', /\b(?:khush\w*|muskura\w*|smil\w*|maza|mazza|happy|yay|badhai|celebrate|thank you)\b|खुश|मुस्कुरा|😊/u],
    ['hopeful', /\b(?:ummeed|umeed|hope\w*|ek din|phir se|shayad|kar sakte|theek ho|nayi shuruaat|tomorrow)\b|उम्मीद|शायद|फिर से/u],
    ['confident', /\b(?:zaroor|pakka|bilkul|bharosa|confidence|definitely|of course)\b|ज़रूर|पक्का/u],
];

function toneFor(line, reply) {
    const text = line.toLowerCase();
    const tone = tones.find(([,pattern]) => pattern.test(text))?.[0];
    if (tone === 'soft tone' || tone === 'whispering' || tone === 'sarcastic') return tone;
    if (tone === 'surprised' || tone === 'chuckling' && !text.includes('?') && !text.includes('sochta hai')) return tone;
    if (/[?？]/u.test(text) || /\b(?:kyun|kyon|kaise|socho|sochta hai|pooch\w*|wonder\w*|what if|naya idea)\b|क्यों|कैसे|सोचो/u.test(text)) return 'curious';
    if (tone) return tone;
    if (reply) return 'relaxed';
    if (/[!！]/u.test(text)) return 'emphasis';
    return '';
}

function units(text) {
    const pieces = [];
    let start = 0;
    function push(end) {
        const raw = text.slice(start, end);
        const line = raw.trim();
        if (/[\p{L}\p{N}]/u.test(line)) {
            const at = start + raw.length - raw.trimStart().length;
            pieces.push({at, line, space:text.slice(pieces.at(-1)?.end ?? 0, at), end:at+line.length});
        }
        start = end;
    }
    for (const match of text.matchAll(/\n+|[.!?।…！？:]["’”')]{0,3}(?=\s|$)/gu)) {
        if (match[0].startsWith('\n')) push(match.index);
        else if (!/(?:\b(?:mr|dr|mrs|ms|prof|e\.g|i\.e)|\b[A-Z])\.$/u.test(text.slice(Math.max(start,match.index-6),match.index+1))) {
            push(match.index+match[0].length);
        }
    }
    push(text.length);
    return pieces;
}

export function suggestEmotions(text, hasTitle=false, conversational=false) {
    if (!text.trim()) return text;
    const parts = units(text);
    const bodyAt = hasTitle && text.includes('\n\n') ? text.indexOf('\n\n') + 2 : 0;
    const points = [];
    let previous = '', active = '', lastChange = -100, lastPause = -100;
    for (const {at, line, space} of parts) {
        if (at < bodyAt) continue;
        const paragraph = /\n\s*\n/.test(space);
        const reply = /[:：]$/.test(previous);
        const turn = /[?？]["”']?$/.test(previous) && !/[?？]/.test(line);
        const reflective = /(?:…|\.{3})["”']?$/.test(previous);
        const direct = /^["“]/.test(line);
        let detected = toneFor(line, reply);
        if (conversational) {
            // Read short rhetorical answers with the question, leaving a
            // punctuation pause instead of restarting the speaker each time.
            if (!paragraph && !direct && ((turn && previous.length<60) || (reply && previous.length < 24)) &&
                line.length<=35 && (!detected || detected==='relaxed')) {
                previous = line;
                continue;
            }
            if (detected==='chuckling') detected='happy';
            if (detected==='sarcastic' && line.endsWith('?')) detected='relaxed';
            if (line.endsWith('?') && /\b(?:pasand aaya|mila|maza aaya)\b/i.test(line)) detected='happy';
            if (line.endsWith('?') && /\b(?:samajh nahi|pata nahi)\b/i.test(line)) detected='relaxed';
            if (/\b(?:uthao|aaj se|nayi shuruaat)\b/i.test(line) && !detected) detected='happy';
            if (active==='happy' && !detected && /\b(?:ki jagah|iske bajay|instead)\b/i.test(line)) detected='relaxed';
            if (turn && !detected && ['sarcastic','chuckling'].includes(toneFor(previous,false))) detected='happy';
            if (/ hai, .+ nahin?\.$/i.test(line) && !detected) detected='curious';
            if (/\b(?:pressure|aaram|fikr|take it easy)\b/i.test(line) && !detected) detected='soft tone';
            if (/\b(?:zaroori|evidence|smile|hansi)\b/i.test(line) && !detected) detected='happy';
        }
        const tone = detected || (paragraph || turn || !active || at-lastChange>170 ? 'relaxed' : active);
        const pause = !previous ? '' : reflective ? 'long-break'
            : paragraph || reply || turn || (direct && at-lastPause>55) || at-lastPause>200 ? 'break' : '';
        // Avoid a separate generation for each tiny phrase in a list.
        const contrast = detected && ['soft tone','whispering','chuckling','calm'].includes(active);
        const change = !active || (tone !== active && (pause || at-lastChange>=29 || direct || turn ||
            contrast || tone==='soft tone' || tone==='whispering' || /[?？]/.test(line)));
        if (pause || change) {
            points.push({at, pause, tone:change ? tone : '', priority:!previous ? 6 : reply || reflective ? 5 :
                paragraph ? 4 : detected && change ? 3 : turn ? 2 : 1});
            if (change) { active = tone; lastChange = at; }
            if (pause || !previous) lastPause = at;
        }
        previous = line;
    }
    // Prioritize dialogue and paragraph changes when near the API limits.
    const length = Array.from(text).length;
    let budget = 40, room = length <= 2400 ? 2400-length : Infinity;
    const insertions = [];
    for (const p of points.sort((a,b)=>b.priority-a.priority)) {
        let tags = '';
        for (const tag of [p.tone,p.pause]) {
            const size = tag.length+3;
            if (!tag || !budget || size>room) continue;
            tags = '['+tag+'] '+tags;
            budget--;
            room -= size;
        }
        if (tags) insertions.push([p.at,tags]);
        if (!budget) break;
    }
    let script = text;
    for (const [at,tags] of insertions.sort((a,b)=>b[0]-a[0])) {
        script = script.slice(0,at) + tags + script.slice(at);
    }
    return script;
}
