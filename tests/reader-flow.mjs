import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const source=fs.readFileSync(new URL('../src/reader-stories.js',import.meta.url),'utf8').replace(/^import[^\n]+\n/,'');
const tick=()=>new Promise(r=>setImmediate(r));
const slug='a'.repeat(32);
function setup({signedIn=false,search='',admin=false,available=true}={}) {
    const elements=new Map(),calls=[],nav=[];
    const el=(tag)=>({tag,children:[],events:{},hidden:true,textContent:'',disabled:false,
       append(...args){this.children.push(...args)},replaceChildren(){this.children=[]},
       addEventListener(k,cb){this.events[k]=cb},reset(){},elements:{title:{focus(){}}},
       querySelector(){return button},});
    const button=el('button');
    const get=k=>{if(!elements.has(k))elements.set(k,el(k));return elements.get(k);};
    const makeText=(tag,value)=>Object.assign(el(tag),{textContent:value});
    const story={slug,title:'A <b>story</b>',byline:'Reader',excerpt:'Preview',body:'Literal <b>text</b>'};
    let failPublish=false;
    const request=async(path,options)=>{
        calls.push([path,options]);
        if (!available) throw Error('Unavailable');
        if(path.endsWith('/status'))return path==='/api/auth/status'?{authenticated:admin}:{signedIn};
        if(path.endsWith('/stories')&&options?.method==='POST') {if(failPublish)throw Error('Network lost.');return {slug};}
        if(path.endsWith('/stories'))return {stories:[story],next:null};
        if(path.endsWith('/stories/'+slug))return options?.method==='DELETE'?{hidden:true}:{story};
        if(path.endsWith('/logout'))return {signedIn:false};
        throw Error('Unexpected path '+path);
    };
    vm.runInNewContext(source,{request,makeText,document:{getElementById:get,createElement:el},
      location:{search,assign:v=>nav.push(v)},URLSearchParams,timer:setTimeout,
      window:{confirm:()=>true},crypto:{randomUUID:()=> 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'},
      FormData:class { *[Symbol.iterator](){yield ['title','Story'];yield ['consent','on'];} }});
    return {get,calls,nav,button,fail:v=>{failPublish=v}};
}
{
 const app=setup(); await tick();
 assert.equal(app.get('writer').hidden,true);assert.equal(app.get('show-signin').hidden,false);
 assert.equal(app.get('reader-feed').children.length,1);
}
{
 const app=setup({signedIn:true}); await tick();assert.equal(app.get('writer').hidden,false);
 const form=app.get('writer');
 const event={currentTarget:form,preventDefault(){}};
 app.fail(true); await form.events.submit(event);
 assert.equal(app.nav.length,0); assert.equal(app.get('reader-status').textContent,'Network lost.');
 app.fail(false);await form.events.submit(event);
 assert.deepEqual(app.nav,['/reader-stories.html?story='+slug]);
 const attempts=app.calls.filter(([,opt])=>opt?.method==='POST');
 const payloads=attempts.map(([,opt])=>JSON.parse(opt.body));
 assert.equal(payloads[0].requestId,payloads[1].requestId);
 assert.equal(payloads[1].consent,true);
 await app.get('sign-out').events.click();assert.equal(form.hidden,true);
}
{
 const app=setup({search:'?story='+slug}); await tick();
 assert.equal(app.get('story-body').textContent,'Literal <b>text</b>');
 assert.equal(app.get('hide-story').hidden,true);
}
{
 const app=setup({search:'?story='+slug,admin:true});await tick();
 const hide=app.get('hide-story');assert.equal(hide.hidden,false);
 await hide.events.click();
 assert.equal(app.get('single').hidden,true);
 assert.ok(app.calls.some(([,opt])=>opt?.method==='DELETE'));
}
{
 const app=setup({available:false});await tick();
 assert.equal(app.get('writer').hidden,true);
 assert.match(app.get('reader-status').textContent,/unavailable/);
}
console.log('5 mocked reader browser-flow scenarios passed.');
