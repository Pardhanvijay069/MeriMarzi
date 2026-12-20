import {request, makeText, readMedia} from './posts.js';

export function editorTools(form, panel) {
    const picker=form.elements.mediaId;
    const upload=panel.querySelector('#upload-art');
    const file=panel.querySelector('#art-file');
    const preview=panel.querySelector('#art-preview');
    const note=panel.querySelector('#art-status');
    const review=panel.querySelector('#review');
    const queue=panel.querySelector('#pending');
    const reviewNote=panel.querySelector('#review-note');
    let media=[], generation=0, pending=false;
    function show() {
        const art=media.find(item=>String(item.id)===picker.value);
        preview.hidden=!art;
        if(art) { preview.src=art.image; preview.alt=art.imageAlt; }
        else preview.removeAttribute('src');
    }
    function display(items,selected='') {
        generation++;
        media=items;
        picker.replaceChildren(new Option('No illustration',''));
        for(const item of media) picker.append(new Option(item.imageCaption || item.filename || item.imageAlt,item.id));
        if(selected && !media.some(m=>String(m.id)===String(selected))) picker.append(new Option('Current illustration',selected));
        picker.value=selected;
        show();
    }
    function reset() {
        generation++;
        upload.reset();
        note.textContent='';
        picker.value='';
        show();
    }
    picker.onchange=show;
    upload.onsubmit=async event=>{
        event.preventDefault();
        if(pending) return;
        const data=new FormData(upload);
        const image=file.files[0];
        if(!image || image.size>4000000 || !['image/jpeg','image/png','image/webp'].includes(image.type)) {
            note.textContent='Select a JPG, PNG or WebP file up to 4 MB.';return;
        }
        const id=++generation;
        pending=true;
        panel.querySelector('#art-send').disabled=true;
        note.textContent='Uploading…';
        try {
            const result=await request('/api/media',{method:'POST',body:data});
            if(id!==generation)return;
            display([result.media,...media],result.media.id);
            upload.reset();
            note.textContent='Illustration selected. Save your story to attach it.';
        } catch(error) { if(id===generation)note.textContent=error.message; }
        finally { pending=false;panel.querySelector('#art-send').disabled=false; }
    };
    const refreshQueue=async decision=>{
        if(panel.hidden)return;
        const buttons=[...queue.querySelectorAll('button')];
        buttons.forEach(b=>b.disabled=true);
        try {
            const {pending}=await request('/api/moderation',decision?{method:'POST',body:JSON.stringify(decision)}:undefined);
            if(panel.hidden)return;
            review.querySelector('summary').textContent='Review comments ('+pending.length+')';
            reviewNote.textContent=pending.length?'':'No comments waiting for approval.';
            queue.replaceChildren();
            for(const item of pending) {
                const li=document.createElement('li');
                li.append(makeText('strong',item.title+' · '+(item.name||'Reader')),makeText('p',item.body));
                for(const [label,value] of [['Approve','approved'],['Decline','blocked']]) {
                    const b=makeText('button',label);
                    b.type='button';
                    b.onclick=()=>refreshQueue({id:item.id,decision:value});
                    li.append(b);
                }
                queue.append(li);
            }
        } catch(error) { reviewNote.textContent=error.message; }
        finally { buttons.forEach(b=>b.disabled=false); }
    };
    review.ontoggle=()=>{if(review.open)refreshQueue()};
    panel.querySelector('#logout-button').addEventListener('click',()=>{queue.replaceChildren();review.open=false;reviewNote.textContent='';});
    return {display,reset,busy:()=>pending,load:async()=>{
        const id=++generation;
        refreshQueue();
        try { const items=await readMedia();if(generation===id&&!panel.hidden)display(items,picker.value); }
        catch(error) { note.textContent=error.message; }
    }};
}
