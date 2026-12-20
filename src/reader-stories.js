import {request,makeText} from './posts.js';

const $ = id=>document.getElementById(id);
const api='/api/reader-publishing';
const status = message=>{$('reader-status').textContent=message;};
const post=(path,data={})=>request(api+path,{method:'POST',body:JSON.stringify(data)});
const matchingSlug = value=>typeof value==='string' && /^[a-f0-9]{32}$/.test(value);
const storyUrl = slug=>'/reader-stories.html?story='+encodeURIComponent(slug);
const state={next:null,requestId:null,signedIn:false};
function setSignedIn(yes) {
    state.signedIn=yes;
    $('writer').hidden=!yes;
    $('show-signin').hidden=yes;
    $('sign-out').hidden=!yes;
    if(yes) $('google-button').replaceChildren();
}
function googleLibrary() {
    if (globalThis.google?.accounts?.id) return Promise.resolve();
    return new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        const timeout=setTimeout(()=>{script.remove();reject(new Error('Google sign-in did not load.'));},12000);
        script.src='https://accounts.google.com/gsi/client';
        script.async=true;
        script.onload=()=>{clearTimeout(timeout);resolve();};
        script.onerror=()=>{clearTimeout(timeout);script.remove();reject(new Error('Google sign-in did not load.'));};
        document.head.append(script);
    });
}
async function signIn() {
    const button=$('show-signin'); button.disabled=true; status('Opening Google sign-in…');
    try {
        const {clientId,nonce}=await post('/challenge');
        await googleLibrary();
        const gis=globalThis.google.accounts.id;
        gis.initialize({
            client_id:clientId, nonce,
            callback:async({credential}={})=>{
                try {
                    const result=await post('/google',{credential});
                    if(result.signedIn!==true) throw new Error();
                    setSignedIn(true);
                    status('Signed in. Your Google email is not shown on your stories.');
                    $('writer').elements.title.focus();
                } catch {
                    $('google-button').replaceChildren();
                    status('Sign-in failed or expired. Tap Publish a story to try again.');
                }
            }
        });
        $('google-button').replaceChildren();
        gis.renderButton($('google-button'),{theme:'outline',size:'large',text:'continue_with'});
        status('');
    } catch { status('Google sign-in is unavailable right now.'); }
    finally {button.disabled=false;}
}
async function listStories() {
    const more=$('more-stories'); more.disabled=true;
    try {
        const {stories,next}=await request(api+'/stories'+(state.next?'?before='+encodeURIComponent(state.next):''));
        for (const story of stories) {
            if (!matchingSlug(story.slug)) continue;
            const item=document.createElement('article');
            const title=makeText('h2','');
            const link=makeText('a',story.title);
            link.href=storyUrl(story.slug);
            title.append(link);
            item.append(title, makeText('p','By '+story.byline),makeText('p',story.excerpt));
            $('reader-feed').append(item);
        }
        if (!$('reader-feed').children.length) $('reader-feed').append(makeText('p','No reader stories yet.'));
        state.next=next;
        more.hidden=!next;
    } finally { more.disabled=false; }
}
async function displayStory(slug) {
    $('browse').hidden=true;
    if (!matchingSlug(slug)) {status('This story link is invalid.');return;}
    try {
        const {story}=await request(api+'/stories/'+slug);
        $('story-title').textContent=story.title;
        $('story-meta').textContent='By '+story.byline;
        $('story-body').textContent=story.body;
        document.title=story.title+' | Meri Marzii';
        $('single').hidden=false;
    } catch {status('This story is not available.');return;}
    try {
        const {authenticated}=await request('/api/auth/status');
        if(authenticated!==true) return;
        const button=$('hide-story'); button.hidden=false;
        button.addEventListener('click',async()=>{
            if (!window.confirm('Hide this story from public view?')) return;
            button.disabled=true;
            try {
                await request(api+'/stories/'+slug,{method:'DELETE'});
                $('single').hidden=true;
                status('Story hidden.');
            } catch {status('Could not hide this story.');}
            finally {button.disabled=false;}
        });
    } catch { /* public reading does not require an admin session check */ }
}
$('show-signin').addEventListener('click',signIn);
$('sign-out').addEventListener('click',async()=>{
    const button=$('sign-out'); button.disabled=true;
    try {
        await post('/logout');
        globalThis.google?.accounts?.id?.disableAutoSelect();
        setSignedIn(false);
        $('writer').reset();
        state.requestId=null;
        status('Signed out.');
    } catch {status('Could not sign out. Please retry.');}
    finally {button.disabled=false;}
});
$('writer').addEventListener('submit',async event=>{
    event.preventDefault();
    if (!state.signedIn) return;
    const form=event.currentTarget;
    const button=form.querySelector('button[type=submit]');
    if (button.disabled) return;
    button.disabled=true;
    status('Publishing…');
    state.requestId??=globalThis.crypto.randomUUID().replace(/-/g,'');
    const values=Object.fromEntries(new FormData(form));
    values.consent=values.consent==='on';
    values.requestId=state.requestId;
    try {
        const {slug}=await post('/stories',values);
        if (!matchingSlug(slug)) throw new Error('Could not confirm publish. Please retry.');
        location.assign(storyUrl(slug));
    } catch(error) {status(String(error.message||'Could not publish. Please retry.'));}
    finally {button.disabled=false;}
});
$('more-stories').addEventListener('click',()=>listStories().catch(()=>status('Could not load more stories.')));
const current = new URLSearchParams(location.search).get('story');
if (current !== null) displayStory(current);
else Promise.all([
    request(api+'/status').then(data=>setSignedIn(data.signedIn===true)),
    listStories(),
]).catch(()=>status('Reader publishing is unavailable right now.'));
