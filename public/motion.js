import {position} from './game.js';
let context='', previous=new Map(), animations=new Map(), nodes=new Map(), frame=0;
const reduced=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function sample(animation,now) {
  const t=Math.min(1,Math.max(0,(now-animation.start)/animation.duration));
  const count=animation.points.length-1;
  const segment=Math.min(count-1,Math.floor(t*count));
  const raw=t===1?1:t*count-segment;
  const ease=raw*raw*(3-2*raw);
  const a=animation.points[segment],b=animation.points[segment+1];
  return {x:a.x+(b.x-a.x)*ease,y:a.y+(b.y-a.y)*ease-Math.sin(raw*Math.PI)*1.5,done:t===1};
}
function place(node,p,scale) {
  node?.setAttribute('transform','translate('+p.x+' '+p.y+') scale('+scale+')');
}
function tick(now) {
  frame=0;
  for(const [key,a] of animations) {
    const p=sample(a,now);
    place(nodes.get(key),p,a.scale);
    if(p.done) animations.delete(key);
  }
  if(animations.size) frame=requestAnimationFrame(tick);
}
export function updateMotion(board,gameKey,pieces) {
  const now=performance.now();
  if(context!==gameKey) {
    context=gameKey;previous.clear();animations.clear();
  }
  nodes=new Map(Array.from(board.querySelectorAll('[data-token]'),node=>[node.dataset.token,node]));
  const targets=new Map();
  for(const p of pieces) {
    const key=p.c+'-'+p.k, old=previous.get(key), active=animations.get(key);
    targets.set(key,p);
    if(reduced()) {animations.delete(key);continue;}
    if(old && old.progress!==p.progress) {
      const start=active?sample(active,now):old;
      const points=[{x:start.x,y:start.y}];
      if(p.progress>old.progress) {
        for(let step=old.progress+1;step<p.progress;step++) {
          const [x,y]=position(p.c,step,p.k);
          points.push({x:x*10,y:y*10});
        }
      }
      points.push({x:p.x,y:p.y});
      const distance=Math.max(1,p.progress-old.progress);
      animations.set(key,{points,start:now,scale:p.scale,
        duration:p.progress<old.progress?420:Math.min(1100,Math.max(220,distance*155))});
    } else if(active) {
      active.scale=p.scale;
      active.points[active.points.length-1]={x:p.x,y:p.y};
    } else if(old && (old.x!==p.x||old.y!==p.y)) {
      animations.set(key,{points:[{x:old.x,y:old.y},{x:p.x,y:p.y}],start:now,scale:p.scale,duration:180});
    }
    const anim=animations.get(key);
    if(anim) place(nodes.get(key),sample(anim,now),p.scale);
  }
  for(const key of animations.keys()) if(!targets.has(key)) animations.delete(key);
  previous=targets;
  if(animations.size&&!frame) frame=requestAnimationFrame(tick);
}
