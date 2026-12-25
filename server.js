import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomBytes, randomInt} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {newGame,roll,move,skipTurn,removePlayer} from './public/game.js';
import {FAIR_WEIGHTS,validWeights,pickWeighted} from './public/dice.js';
const root=path.join(path.dirname(fileURLToPath(import.meta.url)),'public');
const rooms=new Map();
const devMode=process.env.NODE_ENV==='development' && process.env.LUDO_DEV==='1';
const id=()=>randomBytes(5).toString('hex');
const token=()=>randomBytes(24).toString('hex');
const cleanName=v=>typeof v==='string'?v.trim().slice(0,24):'';
function view(r) {
  return {id:r.id,players:r.members.map(m=>({name:m.name,color:m.color})),hostColor:r.hostColor,round:r.round,
    notice:r.notice,game:r.game,updated:r.updated,revision:r.revision,serverNow:Date.now(),
    ...(devMode?{devWeights:r.devWeights}:{})};
}
function publish(r) {
  r.updated=Date.now();r.revision++;
  const msg='data: '+JSON.stringify(view(r))+'\n\n';
  for(const res of r.listeners) res.write(msg);
}
function scheduleTurn(r) {
  clearTimeout(r.turnTimer);
  if(!r.game||r.game.status!=='playing')return;
  r.turnTimer=setTimeout(()=>{
    if(!expireTurn(r))scheduleTurn(r);
  },Math.max(1,r.game.deadline-Date.now()));
  r.turnTimer.unref();
}
function expireTurn(r) {
  if(!r.game||r.game.status!=='playing'||Date.now()<r.game.deadline)return false;
  skipTurn(r.game);
  publish(r);
  scheduleTurn(r);
  return true;
}
function removeMember(r,member,reason) {
  const index=r.members.indexOf(member);
  if(index<0)return;
  r.members.splice(index,1);
  if(!r.members.length) {
    clearTimeout(r.turnTimer);
    for(const res of r.listeners)res.end();
    rooms.delete(r.id);return;
  }
  if(r.hostColor===member.color)r.hostColor=r.members[0].color;
  r.notice={text:member.name+(reason==='disconnected'?' disconnected.':' left the game.'),at:Date.now()};
  if(r.game?.status==='playing')removePlayer(r.game,member.color);
  r.lastActivity=Date.now();
  scheduleTurn(r);
  publish(r);
}
function reply(res,status,data) {
  res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});
  res.end(JSON.stringify(data));
}
async function body(req) {
  let s='';
  for await(const chunk of req) {s+=chunk;if(s.length>4096) throw Error('Request too large.');}
  return JSON.parse(s||'{}');
}
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.png':'image/png'};
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(req.method==='OPTIONS') {res.writeHead(204);res.end();return;}
  try {
    if(url.pathname==='/health'&&(req.method==='GET'||req.method==='HEAD')) {
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(req.method==='HEAD'?undefined:JSON.stringify({status:'ok'}));return;
    }
    if(url.pathname==='/config.js'&&req.method==='GET') {
      res.writeHead(200,{'Content-Type':types['.js'],'Cache-Control':'no-store'});
      res.end('window.LUDO_SERVER = '+JSON.stringify(process.env.PUBLIC_URL||'')+'; window.LUDO_DEV = '+devMode+';');return;
    }
    if(url.pathname.startsWith('/api/')) {
      if(url.pathname==='/api/rooms'&&req.method==='POST') {
        const b=await body(req), name=cleanName(b.name);
        if(!name) return reply(res,400,{error:'Please enter your name.'});
        const key=id(), secret=token();
        const r={id:key,members:[{name,secret,color:0,lastSeen:Date.now()}],hostColor:0,round:0,notice:null,game:null,listeners:new Set(),updated:Date.now(),revision:0,lastActivity:Date.now(),devWeights:[...FAIR_WEIGHTS]};
        rooms.set(key,r);return reply(res,201,{room:view(r),secret,color:0});
      }
      const match=url.pathname.match(/^\/api\/rooms\/([a-f0-9]{10})(?:\/(events|join|action|presence))?$/);
      if(!match) return reply(res,404,{error:'Room not found.'});
      const r=rooms.get(match[1]), op=match[2];
      if(!r) return reply(res,404,{error:'This room has ended or does not exist.'});
      if(!op&&req.method==='GET') return reply(res,200,{room:view(r)});
      if(op==='events'&&req.method==='GET') {
        res.socket?.setNoDelay(true);
        res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Accel-Buffering':'no'});
        res.flushHeaders();
        res.write('retry: 1000\ndata: '+JSON.stringify(view(r))+'\n\n');
        r.listeners.add(res);
        const timer=setInterval(()=>res.write(': keep alive\n\n'),20000);
        res.on('close',()=>{clearInterval(timer);r.listeners.delete(res);});return;
      }
      if(op==='join'&&req.method==='POST') {
        const b=await body(req), name=cleanName(b.name);
        if(!name) throw Error('Please enter your name.');
        if(r.game?.status==='playing'||r.members.length>=4) throw Error('This room is full or already playing.');
        const secret=token();
        const available=[0,1,2,3].filter(c=>!r.members.some(m=>m.color===c));
        const color=r.members.length===1?(r.members[0].color+2)%4:
          available[randomInt(available.length)];
        r.members.push({name,secret,color,lastSeen:Date.now()});r.lastActivity=Date.now();publish(r);
        return reply(res,200,{room:view(r),secret,color});
      }
      if(op==='presence'&&req.method==='POST') {
        const b=await body(req), member=r.members.find(m=>m.secret===b.secret);
        if(!member)return reply(res,410,{error:'You are no longer in this room.'});
        member.lastSeen=Date.now();
        return reply(res,200,b.restore?{room:view(r),color:member.color}:{ok:true,color:member.color});
      }
      if(op==='action'&&req.method==='POST') {
        const b=await body(req), index=r.members.findIndex(m=>m.secret===b.secret);
        if(index<0) throw Error('Please join this room first.');
        const member=r.members[index];
        member.lastSeen=Date.now();
        if(b.action==='leave') {
          removeMember(r,member,'left');
          return reply(res,200,{left:true});
        }
        if((b.action==='roll'||b.action==='move')&&expireTurn(r)) throw Error('The turn timed out.');
        if(b.action==='devWeights' && devMode) {
          if(member.color!==r.hostColor) throw Error('Only the room host can change dice weights.');
          if(!validWeights(b.weights)) throw Error('Use six weights from 0 to 100, with at least one above zero.');
          r.devWeights=[...b.weights];
        } else if(b.action==='start') {
          if(member.color!==r.hostColor||r.game?.status==='playing'||r.members.length<2) throw Error('The host can start when at least two people join.');
          if(r.members.length===2) {
            r.members[1].color=(r.members[0].color+2)%4;
            r.hostColor=r.members.find(m=>m.secret===b.secret).color;
          }
          r.game=newGame(r.members);
          r.round++;
          r.notice=null;
        } else {
          if(!r.game||r.game.status!=='playing'||r.game.players[r.game.turn].color!==member.color) throw Error('Please wait for your turn.');
          if(b.action==='roll') roll(r.game,pickWeighted(r.devWeights,limit=>randomInt(limit)));
          else if(b.action==='move') move(r.game,b.piece);
          else throw Error('Unknown action.');
        }
        r.lastActivity=Date.now();
        scheduleTurn(r);
        publish(r);return reply(res,200,{room:view(r)});
      }
      return reply(res,405,{error:'Action unavailable.'});
    }
    if(req.method!=='GET'&&req.method!=='HEAD') {res.writeHead(405);res.end();return;}
    const pathname=url.pathname==='/'?'/index.html':url.pathname;
    const file=path.resolve(root,'.'+decodeURIComponent(pathname));
    if(!file.startsWith(root+path.sep)) {res.writeHead(404);res.end();return;}
    const data=await readFile(file);
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});
    res.end(req.method==='HEAD'?undefined:data);
  } catch(e) {
    if(res.headersSent) {res.end();return;}
    if(url.pathname.startsWith('/api/')) reply(res,400,{error:e.message||'Something went wrong.'});
    else {res.writeHead(404);res.end('Not found');}
  }
});
setInterval(()=>{
  const now=Date.now();
  for(const r of rooms.values()) {
    const grace=r.game?.status==='playing'?20000:120000;
    for(const member of [...r.members]) {
      if(now-member.lastSeen>grace)removeMember(r,member,'disconnected');
    }
  }
},2000).unref();
setInterval(()=>{
  for(const [key,r] of rooms) if(Date.now()-r.lastActivity>24*60*60*1000 && !r.listeners.size) {
    clearTimeout(r.turnTimer);rooms.delete(key);
  }
},3600000).unref();
server.listen(Number(process.env.PORT)||3000,'0.0.0.0',()=>console.log('Ludo Together is listening on port '+(process.env.PORT||3000)));
