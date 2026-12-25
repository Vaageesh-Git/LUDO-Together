import {COLORS,TRACK,LANES,YARDS,TURN_MS,position,newGame,roll,move,skipTurn} from './game.js';
import {FAIR_WEIGHTS,validWeights,pickWeighted,uniformDraw} from './dice.js';
import {updateMotion} from './motion.js';
const $=s=>document.querySelector(s);
const panel=$('#panel'), board=$('#board');
const palette=['#df554a','#369b70','#e4ae31','#4488c8'];
const pale=['#f9d4c5','#c4e6cf','#f9e3a0','#c9dff0'];
const api=location.origin;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=(name)=> {
 const paths={
  people:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1"/>',
  link:'<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2m3 6a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2"/>',
  dice:'<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8" cy="8" r="1"/><circle cx="16" cy="16" r="1"/><circle cx="12" cy="12" r="1"/>'
 };
 return '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[name]+'</svg>';
};
let mode='home', room=null, secret='', local=null, source=null, busy=false, error='', inviteCode=new URLSearchParams(location.search).get('room')||'', savedName='';
let localWeights=[...FAIR_WEIGHTS], devDraft=null, devContext='', devOpen=false;
let localGameId=0, lastRollKey='', diceTimer=0, diceDeadline=0, diceResult=0;
let clockOffset=0, localTurnTimer=0;
function setRoom(r) {
 if(room?.id===r.id && room.revision>r.revision)return;
 room=r;clockOffset=Date.now()-r.serverNow;
}
if(inviteCode && !/^[a-f0-9]{10}$/.test(inviteCode)) inviteCode='';
const credit='<p class="credit">Made by Vaageesh</p>';
function star(x,y,fill='#837454') {
 let pts=Array.from({length:10},(_,i)=>{let a=-Math.PI/2+i*Math.PI/5,r=i%2?1.25:2.9;return (x+Math.cos(a)*r)+','+(y+Math.sin(a)*r);}).join(' ');
 return '<polygon points="'+pts+'" fill="'+fill+'"/>';
}
function renderBoard() {
 let g=mode==='local'?local:room?.game;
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
   const myTurn=mode==='local'||sessionStorage.getItem('ludo-player:'+room?.id)===String(g.turn);
   pieces.push({x:x*10,y:y*10,c:p.color,k,progress:v,active:myTurn&&g.phase==='move'&&pi===g.turn&&g.legal.includes(k),yard:v<0});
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
  if(p.active) s+='<circle r="5.2" fill="none" stroke="#fff" stroke-width="1.6"/><circle r="5.2" fill="none" stroke="#174f45" stroke-width=".65"/>';
  s+='<ellipse cy="2.3" rx="3.6" ry="1.6" fill="#4e3526" opacity=".28"/><circle cy=".7" r="3.55" fill="'+palette[p.c]+'" stroke="#604c38" stroke-width=".45"/><circle cy="-.7" r="3.05" fill="url(#p'+p.c+')" stroke="#604c38" stroke-width=".4"/></g>';
 });
 board.innerHTML=s;
 updateMotion(board,mode==='local'?'local-'+localGameId:mode==='room'&&room?.game?'room-'+room.id:'preview',targets);
 $('#boardStatus').textContent=g?(g.status==='finished'?'Game complete':g.players[g.turn].name+'’s turn'):mode==='room'?'Room lobby':'Board ready';
 document.body.classList.toggle('playing',!!g);
}
function showError() {
 const el=$('#error');if(el){el.textContent=error;el.hidden=!error;}
}
function home() {
 clearTimeout(localTurnTimer);
 mode='home';room=null;local=null;secret='';error=''; if(source){source.close();source=null;}
 history.replaceState({},'',location.pathname);
 render();
}
function homePanel(){
 panel.innerHTML='<div class="panel-kicker">'+icon('people')+' ONLINE PLAY</div><h2>'+(inviteCode?'Join your family':'Start a game')+'</h2><p>'+(inviteCode?'Enter your name to join the shared room.':'Create a room and invite your family, or join a game with a room code.')+'</p>'+
 '<form id="homeForm"><label class="field" for="name">Your name</label><input id="name" maxlength="24" autocomplete="given-name" placeholder="Enter your name" value="'+esc(savedName)+'" required>'+
 (inviteCode?'<button class="primary" type="submit">'+icon('link')+' Join room</button><button class="quiet" type="button" id="clearInvite">Back to home</button>':
 '<button class="primary" type="submit">'+icon('people')+' Create room</button><div class="divider">OR JOIN A ROOM</div><label class="field" for="code" style="margin-top:9px">Room code</label><input id="code" placeholder="Enter room code or link" autocomplete="off"><button class="secondary" id="join" type="button">'+icon('link')+' Join room</button><button class="quiet" id="localBtn" type="button">Play on this device →</button>')+
 '<p id="error" class="error" hidden></p></form>'+credit;
 $('#homeForm').onsubmit=e=>{e.preventDefault();inviteCode?joinRoom(inviteCode):createRoom();};
 if($('#join')) $('#join').onclick=()=>{
  if(!$('#name').reportValidity())return;
  const raw=$('#code').value.trim();
  let code=raw;
  try{code=new URL(raw).searchParams.get('room')||raw;}catch{}
  if(!/^[a-f0-9]{10}$/i.test(code)){error='Enter a valid room code or invite link.';showError();return;}
  joinRoom(code.toLowerCase());
 };
 if($('#localBtn')) $('#localBtn').onclick=()=>{savedName=$('#name').value.trim();mode='setup';error='';render();};
 if($('#clearInvite')) $('#clearInvite').onclick=()=>{inviteCode='';home();};
 showError();
}
async function request(path,data) {
 const res=await fetch(api+'/api'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{});
 const out=await res.json();if(!res.ok)throw Error(out.error||'Could not connect.');return out;
}
async function run(fn) {
 if(busy)return;busy=true;error='';
 try{await fn();}catch(e){error=e.message==='Failed to fetch'?'Cannot connect. Check your internet and try again.':e.message;showError();}
 finally{busy=false;}
}
function createRoom(){run(async()=>{
 savedName=$('#name').value.trim();
 const out=await request('/rooms',{name:savedName}); enter(out);
});}
function joinRoom(code){run(async()=>{
 const stored=sessionStorage.getItem('ludo:'+code);
 if(stored){
  const out=await request('/rooms/'+code);
  setRoom(out.room);secret=stored;mode='room';inviteCode='';
  history.replaceState({},'',location.pathname+'?room='+code);
  connect();render();return;
 }
 savedName=$('#name').value.trim();
 if(!savedName)throw Error('Please enter your name.');
 const out=await request('/rooms/'+code+'/join',{name:savedName});enter(out);
});}
function enter(out) {
 setRoom(out.room);secret=out.secret;mode='room';error='';inviteCode='';
 const seat=room.players.length-1;
 sessionStorage.setItem('ludo-player:'+room.id,String(seat));
 if(seat===0)sessionStorage.setItem('ludo-host:'+room.id,'yes');
 sessionStorage.setItem('ludo:'+room.id,secret);
 history.replaceState({},'',location.pathname+'?room='+room.id);
 connect();render();
}
function connect(){
 if(source)source.close();
 source=new EventSource(api+'/api/rooms/'+room.id+'/events');
 source.onmessage=e=>{const r=JSON.parse(e.data);const changed=room?.id!==r.id||room.revision!==r.revision;setRoom(r);if(changed&&room===r)render();};
 source.onerror=()=>{const el=$('#connection');if(el)el.textContent='Reconnecting to the room…';};
 source.onopen=()=>{const el=$('#connection');if(el)el.textContent='Connected to room';};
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
 const input=$('#inviteLink');input.focus();input.select();$('#shareBtn').textContent='Select and copy link';
}
function roomPanel(){
 if(room.game){gamePanel(room.game);return;}
 // The host is identified by the session role saved when entering.
 const isHost=sessionStorage.getItem('ludo-host:'+room.id)==='yes';
 panel.innerHTML='<div class="panel-kicker">'+icon('people')+' ROOM LOBBY</div><h2>Gather the family</h2><p>Share this link. When everyone has joined, the host can start.</p>'+
 '<label class="field" for="inviteLink">Invite link</label><div class="invite"><input id="inviteLink" readonly value="'+esc(inviteUrl())+'"><button class="secondary" id="shareBtn">Share</button></div>'+
 '<p>Room code: <strong>'+esc(room.id)+'</strong></p><ul class="roster">'+room.players.map((p,i)=>'<li><span class="swatch" style="background:'+palette[i]+'"></span>'+esc(p.name)+(i===0?' · Host':'')+'</li>').join('')+'</ul>'+
 (isHost?'<button class="primary" id="start" '+(room.players.length<2?'disabled':'')+'>Start game</button>':'<p class="notice">Waiting for the host to start.</p>')+
 '<p id="connection">Connected to room</p><button class="quiet" id="leave">Leave view</button><p id="error" class="error" hidden></p>'+credit;
 $('#shareBtn').onclick=share;
 if($('#start'))$('#start').onclick=()=>action('start');
 $('#leave').onclick=home;showError();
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
 run(async()=>{const out=await request('/rooms/'+room.id+'/action',{secret,action:a,piece});setRoom(out.room);render();});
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
 const current=g.players[g.turn], own=mode==='local'||sessionStorage.getItem('ludo-player:'+room.id)===String(g.turn);
 const finished=g.status==='finished';
 panel.innerHTML='<div class="panel-kicker">'+icon('dice')+' '+(mode==='local'?'PASS & PLAY':'ONLINE GAME')+'</div>'+
 '<h2 class="turn">'+(finished?esc(g.players[g.winner].name)+' wins!':esc(current.name)+'’s turn')+'</h2>'+
 die(g.die,!finished)+'<p class="turn">'+(finished?'Well played!':g.phase==='move'?(own?'Tap a highlighted piece.':'Waiting for a piece to move.'):own?'Roll the die to play.':'Waiting for the other player.')+'</p>'+
 (!finished&&g.phase==='roll'&&own?'<button class="primary" id="roll">Roll die</button>':'')+
 (!finished&&g.phase==='move'&&own?'<div class="piece-buttons">'+g.legal.map(k=>'<button class="secondary" data-move="'+k+'">Move piece '+(k+1)+'</button>').join('')+'</div>':'')+
 '<p class="notice">'+esc(g.message)+'</p><button class="quiet" id="readTurn">Read turn aloud</button><ul class="roster">'+g.players.map((p,i)=>'<li><span class="swatch" style="background:'+palette[p.color]+'"></span>'+esc(p.name)+' · '+p.pieces.filter(v=>v===56).length+'/4 home'+(!finished&&i===g.turn?' · Turn':'')+'</li>').join('')+'</ul>'+
 (finished&&mode==='local'?'<button class="primary" id="again">Play again</button>':'')+
 '<button class="quiet" id="leave">Back to home</button><p id="error" class="error" hidden></p>'+credit;
 if($('#roll'))$('#roll').onclick=()=>action('roll');
 $('#readTurn').onclick=()=>speak((finished?g.players[g.winner].name+' wins.':current.name+'’s turn. ')+(g.phase==='roll'?'Roll the die.':g.message));
 panel.querySelectorAll('[data-move]').forEach(b=>b.onclick=()=>action('move',Number(b.dataset.move)));
 $('#leave').onclick=home;
 if($('#again'))$('#again').onclick=()=>{local=newGame(local.players);localGameId++;render();};
 animateDie(g);
 showError();
}
function setupPanel(){
 panel.innerHTML='<div class="panel-kicker">'+icon('dice')+' PASS & PLAY</div><h2>Play on this device</h2><p>Take turns using the same phone or tablet.</p><form id="setupForm"><label class="field" for="count">Number of players</label><select id="count"><option>2</option><option>3</option><option>4</option></select><div id="names"></div><button class="primary" type="submit">Start game</button></form><button class="quiet" id="leave">Back to home</button>'+credit;
 const names=()=>{const prev=Array.from(panel.querySelectorAll('.playerName')).map(x=>x.value);
 $('#names').innerHTML=Array.from({length:Number($('#count').value)},(_,i)=>'<label class="field" for="pn'+i+'">Player '+(i+1)+'</label><input class="playerName" id="pn'+i+'" maxlength="24" value="'+esc(prev[i]??(i===0&&savedName?savedName:'Player '+(i+1)))+'" required>').join('');};
 names();$('#count').onchange=names;
 $('#setupForm').onsubmit=e=>{e.preventDefault();local=newGame(Array.from(panel.querySelectorAll('.playerName')).map(x=>({name:x.value.trim()||'Player'})));localGameId++;mode='local';render();};
 $('#leave').onclick=home;
}
function developmentConsole() {
 if(!window.LUDO_DEV)return;
 if(mode==='room'&&sessionStorage.getItem('ludo-host:'+room.id)!=='yes')return;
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
 else if(mode==='setup')setupPanel();
 else if(mode==='room')roomPanel();
 else if(mode==='local')gamePanel(local);
 developmentConsole();
 syncTurnClock();
}
board.addEventListener('click',e=>{const el=e.target.closest('[data-piece]');if(el&&(mode==='local'||(room?.game&&sessionStorage.getItem('ludo-player:'+room.id)===String(room.game.turn))))action('move',Number(el.dataset.piece));});
board.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-piece]')){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));}});
$('#helpTop').onclick=()=>$('#helpDialog').showModal();
$('#closeHelp').onclick=$('#helpDone').onclick=()=>$('#helpDialog').close();
function speak(text){
 if('speechSynthesis' in window){
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
 }
}
$('#readHelp').onclick=()=>speak(Array.from($('#helpDialog').querySelectorAll('li')).map(x=>x.textContent).join(' '));
async function resume(){
 if(!inviteCode){render();return;}
 const stored=sessionStorage.getItem('ludo:'+inviteCode);
 if(!stored){render();return;}
 try{const out=await request('/rooms/'+inviteCode);setRoom(out.room);secret=stored;mode='room';inviteCode='';connect();render();}
 catch{sessionStorage.removeItem('ludo:'+inviteCode);render();}
}
resume();
if('serviceWorker' in navigator && location.protocol==='https:') {
 navigator.serviceWorker.register('/sw.js').catch(()=>{});
}
setInterval(updateClock,100);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncTurnClock();});
