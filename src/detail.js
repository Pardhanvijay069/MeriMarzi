import {storyActions} from './community.js';
import { createReadAloud } from './read-aloud.js';

const slot = document.querySelector('#read-aloud-slot');
const title = document.querySelector('#story h1').textContent;
const body = Array.from(document.querySelectorAll('.story-body p'), paragraph => paragraph.textContent).join('\n\n');
slot.replaceWith(createReadAloud({ title, body }));
const article=document.querySelector('#story');
const slug=decodeURIComponent(location.pathname.split('/').filter(Boolean).at(-1));
storyActions(article,{title,slug,id:article.dataset.id});
