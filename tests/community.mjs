// Only run against the disposable local gateway test schemas on 8097.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const origin='http://localhost:8097';
let cookies={};
async function call(path,body,status=200,method=body?'POST':'GET'){
    const multi=body instanceof FormData;
    const r=await fetch(origin+'/api/'+path,{method,headers:{
        Origin:origin, Cookie:Object.entries(cookies).map(([k,v])=>k+'='+v).join('; '),
        'X-Merimarzi-Action':'1',...multi?{}:{'Content-Type':'application/json'}
    },body:multi?body:JSON.stringify(body)});
    for(const c of r.headers.getSetCookie()){
        const [k,v]=c.split(';')[0].split('=');cookies[k]=v;
    }
    const data=await r.json();
    assert.equal(r.status,status,path+' '+r.status+' '+(data.error||''));
    return data;
}
assert.equal((await call('auth/status')).authenticated,false);
await call('media',new FormData(),401);
await call('moderation',undefined,401);
await call('narration',{action:'status'},401);
const reader=await call('community');
assert.ok(reader.totals.length);
const creds=readFileSync(process.argv[2],'utf8');
await call('auth/login',{email:creds.match(/Email:\s*(.+)/)[1].trim(),password:creds.match(/Password:\s*(.+)/)[1].trim()});
const upload=new FormData();
upload.set('image',new Blob(['not image']),'fake.jpg');
upload.set('alt','Computer and notebook');
upload.set('caption','Meri notebook');
await call('media',upload,422);
upload.set('image',new Blob([readFileSync('src/images/early-web.webp')]),'test.webp');
const {media}=await call('media',upload,201);
assert.ok((await fetch(origin+media.image)).headers.get('Content-Type').startsWith('image/webp'));
const story={title:'QA Hindi कहानी '+Date.now(),category:'NOTEBOOK',excerpt:'Ek kahani',body:'Hello duniya',mediaId:media.id};
const result=await call('posts',story,201);
const post=result.posts.find(p=>p.id===result.createdId);
assert.equal(post.image,media.image);
assert.equal(post.imageCaption,'Meri notebook');
const key={id:post.id,version:Number(post.version)};
const {digest}=await call('narration',{...key,action:'read'});
const script='[happy] '+story.title+'\n\n'+story.body;
assert.equal((await call('narration',{...key,action:'save',digest,script})).script,script);
await call('narration',{...key,action:'save',digest,script},409);
const route='community/'+encodeURIComponent(post.slug)+'/';
const session=cookies.mm_session;
delete cookies.mm_session;
for(const liked of [true,true,false,false,true]){
    const r=await call(route+'like',{liked});
    assert.equal(Number(r.totals[0].likes),Number(liked));
}
const data={name:'Reader',email:'reader@example.org',body:'<b>Plain text</b> '+Date.now()};
await call(route+'comments',data,202);
await call(route+'comments',data,429);
assert.equal((await call(route+'comments')).comments.length,0);
cookies.mm_session=session;
const queue=await call('moderation');
const comment=queue.pending.find(c=>c.body===data.body);
assert.ok(comment);
await call('moderation',{id:comment.id,decision:'approved'});
const publicComments=await call(route+'comments');
assert.equal(publicComments.comments[0].body,data.body);
assert.ok(!JSON.stringify(publicComments).includes(data.email));
assert.equal((await call('posts/'+post.id,{...story,mediaId:null,version:key.version},200,'PUT')).post.image,null);
await call('posts/'+post.id,{...story,version:key.version},409,'PUT');
await call('posts/'+post.id,undefined,200,'DELETE');
await call(route+'comments',undefined,404);
await call('auth/logout',{});
console.log('PASS • auth, media, publish, cues, likes, comment review, privacy, edit conflict and archive');
