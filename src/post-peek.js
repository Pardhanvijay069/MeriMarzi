const peek = document.createElement('figure');
peek.className = 'post-peek';
peek.hidden = true;
peek.setAttribute('aria-hidden', 'true');
const image = document.createElement('img');
image.alt = '';
const caption = document.createElement('figcaption');
peek.append(image, caption);
document.body.append(peek);
let gesture = null;
let activeCard = null;
const fineHover = matchMedia('(hover: hover) and (pointer: fine)');
function dismiss() {
    if (gesture) { clearTimeout(gesture.timer); gesture.card.style.userSelect = gesture.previousSelect; gesture.finish?.(); }
    gesture = null;
    activeCard = null;
    peek.hidden = true;
}
function show(card, post, x, y, touch = false) {
    activeCard = card;
    image.src = post.imageThumb || post.image;
    caption.textContent = post.imageCaption || post.title;
    peek.hidden = false;
    const w = peek.getBoundingClientRect().width;
    const h = peek.getBoundingClientRect().height;
    const left = touch ? (innerWidth - w) / 2 : x + 20;
    let top = touch ? y - h - 32 : y + 20;
    if (top < 12) top = y + 32;
    if (top + h > innerHeight - 12) top = innerHeight - h - 12;
    peek.style.left = `${Math.max(12, Math.min(left, innerWidth - w - 12))}px`;
    peek.style.top = `${Math.max(12, top)}px`;
}
image.addEventListener('error', dismiss);
export function attachPeek(card, post) {
    if (!post.image) return;
    const preview = document.createElement('details');
    preview.className = 'card-preview';
    const summary = document.createElement('summary');
    summary.textContent = 'Tasveer ki jhalak';
    summary.setAttribute('aria-label', `Tasveer ki jhalak: ${post.title}`);
    const figure = document.createElement('figure');
    const picture = document.createElement('img');
    picture.alt = post.imageAlt || post.title;
    picture.width = 400;
    picture.height = 267;
    figure.append(picture);
    if (post.imageCaption) {
        const description = document.createElement('figcaption');
        description.textContent = post.imageCaption;
        figure.append(description);
    }
    preview.append(summary, figure);
    card.append(preview);
    preview.addEventListener('toggle', () => {
        if (!preview.open) return;
        dismiss();
        if (!picture.hasAttribute('src')) picture.src = post.imageThumb || post.image;
    });

    let suppressClickUntil = 0;
    let suppressPointerId = null;
    card.addEventListener('pointerover', event => {
        if (event.target.closest('.story-actions,.discussion,.card-preview')) {
            if (activeCard===card) dismiss();
            return;
        }
        if(activeCard===card)return;
        if (!preview.open && event.pointerType === 'mouse' && fineHover.matches) {
            show(card, post, event.clientX, event.clientY);
        }
    });
    card.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse' && activeCard === card) dismiss(); });
    card.addEventListener('pointerdown', event => {
        if (preview.open || !event.isPrimary || (event.pointerType !== 'touch' && event.pointerType !== 'pen') || event.target.closest('a,button,input,textarea,select,summary,.discussion')) return;
        dismiss();
        const current = {card,id:event.pointerId,x:event.clientX,y:event.clientY,previousSelect:card.style.userSelect,shown:false};
        current.finish = () => { if (current.shown) { suppressClickUntil = Date.now() + 500; suppressPointerId = current.id; } };
        card.style.userSelect = 'none';
        current.timer = setTimeout(() => {
            if (gesture !== current) return;
            current.shown = true;
            suppressPointerId = current.id;
            show(card, post, current.x, current.y, true);
        }, 420);
        gesture = current;
    });
    card.addEventListener('contextmenu', event => { if (gesture?.card === card) event.preventDefault(); });
    card.addEventListener('click', event => {
        if (event.pointerId === suppressPointerId && Date.now() < suppressClickUntil) { event.preventDefault(); event.stopImmediatePropagation(); }
    }, true);
}
window.addEventListener('pointerdown', event => { if (gesture && event.pointerId !== gesture.id) dismiss(); }, true);
window.addEventListener('pointermove', event => {
    if (gesture?.id === event.pointerId && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 10) dismiss();
}, {passive:true});
function release(event) { if (gesture?.id === event.pointerId) dismiss(); }
window.addEventListener('pointerup', release, {passive:true});
window.addEventListener('pointercancel', release, {passive:true});
window.addEventListener('scroll', dismiss, {passive:true,capture:true});
window.addEventListener('resize', dismiss);
window.addEventListener('blur', dismiss);
document.addEventListener('visibilitychange', () => { if (document.hidden) dismiss(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') dismiss(); });
