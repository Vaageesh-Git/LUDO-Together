import {COLORS,TRACK,LANES,YARDS,TURN_MS,position,newGame,roll,move,skipTurn} from './game.js';
import {FAIR_WEIGHTS,validWeights,pickWeighted,uniformDraw} from './dice.js';
import {updateMotion} from './motion.js';
const $=s=>document.querySelector(s);
const panel=$('#panel'), board=$('#board');
const palette=['#df554a','#369b70','#e4ae31','#4488c8'];
const pale=['#f9d4c5','#c4e6cf','#f9e3a0','#c9dff0'];
const api=location.origin;
for(let i=0;i<sessionStorage.length;i++) {
 const key=sessionStorage.key(i);
 if(key?.startsWith('ludo:')||key?.startsWith('ludo-player:')||key?.startsWith('ludo-host:')) {
  if(localStorage.getItem(key)===null)localStorage.setItem(key,sessionStorage.getItem(key));
 }
}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=(name)=> {
 const paths={
  people:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1"/>',
  link:'<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2m3 6a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2"/>',
  dice:'<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8" cy="8" r="1"/><circle cx="16" cy="16" r="1"/><circle cx="12" cy="12" r="1"/>'
 };
 return '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[name]+'</svg>';
};
let mode='home', room=null, secret='', local=null, source=null, busy=false, error='', inviteCode=new URLSearchParams(location.search).get('room')||'', savedName=localStorage.getItem('ludo:name')||'';
let autoJoin=new URLSearchParams(location.search).get('join')==='1';
const devConsoleEnabled=window.LUDO_DEV&&new URLSearchParams(location.search).get('dev')==='1';
function pageQuery(roomId) {
 const query=new URLSearchParams();
 if(roomId)query.set('room',roomId);
 if(devConsoleEnabled)query.set('dev','1');
 const value=query.toString();
 return location.pathname+(value?'?'+value:'');
}
let localWeights=[...FAIR_WEIGHTS], devDraft=null, devContext='', devOpen=false;
let localGameId=0, lastRollKey='', diceTimer=0, diceDeadline=0, diceResult=0;
let clockOffset=0, localTurnTimer=0;
let pendingMove=null, pollInFlight=false;
let presenceInFlight=false, noticeTimer=0;
let boardPerspective=null;
function myColor() {
 return room?localStorage.getItem('ludo-player:'+room.id):null;
}
function ownTurn(g) {
 return mode==='local'||(mode==='room'&&myColor()===String(g.players[g.turn]?.color));
}
function isRoomHost() {
 return !!room&&myColor()!==null&&myColor()===String(room.hostColor);
}
function forgetRoom(id) {
 for(const key of ['ludo:','ludo-player:','ludo-host:'])localStorage.removeItem(key+id);
 if(localStorage.getItem('ludo:lastRoom')===id)localStorage.removeItem('ludo:lastRoom');
}
function rememberRoom(id,token,color) {
 localStorage.setItem('ludo:'+id,token);
 localStorage.setItem('ludo-player:'+id,String(color));
 localStorage.setItem('ludo:lastRoom',id);
}
function loading(message) {
 const el=$('#appLoader');
 el.querySelector('span:last-child').textContent=message;
 el.hidden=false;
}
function loaded() {$('#appLoader').hidden=true;}
function connectionStatus(connected) {
 const el=$('#connectionBanner');
 el.hidden=connected||mode!=='room';
}
function setRoom(r) {
 if(room?.id===r.id && room.revision>r.revision)return;
 const started=room?.id===r.id&&r.round>room.round;
 if(pendingMove&&pendingMove.roomId===r.id&&r.revision>pendingMove.revision)pendingMove=null;
 room=r;clockOffset=Date.now()-r.serverNow;
 connectionStatus(true);
 if(started)queueMicrotask(sendPresence);
}
if(inviteCode && !/^[a-f0-9]{10}$/.test(inviteCode)) inviteCode='';
const credit='<p class="credit">Made by Vaageesh</p>';
function star(x,y,fill='#837454') {
 let pts=Array.from({length:10},(_,i)=>{let a=-Math.PI/2+i*Math.PI/5,r=i%2?1.25:2.9;return (x+Math.cos(a)*r)+','+(y+Math.sin(a)*r);}).join(' ');
 return '<polygon points="'+pts+'" fill="'+fill+'"/>';
}
function boardViewColor() {
 return mode==='local'||mode==='room'?boardPerspective:null;
}
function renderBoard() {
 let g=mode==='local'?local:mode==='room'?(pendingMove?.game||room?.game):null;
 const defs=palette.map((c,i)=>'<radialGradient id="p'+i+'" cx="32%" cy="24%" r="78%"><stop stop-color="#fff6db"/><stop offset=".24" stop-color="'+c+'"/><stop offset="1" stop-color="'+['#a8322b','#176445','#aa7012','#24578b'][i]+'"/></radialGradient>').join('');
 let s='<defs>'+defs+'<linearGradient id="paper" x2="1" y2="1"><stop stop-color="#fff7e5"/><stop offset="1" stop-color="#f3e3c4"/></linearGradient></defs><rect width="150" height="150" fill="url(#paper)"/>';
 const homes=[[0,0],[90,0],[90,90],[0,90]];
 homes.forEach(([x,y],i)=>{
  s+='<rect x="'+x+'" y="'+y+'" width="60" height="60" fill="'+palette[i]+'" stroke="#74634b" stroke-width=".42"/>';
  s+='<rect x="'+(x+8)+'" y="'+(y+8)+'" width="44" height="44" rx="2" fill="'+pale[i]+'" stroke="#76664d" stroke-width=".5"/>';
  for(const [cx,cy] of YARDS[i]) s+='<circle cx="'+(cx*10)+'" cy="'+(cy*10)+'" r="6.3" fill="#fff5dd" stroke="'+palette[i]+'" stroke-width=".8"/>';
 });
 const cells=new Map();
 TRACK.forEach(([x,y],i)=>cells.set(x+','+y,{x,y,fill:i%13===0?pale[Math.floor(i/13)]:'#fff5df',star:i%13===8}));
 LANES.forEach((lane,i)=>lane.forEach(([x,y])=>cells.set(x+','+y,{x,y,fill:pale[i]})));
 for(const c of cells.values()) {
  s+='<rect x="'+c.x*10+'" y="'+c.y*10+'" width="10" height="10" fill="'+c.fill+'" stroke="#837454" stroke-width=".48"/>';
  if(c.star) s+=star(c.x*10+5,c.y*10+5);
 }
 for(let i=0;i<4;i++) {let [x,y]=TRACK[i*13];s+=star(x*10+5,y*10+5,palette[i]);}
 const triangles=['60,60 90,60 75,75','90,60 90,90 75,75','90,90 60,90 75,75','60,90 60,60 75,75'];
 // The center points toward each player's home lane.
 [1,2,3,0].forEach((c,i)=>s+='<polygon points="'+triangles[i]+'" fill="'+palette[c]+'" stroke="#786448" stroke-width=".55"/>');
 let pieces=[];
 if(g) {
  g.players.forEach((p,pi)=>p.pieces.forEach((v,k)=>{
   const [x,y]=position(p.color,v,k);
   const myTurn=ownTurn(g);
   pieces.push({x:x*10,y:y*10,c:p.color,k,progress:v,active:!pendingMove&&myTurn&&g.phase==='move'&&pi===g.turn&&g.legal.includes(k),yard:v<0});
  }));
 } else YARDS.forEach((yard,c)=>yard.forEach(([x,y],k)=>pieces.push({x:x*10,y:y*10,c,k,progress:-1,yard:true})));
 const groups=new Map();
 const targets=[];
 pieces.forEach(p=>{const key=p.x+','+p.y; if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p);});
 for(const group of groups.values()) group.forEach((p,i)=>{
  const n=group.length, dx=n>1?((i%2)-.5)*3.8:0,dy=n>1?(Math.floor(i/2)-.5)*3.8:0;
  const scale=n>1?.53:p.yard?1.3:.91;
  targets.push({...p,x:p.x+dx,y:p.y+dy,scale});
  s+='<g data-token="'+p.c+'-'+p.k+'" transform="translate('+(p.x+dx)+' '+(p.y+dy)+') scale('+scale+')"'+(p.active?' class="piece-action" tabindex="0" role="button" aria-label="Move piece '+(p.k+1)+'" data-piece="'+p.k+'"':'')+'>';
  if(p.active) s+='<circle r="6.2" fill="transparent" pointer-events="all"/><circle r="5.2" fill="none" stroke="#fff" stroke-width="1.6"/><circle r="5.2" fill="none" stroke="#174f45" stroke-width=".65"/>';
  s+='<ellipse cy="2.3" rx="3.6" ry="1.6" fill="#4e3526" opacity=".28"/><circle cy=".7" r="3.55" fill="'+palette[p.c]+'" stroke="#604c38" stroke-width=".45"/><circle cy="-.7" r="3.05" fill="url(#p'+p.c+')" stroke="#604c38" stroke-width=".4"/></g>';
 });
 const viewColor=boardViewColor();
 const angle=[-90,180,90,0][viewColor]??0;
 board.innerHTML='<g transform="rotate('+angle+' 75 75)">'+s+'</g>';
 board.setAttribute('aria-label',viewColor===null?'Ludo game board':'Ludo board, '+COLORS[viewColor]+' home at bottom left');
 updateMotion(board,mode==='local'?'local-'+localGameId:mode==='room'&&room?.game?'room-'+room.id+'-'+room.round:'preview',targets);
 $('#boardStatus').textContent=g?(g.status!=='playing'?'Game complete':g.players[g.turn].name+'’s turn'):mode==='room'?'Room lobby':'Board ready';
 document.body.classList.toggle('playing',!!g);
 document.body.dataset.screen=g?'playing':mode;
}
function showError() {
 const el=$('#error');if(el){el.textContent=error;el.hidden=!error;}
}
function home() {
 clearTimeout(localTurnTimer);
 pendingMove=null;boardPerspective=null;
 mode='home';room=null;local=null;secret='';error='';inviteCode=''; if(source){source.close();source=null;}
 connectionStatus(true);
 history.replaceState({},'',pageQuery());
 render();
}
function canOfferApp(){return !window.LudoNative&&!window.webkit?.messageHandlers?.share&&/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);}
function openInviteInApp(){if(inviteCode)location.href='ludotogether://join?room='+inviteCode;}
function loginPanel() {
 panel.innerHTML='<div class="panel-kicker">'+icon('people')+' YOUR PROFILE</div><h2>'+(savedName?'Welcome back':'Your player name')+'</h2>'+
 (inviteCode&&canOfferApp()?'<button class="primary" id="openApp">Open in Ludo Together</button>':'')+
 '<p>Your name is saved on this device for the next game.</p><form id="profileForm">'+
 '<label class="field" for="profileName">Player name</label><input id="profileName" maxlength="24" autocomplete="given-name" placeholder="Enter your name" value="'+esc(savedName)+'" required>'+
 '<button class="primary" type="submit">Continue</button></form><p id="error" class="error" hidden></p>'+credit;
 if($('#openApp'))$('#openApp').onclick=openInviteInApp;
 if(savedName) {
  const cancel=document.createElement('button');cancel.className='quiet';cancel.textContent='Cancel';
  cancel.onclick=()=>{mode='home';error='';render();};panel.append(cancel);
 }
 $('#profileForm').onsubmit=e=>{
  e.preventDefault();
  const name=$('#profileName').value.trim();
  if(!name){error='Please enter your name.';showError();return;}
  savedName=name;localStorage.setItem('ludo:name',name);error='';mode='home';render();
  if(autoJoin&&inviteCode){autoJoin=false;joinRoom(inviteCode);}
 };
 showError();
}
function homePanel(){
 panel.innerHTML='<div class="panel-kicker">'+icon('people')+' ONLINE PLAY</div><h2>'+(inviteCode?'Join your family':'Start a game')+'</h2><p>Playing as <strong>'+esc(savedName)+'</strong> <button class="text-button" id="editName" type="button">Change name</button></p><p>'+(inviteCode?'Join the shared room.':'Create a room and invite your family, or join a game with a room code.')+'</p>'+
 '<form id="homeForm">'+
 (inviteCode? (canOfferApp()?'<button class="primary" type="button" id="openApp">Open in Ludo Together</button><button class="secondary" type="submit">Join in browser</button>':'<button class="primary" type="submit">'+icon('link')+' Join room</button>')+
 '<button class="quiet" type="button" id="clearInvite">Back to home</button>':
 '<button class="primary" type="submit">'+icon('people')+' Create room</button><div class="divider">OR JOIN A ROOM</div><label class="field" for="code" style="margin-top:9px">Room code</label><input id="code" placeholder="Enter room code or link" autocomplete="off"><button class="secondary" id="join" type="button">'+icon('link')+' Join room</button><button class="quiet" id="localBtn" type="button">Play on this device →</button>')+
 '<p id="error" class="error" hidden></p></form>'+credit;
 $('#homeForm').onsubmit=e=>{e.preventDefault();inviteCode?joinRoom(inviteCode):createRoom();};
 $('#editName').onclick=()=>{mode='login';render();};
 if($('#join')) $('#join').onclick=()=>{
  const raw=$('#code').value.trim();
  let code=raw;
  try{code=new URL(raw).searchParams.get('room')||raw;}catch{}
  if(!/^[a-f0-9]{10}$/i.test(code)){error='Enter a valid room code or invite link.';showError();return;}
  joinRoom(code.toLowerCase());
 };
 if($('#localBtn')) $('#localBtn').onclick=()=>{mode='setup';error='';render();};
 if($('#clearInvite')) $('#clearInvite').onclick=()=>{inviteCode='';home();};
 if($('#openApp')) $('#openApp').onclick=openInviteInApp;
 showError();
}
async function request(path,data) {
 const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),10000);
 try {
  const options=data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{};
  const res=await fetch(api+'/api'+path,{...options,signal:controller.signal,cache:'no-store'});
  const out=await res.json();
  if(!res.ok){const error=Error(out.error||'Could not connect.');error.status=res.status;throw error;}
  return out;
 } catch(e) {
  if(e.name==='AbortError')throw Error('The connection took too long. Please try again.');
  throw e;
 } finally {clearTimeout(timeout);}
}
async function run(fn) {
 if(busy)return;busy=true;error='';
 const timer=setTimeout(()=>loading('Please wait…'),250);
 try{await fn();}catch(e){error=e.message==='Failed to fetch'?'Cannot connect. Check your internet and try again.':e.message;showError();}
 finally{clearTimeout(timer);loaded();busy=false;}
}
function createRoom(){run(async()=>{
 const out=await request('/rooms',{name:savedName}); enter(out);
});}
function joinRoom(code){return run(async()=>{
 const stored=localStorage.getItem('ludo:'+code);
 if(stored){
  try{await restoreRoom(code,stored);return;}
  catch(e){if(e.status===404||e.status===410)forgetRoom(code);else throw e;}
 }
 if(!savedName)throw Error('Please enter your name.');
 const out=await request('/rooms/'+code+'/join',{name:savedName});enter(out);
});}
function enter(out) {
 setRoom(out.room);secret=out.secret;mode='room';error='';inviteCode='';
 const seat=out.color;
 boardPerspective=seat;
 rememberRoom(room.id,secret,seat);
 if(seat===0)localStorage.setItem('ludo-host:'+room.id,'yes');
 history.replaceState({},'',pageQuery(room.id));
 connect();render();
}
async function restoreRoom(id,token) {
 const out=await request('/rooms/'+id+'/presence',{secret:token,restore:true});
 secret=token;mode='room';inviteCode='';boardPerspective=out.color;setRoom(out.room);
 rememberRoom(id,token,out.color);
 if(!savedName) {
  savedName=out.room.players.find(p=>p.color===out.color)?.name||'';
  if(savedName)localStorage.setItem('ludo:name',savedName);
 }
 history.replaceState({},'',pageQuery(id));
 connect();render();
}
function connect(){
 if(source)source.close();
 source=new EventSource(api+'/api/rooms/'+room.id+'/events');
 source.onmessage=e=>{const r=JSON.parse(e.data);const changed=room?.id!==r.id||room.revision!==r.revision;setRoom(r);if(changed&&room===r)render();};
 source.onerror=()=>{const el=$('#connection');if(el)el.textContent='Reconnecting to the room…';connectionStatus(false);pollRoom();};
 source.onopen=()=>{const el=$('#connection');if(el)el.textContent='Connected to room';connectionStatus(true);};
 sendPresence();
}
async function sendPresence() {
 if(mode!=='room'||!room||!secret||presenceInFlight||document.hidden)return;
 const id=room.id, currentSecret=secret;
 const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),4000);
 presenceInFlight=true;
 try {
  const response=await fetch(api+'/api/rooms/'+id+'/presence',{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret:currentSecret}),cache:'no-store',signal:controller.signal
  });
  if(response.ok&&mode==='room'&&room?.id===id&&secret===currentSecret) {
   const data=await response.json();
   connectionStatus(true);
   if(Number.isInteger(data.color)&&myColor()!==String(data.color)) {
    localStorage.setItem('ludo-player:'+id,String(data.color));
    boardPerspective=data.color;render();
   }
  }
  if((response.status===410||response.status===404)&&mode==='room'&&room?.id===id&&secret===currentSecret) {
   forgetRoom(id);home();error='You have left the room or disconnected for too long.';showError();
  }
 } catch {if(mode==='room'&&room?.id===id)connectionStatus(false);} finally {clearTimeout(timeout);presenceInFlight=false;}
}
function leaveRoom() {
 if(mode!=='room'||!room){home();return;}
 const id=room.id, currentSecret=secret;
 fetch(api+'/api/rooms/'+id+'/action',{
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({secret:currentSecret,action:'leave'}),keepalive:true
 }).catch(()=>{});
 forgetRoom(id);home();
}
function departureNotice() {
 if(!room?.notice||Date.now()-clockOffset-room.notice.at>=12000)return '';
 return '<p class="notice" id="departureNotice" role="status">'+esc(room.notice.text)+'</p>';
}
function hideOldNotice() {
 clearTimeout(noticeTimer);
 const el=$('#departureNotice');
 if(el&&room?.notice)noticeTimer=setTimeout(()=>el.remove(),Math.max(0,12000-(Date.now()-clockOffset-room.notice.at)));
}
async function pollRoom() {
 if(mode!=='room'||!room||pollInFlight||document.hidden)return;
 const id=room.id, controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),4000);
 pollInFlight=true;
 try {
  const response=await fetch(api+'/api/rooms/'+id,{cache:'no-store',signal:controller.signal});
  if(!response.ok)return;
  const {room:r}=await response.json();
  if(mode!=='room'||room?.id!==id||r.revision<room.revision)return;
  connectionStatus(true);
  const changed=r.revision>room.revision;
  setRoom(r);
  if(changed)render();
 } catch {if(mode==='room'&&room?.id===id)connectionStatus(false);} finally {clearTimeout(timeout);pollInFlight=false;}
}
function inviteUrl(){
 const base=(window.LUDO_SERVER||location.origin).replace(/\/$/,'');
 return base+'/?room='+room.id;
}
async function share(){
 const url=inviteUrl();
 try {
  if(window.LudoNative?.share){window.LudoNative.share(url);return;}
  if(window.webkit?.messageHandlers?.share){window.webkit.messageHandlers.share.postMessage(url);return;}
  if(navigator.share){await navigator.share({title:'Ludo Together',text:'Join our Ludo game!',url});return;}
  if(navigator.clipboard){await navigator.clipboard.writeText(url);$('#shareBtn').textContent='Link copied ✓';return;}
 }catch(e){if(e.name==='AbortError')return;}
 const input=$('#inviteLink');
 if(input){input.focus();input.select();$('#shareBtn').textContent='Select and copy link';}
 else window.prompt('Copy this invitation',url);
}
function roomPanel(){
 if(room.game){gamePanel(room.game);return;}
 // The host is identified by the session role saved when entering.
 const isHost=isRoomHost();
 panel.innerHTML='<div class="panel-kicker">'+icon('people')+' ROOM LOBBY</div><h2>Gather the family</h2><p>Share this link. When everyone has joined, the host can start.</p>'+
 '<label class="field" for="inviteLink">Invite link</label><div class="invite"><input id="inviteLink" readonly value="'+esc(inviteUrl())+'"><button class="secondary" id="shareBtn">Share</button></div>'+
 '<p>Room code: <strong>'+esc(room.id)+'</strong></p>'+departureNotice()+'<ul class="roster">'+room.players.map(p=>'<li><span class="swatch" style="background:'+palette[p.color]+'"></span>'+esc(p.name)+(p.color===room.hostColor?' · Host':'')+'</li>').join('')+'</ul>'+
 (isHost?'<button class="primary" id="start" '+(room.players.length<2?'disabled':'')+'>Start game</button>':'<p class="notice">Waiting for the host to start.</p>')+
 '<p id="connection">Connected to room</p><button class="quiet" id="leave">Leave room</button><p id="error" class="error" hidden></p>'+credit;
 $('#shareBtn').onclick=share;
 if($('#start'))$('#start').onclick=()=>action('start');
 $('#leave').onclick=leaveRoom;showError();
}
async function action(a,piece){
 if(mode==='local'){
  try{
   if(expireLocalTurn())return;
   if(a==='roll')roll(local,pickWeighted(localWeights,uniformDraw));
   if(a==='move')move(local,piece);
   error='';render();
  }catch(e){error=e.message;showError();}
  return;
 }
 if(busy||!room)return;
 const roomId=room.id;
 if(a==='move'&&room.game) {
  try {
   const game=JSON.parse(JSON.stringify(room.game));
   move(game,piece);
   pendingMove={game,roomId:room.id,revision:room.revision};
   renderBoard();
  } catch(e){error=e.message;showError();return;}
 }
 await run(async()=>{
  try {
   const out=await request('/rooms/'+roomId+'/action',{secret,action:a,piece});
   if(mode!=='room'||room?.id!==roomId)return;
   setRoom(out.room);render();
  } finally {
   if(pendingMove?.roomId===roomId){pendingMove=null;render();}
  }
 });
}
function dieFace(n){
 const dots={1:[[12,12]],2:[[6,6],[18,18]],3:[[6,6],[12,12],[18,18]],4:[[6,6],[18,6],[6,18],[18,18]],5:[[6,6],[18,6],[12,12],[6,18],[18,18]],6:[[6,5],[18,5],[6,12],[18,12],[6,19],[18,19]]};
 return '<svg viewBox="0 0 24 24" aria-label="Die: '+(n||'ready')+'">'+(dots[n||1]).map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="2.2" fill="currentColor"/>').join('')+'</svg>';
}
function die(n, timed){
 const face='<div class="die">'+dieFace(n)+'</div>';
 if(!timed)return face;
 return '<div class="die-clock"><div class="die-ring"><svg viewBox="0 0 100 100" aria-hidden="true">'+
  '<circle class="ring-track" cx="50" cy="50" r="46"/><circle class="ring-progress" cx="50" cy="50" r="46" pathLength="100"/></svg>'+
  face+'</div><div class="clock-label" aria-live="off"><span id="secondsLeft">20</span> seconds left</div></div>';
}
function animateDie(g) {
 const key=(mode==='local'?'local-'+localGameId:'room-'+room.id)+'-'+(g.rollCount||0);
 if(key===lastRollKey)return;
 lastRollKey=key;
 clearInterval(diceTimer);
 if(!g.rollCount||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 diceResult=g.die;diceDeadline=performance.now()+650;
 let face=0;
 const update=()=>{
  const el=$('.die');
  if(!el||performance.now()>=diceDeadline) {
   clearInterval(diceTimer);
   if(el){el.classList.remove('rolling');el.innerHTML=dieFace(diceResult);}
   return;
  }
  el.classList.add('rolling');
  el.innerHTML=dieFace([3,6,2,5,1,4][face++%6]);
 };
 update();diceTimer=setInterval(update,75);
}
function currentDeadline() {
 const game=mode==='local'?local:room?.game;
 if(!game||game.status!=='playing')return null;
 return mode==='local'?game.deadline:game.deadline+clockOffset;
}
function expireLocalTurn() {
 if(mode!=='local'||local?.status!=='playing'||Date.now()<local.deadline)return false;
 skipTurn(local);render();return true;
}
function syncTurnClock() {
 clearTimeout(localTurnTimer);
 if(mode==='local'&&local?.status==='playing') {
  const delay=local.deadline-Date.now();
  localTurnTimer=setTimeout(()=>{
   if(!expireLocalTurn())syncTurnClock();
  },Math.max(1,delay));
 }
 updateClock();
}
function updateClock() {
 const game=mode==='local'?local:room?.game;
 const deadline=currentDeadline(), ring=$('.ring-progress'), label=$('#secondsLeft');
 if(!game||game.status!=='playing'||deadline===null||!ring||!label)return;
 const remaining=Math.max(0,deadline-Date.now());
 ring.style.strokeDashoffset=String(100*(1-Math.min(1,remaining/TURN_MS)));
 ring.classList.toggle('urgent',remaining<=5000);
 label.textContent=String(Math.ceil(remaining/1000));
}
function gamePanel(g){
 const current=g.players[g.turn], own=ownTurn(g);
 const finished=g.status!=='playing', ended=g.status==='ended';
 panel.innerHTML='<div class="panel-kicker">'+icon('dice')+' '+(mode==='local'?'PASS & PLAY':'ONLINE GAME')+'</div>'+
 '<h2 class="turn">'+(ended?'Game ended':finished?esc(g.players[g.winner].name)+' wins!':esc(current.name)+'’s turn')+'</h2>'+
 die(g.die,!finished)+'<p class="turn">'+(ended?'Too few players remain.':finished?'Well played!':g.phase==='move'?(own?'Tap a highlighted piece on the board.':'Waiting for a piece to move.'):own?'Roll the die to play.':'Waiting for the other player.')+'</p>'+
 (!finished&&g.phase==='roll'&&own?'<button class="primary" id="roll">Roll die</button>':'')+
 '<div class="turn-notices">'+(!finished?departureNotice():'')+'<p class="notice">'+esc(g.message)+'</p></div>'+(!(finished&&mode==='room')?'<ul class="roster">'+g.players.map((p,i)=>'<li><span class="swatch" style="background:'+palette[p.color]+'"></span>'+esc(p.name)+' · '+p.pieces.filter(v=>v===56).length+'/4 home'+(!finished&&i===g.turn?' · Turn':'')+'</li>').join('')+'</ul>':'')+
 (finished&&mode==='local'?'<button class="primary" id="again">Play again</button>':'')+
 (finished&&mode==='room'?'<div class="rematch-actions"><p>Ready for the next game</p><ul class="roster">'+room.players.map(p=>'<li><span class="swatch" style="background:'+palette[p.color]+'"></span>'+esc(p.name)+'</li>').join('')+'</ul>'+
 (isRoomHost()?'<button class="primary" id="rematch" '+(room.players.length<2?'disabled':'')+'>Play again</button>':'<p class="notice">Waiting for the host to start the next game.</p>')+
 '<button class="secondary" id="shareBtn">Invite players</button></div>':'')+
 '<div class="game-actions"><button class="quiet" id="readTurn">Read turn aloud</button><button class="quiet" id="showPlayers">Players</button><button class="quiet" id="leave">'+(mode==='room'?'Leave game':'Back to home')+'</button></div><p id="error" class="error" hidden></p>'+credit;
 if($('#roll'))$('#roll').onclick=()=>action('roll');
 $('#readTurn').onclick=()=>speak(ended?g.message:(finished?g.players[g.winner].name+' wins.':current.name+'’s turn. ')+(g.phase==='roll'?'Roll the die.':g.message));
 $('#showPlayers').onclick=()=>{
  $('#playersList').replaceChildren((finished&&mode==='room'?panel.querySelector('.rematch-actions .roster'):panel.querySelector('.roster')).cloneNode(true));
  $('#playersDialog').showModal();
 };
 $('#leave').onclick=leaveRoom;
 if($('#again'))$('#again').onclick=()=>{local=newGame(local.players);localGameId++;render();};
 if($('#rematch'))$('#rematch').onclick=()=>action('start');
 if($('#shareBtn'))$('#shareBtn').onclick=share;
 animateDie(g);
 showError();
}
function setupPanel(){
 panel.innerHTML='<div class="panel-kicker">'+icon('dice')+' PASS & PLAY</div><h2>Play on this device</h2><p>Take turns using the same phone or tablet.</p><form id="setupForm"><label class="field" for="count">Number of players</label><select id="count"><option>2</option><option>3</option><option>4</option></select><div id="names"></div><button class="primary" type="submit">Start game</button></form><button class="quiet" id="leave">Back to home</button>'+credit;
 const names=()=>{const prev=Array.from(panel.querySelectorAll('.playerName')).map(x=>x.value);
 $('#names').innerHTML=Array.from({length:Number($('#count').value)},(_,i)=>'<div class="player-field"><label class="field" for="pn'+i+'">Player '+(i+1)+'</label><input class="playerName" id="pn'+i+'" maxlength="24" value="'+esc(prev[i]??(i===0&&savedName?savedName:'Player '+(i+1)))+'" required></div>').join('');};
 names();$('#count').onchange=names;
 $('#setupForm').onsubmit=e=>{e.preventDefault();local=newGame(Array.from(panel.querySelectorAll('.playerName')).map(x=>({name:x.value.trim()||'Player'})));boardPerspective=local.players[0].color;localGameId++;mode='local';render();};
 $('#leave').onclick=home;
}
function developmentConsole() {
 if(!devConsoleEnabled)return;
 if(mode==='room'&&!isRoomHost())return;
 const context=mode==='room'?'room-'+room.id:'local';
 const weights=mode==='room'?room.devWeights:localWeights;
 if(context!==devContext||!devDraft) {
  devContext=context;devDraft=[...(weights||FAIR_WEIGHTS)];
 }
 const details=document.createElement('details');
 details.className='dev-console';details.open=devOpen;
 details.innerHTML='<summary>Development dice console</summary><p>Set the relative chance of each number. Changes apply when you save.</p>'+
  '<label class="field" for="forceDie">Quick preset</label><select id="forceDie"><option value="">Choose a preset</option><option value="fair">Equal chances</option>'+
  Array.from({length:6},(_,i)=>'<option value="'+(i+1)+'">Always roll '+(i+1)+'</option>').join('')+'</select>'+
  '<div class="weight-grid">'+Array.from({length:6},(_,i)=>'<label>Number '+(i+1)+'<input type="number" min="0" max="100" step="1" data-weight="'+i+'" value="'+devDraft[i]+'"><small data-chance="'+i+'"></small></label>').join('')+'</div>'+
  '<button class="secondary" id="saveWeights">Save chances</button><p id="devStatus" role="status"></p>'+credit;
 panel.append(details);
 details.addEventListener('toggle',()=>{if(details.isConnected)devOpen=details.open;});
 const inputs=Array.from(details.querySelectorAll('[data-weight]'));
 const save=details.querySelector('#saveWeights'), status=details.querySelector('#devStatus');
 function preview() {
  const total=devDraft.reduce((a,b)=>a+b,0), valid=validWeights(devDraft);
  details.querySelectorAll('[data-chance]').forEach((el,i)=>{el.textContent=valid?(devDraft[i]*100/total).toFixed(1)+'%':'—';});
  save.disabled=!valid;
 }
 inputs.forEach((input,i)=>input.oninput=()=>{devDraft[i]=input.value===''?NaN:Number(input.value);status.textContent='';preview();});
 details.querySelector('#forceDie').onchange=e=>{
  if(!e.target.value)return;
  devDraft=e.target.value==='fair'?[...FAIR_WEIGHTS]:Array.from({length:6},(_,i)=>i===Number(e.target.value)-1?1:0);
  inputs.forEach((input,i)=>input.value=devDraft[i]);status.textContent='';preview();
 };
 save.onclick=()=>{
  if(!validWeights(devDraft))return;
  const next=[...devDraft];
  if(mode!=='room'){localWeights=next;status.textContent='Chances saved for pass and play.';return;}
  run(async()=>{
   const out=await request('/rooms/'+room.id+'/action',{secret,action:'devWeights',weights:next});
   setRoom(out.room);render();
   const message=$('#devStatus');if(message)message.textContent='Chances saved for this room.';
  });
 };
 preview();
}
function render(){
 renderBoard();
 if(mode==='home')homePanel();
 else if(mode==='login')loginPanel();
 else if(mode==='reconnect')reconnectPanel();
 else if(mode==='setup')setupPanel();
 else if(mode==='room')roomPanel();
 else if(mode==='local')gamePanel(local);
 developmentConsole();
 syncTurnClock();
 hideOldNotice();
}
board.addEventListener('click',e=>{
 if(pendingMove)return;
 let el=e.target.closest('[data-piece]');
 if(e.detail!==0) {
  let nearest=null, distance=Infinity;
  for(const piece of board.querySelectorAll('[data-piece]')) {
   const matrix=piece.getScreenCTM();
   if(!matrix)continue;
   const d=Math.hypot(e.clientX-matrix.e,e.clientY-matrix.f);
   if(d<distance){distance=d;nearest=piece;}
  }
  const radius=nearest?Math.max(20,nearest.getBoundingClientRect().width/2+4):0;
  el=distance<=radius?nearest:null;
 }
 if(el&&(mode==='local'||(room?.game&&ownTurn(room.game))))action('move',Number(el.dataset.piece));
});
board.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-piece]')){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));}});
$('#helpTop').onclick=()=>$('#helpDialog').showModal();
$('#closeHelp').onclick=$('#helpDone').onclick=()=>$('#helpDialog').close();
$('#closePlayers').onclick=()=>$('#playersDialog').close();
function speak(text){
 if('speechSynthesis' in window){
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
 }
}
$('#readHelp').onclick=()=>speak(Array.from($('#helpDialog').querySelectorAll('li')).map(x=>x.textContent).join(' '));
function reconnectPanel() {
 panel.innerHTML='<div class="panel-kicker">'+icon('link')+' SAVED GAME</div><h2>Restore your game</h2>'+
 '<p>Your seat is saved on this device. Connect to the game server to continue.</p>'+
 '<button class="primary" id="retryRestore">Try again</button><button class="quiet" id="skipRestore">Leave saved game</button>'+
 '<p id="error" class="error" hidden></p>'+credit;
 $('#retryRestore').onclick=()=>{loading('Restoring your game…');resume().finally(loaded);};
 $('#skipRestore').onclick=()=>{if(inviteCode)forgetRoom(inviteCode);home();mode=savedName?'home':'login';render();};
 showError();
}
async function resume() {
 const id=inviteCode||localStorage.getItem('ludo:lastRoom')||'';
 const stored=/^[a-f0-9]{10}$/.test(id)?localStorage.getItem('ludo:'+id):null;
 if(stored) {
  inviteCode=id;
  try {await restoreRoom(id,stored);return;}
  catch(e) {
   if(e.status===404||e.status===410) {
    forgetRoom(id);inviteCode='';error='Your previous seat has expired.';
    history.replaceState({},'',pageQuery());
   } else {
    mode='reconnect';error='Could not reach the game server yet.';render();return;
   }
  }
 }
 if(autoJoin&&inviteCode&&savedName) {
  autoJoin=false;mode='home';render();await joinRoom(inviteCode);return;
 }
 mode=savedName?'home':'login';render();
}
resume().finally(loaded);
if('serviceWorker' in navigator && location.protocol==='https:') {
 navigator.serviceWorker.register('/sw.js').catch(()=>{});
}
setInterval(updateClock,100);
setInterval(pollRoom,1000);
setInterval(sendPresence,4000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){syncTurnClock();pollRoom();sendPresence();}});
$('#retryConnection').onclick=()=>{pollRoom();sendPresence();};
