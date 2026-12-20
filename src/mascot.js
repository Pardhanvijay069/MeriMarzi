// Chintu — original pixel character using the 3x3 direction/reaction prompts
// from https://github.com/nilbuild/page-mascot (MIT, Kamran Ahmed).
// The stationary plinth is drawn once per pose. No animation loop runs at idle.
const face=document.querySelector('.mascot');
const canvas=face.querySelector('canvas');
const ctx=canvas.getContext('2d');
const motion=matchMedia('(prefers-reduced-motion: no-preference) and (hover:hover) and (pointer:fine)');
const ink='#38291e', shell='#f2cb97', gold='#bc8555', light='#ffe6b8', green='#a4f8c1';
function rect(x,y,w,h,color) { ctx.fillStyle=color;ctx.fillRect(x,y,w,h); }
function box(x,y,w,h,color) {
    rect(x+2,y,w-4,h,color);rect(x+1,y+1,w-2,h-2,color);rect(x,y+2,w,h-4,color);
}
function draw(dx=0,dy=0,reaction=0) {
    ctx.clearRect(0,0,48,48);
    box(16,31,16,8,ink);rect(18,33,12,5,gold);
    box(9,36,30,8,ink);rect(11,37,26,5,shell);rect(11,37,26,1,light);
    rect(11,41,26,1,gold);rect(25,39,10,1,ink);rect(13,39,3,1,'#9f3425');
    ctx.save();
    ctx.translate(dx,dy);
    box(5,6,38,29,ink);box(6,7,36,26,gold);
    for(let n=0;n<5;n++)rect(dx>0?7:38,13+n*3,3,1,'#885235');
    ctx.translate(dx*2,dy);
    box(7,7,34,26,ink);box(8,8,32,24,shell);rect(10,8,28,1,light);rect(8,10,1,19,light);
    rect(10,31,28,1,gold);box(10,10,28,19,gold);box(11,11,26,17,ink);box(12,12,24,15,'#19372f');
    rect(14,13,7,1,'#426052');rect(33,29,3,1,ink);rect(34,29,1,1,green);
    for(let i=0;i<3;i++)rect(13+i*2,29,1,1,'#915b39');
    ctx.translate(dx,dy);
    for(const x of [17,28]) {
        if(reaction===1 || reaction===9 || (reaction===2 && x===28)) rect(x-1,19,5,1,green);
        else if([3,4,7].includes(reaction)){
            rect(x,17,3,1,green);rect(x-1,18,1,2,green);rect(x+3,18,1,2,green);
        } else if(reaction===5) {
            for(let i=0;i<5;i++){rect(x-1+i,16+i,1,1,green);rect(x+3-i,16+i,1,1,green);}
        } else {
            box(x-1,15,5,7,green);rect(x,16,3,5,ink);rect(x,16,2,2,'#fffbe3');
        }
        rect(x-1,22,4,1,reaction===7?'#ff796c':'#e79c7d');
    }
    if(reaction===6 || reaction===9)box(22,21,4,4,green);
    else if(reaction===8)rect(22,23,4,1,green);
    else {rect(21,22,1,1,green);rect(26,22,1,1,green);rect(22,23,4,reaction===4?2:1,green);}
    ctx.restore();
}
let x=0,y=0,last=0,timer;
draw();
document.addEventListener('pointermove',e=>{
    if(!motion.matches||e.pointerType!=='mouse'||timer)return;
    const b=face.getBoundingClientRect();
    const a=e.clientX-b.x-b.width/2,c=e.clientY-b.y-b.height/2;
    const angle=Math.atan2(c,a),near=Math.hypot(a,c)<b.width*.48;
    const nextX=near?0:Math.round(Math.cos(angle)*1.2);
    const nextY=near?0:Math.round(Math.sin(angle)*1.2);
    if(nextX!==x||nextY!==y)draw(x=nextX,y=nextY);
},{passive:true});
face.onclick=()=>{
    clearTimeout(timer);
    last=last%9+1;
    draw(0,0,last);
    timer=setTimeout(()=>{timer=null;draw(x,y);},620);
};
motion.onchange=()=>draw(x=0,y=0);
