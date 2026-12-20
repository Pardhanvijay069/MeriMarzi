import {request} from './posts.js';
const link=document.querySelector('#reader-story-link');
if (link) request('/api/reader-publishing/status').then(result=>{
    if (typeof result.signedIn==='boolean') link.hidden=false;
}).catch(()=>{});
