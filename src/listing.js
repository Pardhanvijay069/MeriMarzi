import { makeText, readPostSummaries, postUrl } from './posts.js';
import { attachPeek } from './post-peek.js';
import { storyActions } from './community.js';
document.querySelector('#issue').textContent = new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'Asia/Kolkata'}).format(new Date()).toUpperCase();
const container = document.querySelector('#published-posts');
const archive = document.querySelector('#published-archive');
const status = document.querySelector('#posts-status');
try {
    const posts = await readPostSummaries();
    const fallbackLinks = [...archive.querySelectorAll('[data-static-story]')];
    for (const post of posts) {
        const card = document.createElement('article');
        card.id = `post-${post.id}`;
        card.className = 'post-card';
        const link = makeText('a', 'Read more');
        link.className = 'read-more';
        link.href = postUrl(post);
        link.setAttribute('aria-label', `Read more: ${post.title}`);
        const title=makeText('h2','');
        const anchor=makeText('a',post.title);
        anchor.href=link.href;
        title.append(anchor);
        card.append(makeText('small',post.date+'  /  '+post.category),title,makeText('p',post.excerpt));
        storyActions(card,post,link);
        container.append(card);
        attachPeek(card, post);
        const item = document.createElement('li');
        const archiveLink = makeText('a', post.title);
        archiveLink.href = link.href;
        item.append(archiveLink);
        archive.append(item);
    }
    if (posts.length) fallbackLinks.forEach(link => link.remove());
    const count=document.querySelector('#story-count');
    count.textContent=posts.length;
    document.querySelector('#find').oninput=event=>{
        const term=event.target.value.trim().toLowerCase();
        let matches=0;
        posts.forEach((post,index)=>{
            const found=[post.title,post.excerpt,post.category].some(v=>v.toLowerCase().includes(term));
            container.children[index].hidden=!found;
            if(found) matches++;
        });
        count.textContent=matches;
        status.hidden=matches>0;
        status.textContent=matches?'':'Koi kahaani nahi mili. Try another word.';
    };
    if (!posts.length) { status.hidden = false; status.textContent = 'Abhi koi story publish nahi hui hai.'; }
    // Preserve earlier shared #post-ID links after asynchronous rendering.
    if (/^#post-[0-9]+$/.test(location.hash)) {
        const oldPost = posts.find(post => `#post-${post.id}` === location.hash);
        if (oldPost) location.replace(postUrl(oldPost));
    }
} catch (error) { status.hidden = false; status.textContent = `Stories load nahi hui: ${error.message}`; }
