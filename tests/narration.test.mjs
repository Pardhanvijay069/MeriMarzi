import test from 'node:test';
import assert from 'node:assert/strict';
import { previewText, words, moveCues } from '../src/narration.js';
import { suggestEmotions } from '../src/emotions.js';

test('dialogue, questions and changes of mood', () => {
    assert.equal(suggestEmotions('Chai piyoge? Haan, pakka!'),
        '[curious] Chai piyoge? [break] [confident] Haan, pakka!');
    assert.match(suggestEmotions('Riya udaas thi. Phir woh muskura di.'), /soft tone.*happy/);
    assert.match(suggestEmotions('Usne kaha: kal milte hain.'), /kaha: \[break\] kal/);
    assert.match(suggestEmotions('Purane din yaad aaye… Phir maine aankhen kholi.'), /nostalgic.*long-break/);
    assert.match(suggestEmotions('उसने फुसफुसाकर कहा: सुनो।'), /whispering.*break/);
});

test('cues are editable, reversible and never rewrite titles or body', () => {
    const text='A little title\n\n"Kaise ho?"  Achha hoon!\n\nपुरानी यादें। 3.14… ☕\nNext line.';
    const script=suggestEmotions(text,true);
    assert.ok(script.startsWith('A little title\n\n[curious]'));
    assert.equal(words(script),text);
    assert.equal(suggestEmotions(words(script),true),script);
    const hand=script.replace('[curious]', '[calm]');
    const edited=text.replace('little','different')+' 🎉';
    assert.equal(moveCues(hand,edited),hand.replace('little','different')+' 🎉');
    assert.equal(moveCues(hand,'Completely new'), 'Completely new');
    assert.equal(previewText('First paragraph.\n\nSecond.',false),'First paragraph.');
});

test('stay within preview limits and never truncate long input', () => {
    for (const text of ['', '   ', 'A'.repeat(2400), 'Kya? Haan! '.repeat(180), 'Hello.\n\n'.repeat(500)]) {
        const script=suggestEmotions(text);
        assert.equal(words(script),text);
        assert.ok((script.match(/\[[a-z -]+\] /g)||[]).length<=40);
        if(text.length<=2400) assert.ok(script.length<=2400);
    }
});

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

test('V2 groups quick rhetorical replies while leaving expressive dialogue intact', () => {
    const line='Kisi ko yeh rang pasand aaya? Note kar lo. Phir ek button mila? Box bana do.';
    const v2=suggestEmotions(line,false,true);
    assert.equal(words(v2),line);
    assert.ok(v2.startsWith('[happy]'));
    assert.ok(!v2.includes('[break]'));
    assert.match(suggestEmotions('Chai piyoge? Haan, pakka!',false,true),/\[break\] \[confident\]/);
    assert.match(suggestEmotions('Ek khayal… Phir yaad aaya.',false,true),/\[long-break\]/);
});
