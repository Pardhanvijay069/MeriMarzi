import {storyActions} from './community.js';

const PUBLIC_READ_ALOUD_ENABLED = false;
const article=document.querySelector('#story');
const title=article.querySelector('h1').textContent;
const slug=decodeURIComponent(location.pathname.split('/').filter(Boolean).at(-1));
storyActions(article,{title,slug,id:article.dataset.id});

const slot=document.querySelector('#read-aloud-slot');
if (slot && PUBLIC_READ_ALOUD_ENABLED) {
    const body=Array.from(article.querySelectorAll('.story-body p'), paragraph => paragraph.textContent).join('\n\n');
    import('./read-aloud.js').then(({createReadAloud}) => {
        slot.replaceWith(createReadAloud({title,body}));
    }).catch(error => console.warn('Read aloud is unavailable',error));
} else {
    slot?.remove();
}
