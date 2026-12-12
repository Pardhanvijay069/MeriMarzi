import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const code = await readFile(new URL('../src/narration.js',import.meta.url));
const { previewText, words } = await import('data:text/javascript;base64,'+code.toString('base64'));

test('preview omits the title and preserves expression cues', () => {
    assert.equal(previewText('[happy] Title\n\n[curious] Chai piyoge? Abhi?'), '[curious] Chai piyoge?');
    assert.equal(previewText('बस एक बात। फिर दूसरी।'), 'बस एक बात।');
    assert.equal(previewText(''), '');
});

test('only approved cues are removed for the story comparison', () => {
    assert.equal(words('[happy] Chai [long-break] aur [soft tone] tum.'), 'Chai aur tum.');
    assert.equal(words('[unknown] Original text'), '[unknown] Original text');
});

test('long previews respect Unicode boundaries and avoid partial directions', () => {
    const text = '🙂'.repeat(221);
    assert.equal(previewText(text), '🙂'.repeat(220));
    assert.equal(previewText('a'.repeat(215)+' [whispering] bolo'), 'a'.repeat(215));
});
