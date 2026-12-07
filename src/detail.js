import { createReadAloud } from './read-aloud.js';

const slot = document.querySelector('#read-aloud-slot');
const title = document.querySelector('#story h1').textContent;
const body = Array.from(document.querySelectorAll('.story-body p'), paragraph => paragraph.textContent).join('\n\n');
slot.replaceWith(createReadAloud({ title, body }));
