import { makeText, readPostSummaries, postUrl } from './posts.js';
import { attachPeek } from './post-peek.js';
const container = document.querySelector('#published-posts');
const archive = document.querySelector('#published-archive');
const status = document.querySelector('#posts-status');
try {
    const posts = await readPostSummaries();
    for (const post of posts) {
        const card = document.createElement('article');
        card.id = `post-${post.id}`;
        card.className = 'post-card';
        const link = makeText('a', 'Read more');
        link.className = 'read-more';
        link.href = postUrl(post);
        link.setAttribute('aria-label', `Read more: ${post.title}`);
        card.append(makeText('small', `${post.date} / ${post.category}`), makeText('h2', post.title), makeText('p', post.excerpt), link);
        container.append(card);
        attachPeek(card, post);
        const item = document.createElement('li');
        const archiveLink = makeText('a', post.title);
        archiveLink.href = link.href;
        item.append(archiveLink);
        archive.append(item);
    }
    if (!posts.length) { status.hidden = false; status.textContent = 'Abhi koi story publish nahi hui hai.'; }
    // Preserve earlier shared #post-ID links after asynchronous rendering.
    if (/^#post-[0-9]+$/.test(location.hash)) {
        const oldPost = posts.find(post => `#post-${post.id}` === location.hash);
        if (oldPost) location.replace(postUrl(oldPost));
    }
} catch (error) { status.hidden = false; status.textContent = `Stories load nahi hui: ${error.message}`; }
