import {request, makeText, postUrl} from './posts.js';

let totals;
const button = (label, icon) => {
    const el = makeText('button', label);
    el.type = 'button';
    if (icon) el.className = 'icon ' + icon;
    return el;
};

export function storyActions(article, post, readLink) {
    const route = '/api/community/' + encodeURIComponent(post.slug);
    const actions = makeText('div', '');
    actions.className = 'story-actions';
    const like = button('Like','heart');
    const comment = button('Comment','comment');
    const share = button('Share','share');
    const status = makeText('div','');
    status.className = 'action-status';
    status.setAttribute('role','status');
    const panel = makeText('section','');
    panel.hidden = true;
    panel.className = 'discussion';
    panel.id = 'comments-' + post.id;
    comment.setAttribute('aria-controls', panel.id);
    comment.setAttribute('aria-expanded','false');
    if (readLink) actions.append(readLink);
    actions.append(like,comment,share);
    article.append(actions,status,panel);
    const render = row => {
        if (!row) return;
        const liked = !!Number(row.liked);
        like.setAttribute('aria-pressed',String(liked));
        like.textContent = (liked?'Liked':'Like') + (Number(row.likes)?' '+row.likes:'');
        comment.textContent = Number(row.comments) ? 'Comments '+row.comments : 'Comment';
    };
    like.disabled = true;
    comment.disabled = true;
    totals ??= request('/api/community').then(({totals})=>new Map(totals.map(row=>[String(row.id),row]))).catch(()=>null);
    totals.then(rows=>{
        const row=rows?.get(String(post.id));
        if (row) { render(row); like.disabled=false; comment.disabled=false; }
        else { like.hidden=true; comment.hidden=true; }
    });
    like.onclick = async () => {
        like.disabled=true;
        status.textContent='';
        try {
            const liked=like.getAttribute('aria-pressed')!=='true';
            const data=await request(route+'/like',{method:'POST',body:JSON.stringify({liked})});
            render(data.totals[0]);
        } catch (error) { status.textContent=error.message; }
        finally { like.disabled=false; }
    };
    share.onclick = async () => {
        status.replaceChildren();
        const url=new URL(postUrl(post),location.origin).href;
        if(navigator.share) {
            try { await navigator.share({title:post.title,url}); return; }
            catch(error) { if(error.name==='AbortError') return; }
        }
        try { await navigator.clipboard.writeText(url); status.textContent='Story link copied.'; }
        catch {
            const field=document.createElement('input');
            field.readOnly=true;
            field.value=url;
            field.setAttribute('aria-label','Copy this story link');
            status.append(field);
            field.select();
        }
    };
    comment.onclick=()=>{
        panel.hidden=!panel.hidden;
        comment.setAttribute('aria-expanded',String(!panel.hidden));
        if (panel.hidden || panel.childElementCount) return;
        panel.innerHTML=`<h3>Comments</h3><div class="replies"></div>
          <button type="button" class="more" hidden>More comments</button>
          <form><label>Name<input autocomplete="name" name="name" minlength="2" maxlength="80" required></label>
          <label>Email · kept private<input type="email" autocomplete="email" name="email" maxlength="254" required></label>
          <input type="text" hidden tabindex="-1" name="website" autocomplete="off">
          <label>Apni baat likho<textarea rows="3" name="body" maxlength="1500" required></textarea></label>
          <button type="submit">Send comment</button><span>Comments appear after approval.</span>
          </form><div role="status"></div>`;
        const list=panel.querySelector('.replies'), more=panel.querySelector('.more');
        const form=panel.querySelector('form'), note=panel.querySelector('[role=status]');
        let offset=0;
        const load=async()=>{
            more.disabled=true;
            note.textContent='';
            try {
                const result=await request(route+'/comments?offset='+offset);
                if(!result.comments.length && !offset) list.textContent='Pehla comment aapka ho sakta hai.';
                for (const row of result.comments) {
                    list.append(makeText('strong',row.authorname || 'Reader'),makeText('p',row.body));
                    offset++;
                }
                more.hidden=!result.more;
                more.textContent='More comments';
            } catch(error) {
                note.textContent=error.message;
                more.hidden=false;
                more.textContent='Retry comments';
            } finally { more.disabled=false; }
        };
        more.onclick=load;
        load();
        form.onsubmit=async event=>{
            event.preventDefault();
            const submit=form.querySelector('button');
            submit.disabled=true;
            try {
                await request(route+'/comments',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(form)))});
                form.reset();
                note.textContent='Shukriya! Approval ke baad aapka comment dikhega.';
            } catch(error) { note.textContent=error.message; }
            finally { submit.disabled=false; }
        };
    };
}
