import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomBytes, randomInt} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {newGame,roll,move,skipTurn} from './public/game.js';
import {FAIR_WEIGHTS,validWeights,pickWeighted} from './public/dice.js';
const root=path.join(path.dirname(fileURLToPath(import.meta.url)),'public');
const rooms=new Map();
const devMode=process.env.NODE_ENV==='development' && process.env.LUDO_DEV==='1';
const id=()=>randomBytes(5).toString('hex');
const token=()=>randomBytes(24).toString('hex');
const cleanName=v=>typeof v==='string'?v.trim().slice(0,24):'';
function view(r) {
  return {id:r.id,players:r.members.map(m=>({name:m.name})),game:r.game,updated:r.updated,revision:r.revision,serverNow:Date.now(),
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
    if(url.pathname==='/config.js'&&req.method==='GET') {
      res.writeHead(200,{'Content-Type':types['.js'],'Cache-Control':'no-store'});
      res.end('window.LUDO_SERVER = '+JSON.stringify(process.env.PUBLIC_URL||'')+'; window.LUDO_DEV = '+devMode+';');return;
    }
    if(url.pathname.startsWith('/api/')) {
      if(url.pathname==='/api/rooms'&&req.method==='POST') {
        const b=await body(req), name=cleanName(b.name);
        if(!name) return reply(res,400,{error:'Please enter your name.'});
        const key=id(), secret=token();
        const r={id:key,members:[{name,secret}],game:null,listeners:new Set(),updated:Date.now(),revision:0,lastActivity:Date.now(),devWeights:[...FAIR_WEIGHTS]};
        rooms.set(key,r);return reply(res,201,{room:view(r),secret});
      }
      const match=url.pathname.match(/^\/api\/rooms\/([a-f0-9]{10})(?:\/(events|join|action))?$/);
      if(!match) return reply(res,404,{error:'Room not found.'});
      const r=rooms.get(match[1]), op=match[2];
      if(!r) return reply(res,404,{error:'This room has ended or does not exist.'});
      if(!op&&req.method==='GET') return reply(res,200,{room:view(r)});
      if(op==='events'&&req.method==='GET') {
        res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Accel-Buffering':'no'});
        res.write('data: '+JSON.stringify(view(r))+'\n\n');
        r.listeners.add(res);
        const timer=setInterval(()=>res.write(': keep alive\n\n'),20000);
        req.on('close',()=>{clearInterval(timer);r.listeners.delete(res);});return;
      }
      if(op==='join'&&req.method==='POST') {
        const b=await body(req), name=cleanName(b.name);
        if(!name) throw Error('Please enter your name.');
        if(r.game||r.members.length>=4) throw Error('This room is full or already playing.');
        const secret=token();r.members.push({name,secret});r.lastActivity=Date.now();publish(r);
        return reply(res,200,{room:view(r),secret});
      }
      if(op==='action'&&req.method==='POST') {
        const b=await body(req), index=r.members.findIndex(m=>m.secret===b.secret);
        if(index<0) throw Error('Please join this room first.');
        if((b.action==='roll'||b.action==='move')&&expireTurn(r)) throw Error('The turn timed out.');
        if(b.action==='devWeights' && devMode) {
          if(index!==0) throw Error('Only the room host can change dice weights.');
          if(!validWeights(b.weights)) throw Error('Use six weights from 0 to 100, with at least one above zero.');
          r.devWeights=[...b.weights];
        } else if(b.action==='start') {
          if(index!==0||r.game||r.members.length<2) throw Error('The host can start when at least two people join.');
          r.game=newGame(r.members);
        } else {
          if(!r.game||r.game.turn!==index) throw Error('Please wait for your turn.');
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
  for(const [key,r] of rooms) if(Date.now()-r.lastActivity>24*60*60*1000 && !r.listeners.size) {
    clearTimeout(r.turnTimer);rooms.delete(key);
  }
},3600000).unref();
server.listen(Number(process.env.PORT)||3000,'0.0.0.0',()=>console.log('Ludo Together is listening on port '+(process.env.PORT||3000)));
