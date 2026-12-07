import test from 'node:test';
import assert from 'node:assert/strict';
import { splitSpeechText, rankLocalVoices } from '../src/read-aloud.js';
const posts = [
    {title: 'Ek test kahaani', body: 'Aaj hum ek example page bana rahe hain. Yeh testing ke liye likha gaya hai.\n\n'.repeat(8)},
    {title: 'दूसरी टेस्ट कहानी', body: 'यह उदाहरण अनुच्छेदों, विराम चिह्नों और खाली पंक्तियों को सुरक्षित रखता है।\n\n'.repeat(8)},
];
test('story chunks retain the exact original title and body', () => {
    for (const post of posts) {
        const original = `${post.title}\n\n${post.body}`;
        const chunks = splitSpeechText(original);
        assert.equal(chunks.join(''), original);
        assert.ok(chunks.length > 1);
        assert.ok(chunks.every(chunk => chunk.length > 0 && chunk.length <= 220));
    }
});
test('chunking preserves Unicode, punctuation, whitespace and surrogate pairs', () => {
    const original = 'x'.repeat(219) + '\u{1F375}' + '\n\n' + '\u0928\u092e\u0938\u094d\u0924\u0947  duniya!  '.repeat(40);
    const chunks = splitSpeechText(original);
    assert.equal(chunks.join(''), original);
    for (const chunk of chunks) {
        assert.ok(!/[\uD800-\uDBFF]$/.test(chunk));
        assert.ok(!/^[\uDC00-\uDFFF]/.test(chunk));
    }
});
const voices = [
    {name:'Remote Natural Hindi', lang:'hi-IN', localService:false},
    {name:'Local US',lang:'en-US',localService:true,default:true},
    {name:'Local Hindi Natural',lang:'hi-IN',localService:true},
    {name:'Local Indian English',lang:'en-IN',localService:true},
    {name:'Local Indian English Natural',lang:'en-IN',localService:true},
];
test('Roman Hinglish favors a local natural Indian-English option and never includes remote voices', () => {
    const ranked = rankLocalVoices(voices, 'Ek chhoti si kahaani');
    assert.equal(ranked[0].name, 'Local Indian English Natural');
    assert.ok(ranked.every(voice => voice.localService));
    assert.equal(voices[0].localService,false); // Caller input is not sorted in place.
});
test('Devanagari favors local Hindi; remote-only availability is not treated as usable', () => {
    assert.equal(rankLocalVoices(voices, '\u0928\u092e\u0938\u094d\u0924\u0947')[0].lang, 'hi-IN');
    assert.deepEqual(rankLocalVoices(voices.filter(v => !v.localService),'Hinglish'), []);
});
