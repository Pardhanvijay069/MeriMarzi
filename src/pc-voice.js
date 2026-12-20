// Explicit hand-off to the author's own signed-in studio. No CORS exception,
// public inference endpoint, persistent token, story URL, or model key.
const localOrigin='http://localhost:8086';
const siteOrigin='https://merimarzii.vercel.app';

export function previewOnPC(payload, signal) {
    return new Promise((resolve,reject)=>{
        const studio=window.open(localOrigin+'/admin.html#divya-preview','_blank','popup,width=540,height=660');
        if(!studio) return reject(new Error('Allow a popup for the local studio.'));
        let sent=false;
        const started=Date.now();
        function end(error,result) {
            clearInterval(timer);
            window.removeEventListener('message',receive);
            signal.removeEventListener('abort',abort);
            if(!studio.closed)studio.close();
            if(error)reject(new Error(error));else resolve(result);
        }
        const abort=()=>end('Preview cancelled.');
        const receive=event=>{
            if(event.origin!==localOrigin || event.source!==studio || !event.data)return;
            if(event.data.type==='studio-ready' && !sent) {
                sent=true;
                studio.postMessage({type:'preview',script:payload.script,pronunciation:payload.pronunciation},localOrigin);
            } else if(sent && event.data.type==='studio-error')end('Local preview failed. Check the studio and try a shorter passage.');
            else if(sent && event.data.type==='studio-audio' && event.data.blob instanceof Blob && event.data.blob.type==='audio/wav'){
                end(null,{blob:event.data.blob,timing:'Divya · Your PC'});
            }
        };
        const timer=setInterval(()=>{
            if(studio.closed)abort();
            else if(Date.now()-started>(sent?900000:90000))end('Start the studio on this PC, sign in locally and try again.');
        },800);
        signal.addEventListener('abort',abort,{once:true});
        window.addEventListener('message',receive);
    });
}

export function acceptPreview() {
    if(location.origin!==localOrigin || location.hash!=='#divya-preview' || !window.opener)return;
    const opener=window.opener;
    const receive=event=>{
        if(event.origin!==siteOrigin || event.source!==opener || event.data?.type!=='preview')return;
        window.removeEventListener('message',receive);
        const {script,pronunciation}=event.data;
        const dialog=document.createElement('dialog');
        dialog.innerHTML='<h2>Divya · Local preview</h2><p>From merimarzii.vercel.app</p><blockquote></blockquote><button>Generate on this PC</button> <button>Cancel</button><p role="status"></p>';
        const quote=dialog.querySelector('blockquote');
        quote.textContent=script;
        const [generate,cancel]=dialog.querySelectorAll('button');
        cancel.onclick=()=>window.close();
        dialog.oncancel=cancel.onclick;
        generate.onclick=async()=>{
            generate.disabled=true;
            const status=dialog.querySelector('[role=status]');
            status.textContent='Generating audio on this PC…';
            try {
                const response=await fetch('/api/narration',{method:'POST',redirect:'error',
                    headers:{'Content-Type':'application/json','X-MeriMarzi-Action':'1'},
                    body:JSON.stringify({action:'generate',engine:'offline',script,pronunciation})});
                if(!response.ok || !response.headers.get('content-type')?.startsWith('audio/wav')) throw Error();
                opener.postMessage({type:'studio-audio',blob:await response.blob()},siteOrigin);
            } catch {
                status.textContent='Check the local model and login. You can retry.';
                generate.disabled=false;
            }
        };
        document.body.append(dialog);
        dialog.showModal();
    };
    window.addEventListener('message',receive);
    opener.postMessage({type:'studio-ready'},siteOrigin);
}
