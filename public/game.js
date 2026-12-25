export const COLORS = ['red','green','yellow','blue'];
export const TURN_MS = 20000;
function setDeadline(game) {
  game.deadline=Date.now()+TURN_MS;
}
export const TRACK = [
  [1,6],[2,6],[3,6],[4,6],[5,6],
  [6,5],[6,4],[6,3],[6,2],[6,1],[6,0],[7,0],[8,0],
  [8,1],[8,2],[8,3],[8,4],[8,5],
  [9,6],[10,6],[11,6],[12,6],[13,6],[14,6],[14,7],[14,8],
  [13,8],[12,8],[11,8],[10,8],[9,8],
  [8,9],[8,10],[8,11],[8,12],[8,13],[8,14],[7,14],[6,14],
  [6,13],[6,12],[6,11],[6,10],[6,9],
  [5,8],[4,8],[3,8],[2,8],[1,8],[0,8],[0,7],[0,6]
];
export const LANES = [
  [[1,7],[2,7],[3,7],[4,7],[5,7],[6,7]],
  [[7,1],[7,2],[7,3],[7,4],[7,5],[7,6]],
  [[13,7],[12,7],[11,7],[10,7],[9,7],[8,7]],
  [[7,13],[7,12],[7,11],[7,10],[7,9],[7,8]]
];
export const YARDS = [
  [[1.8,1.8],[4.2,1.8],[1.8,4.2],[4.2,4.2]],
  [[10.8,1.8],[13.2,1.8],[10.8,4.2],[13.2,4.2]],
  [[10.8,10.8],[13.2,10.8],[10.8,13.2],[13.2,13.2]],
  [[1.8,10.8],[4.2,10.8],[1.8,13.2],[4.2,13.2]]
];
export function position(color, progress, piece) {
  if (progress < 0) return YARDS[color][piece];
  if (progress >= 51) return LANES[color][progress-51].map(v=>v+0.5);
  return TRACK[(color*13+progress)%52].map(v=>v+0.5);
}
export function newGame(players) {
  const seats=[0,2,1,3];
  return {players:players.map((p,i)=>({name:p.name,color:p.color??seats[i],pieces:[-1,-1,-1,-1]})),
    turn:0, phase:'roll', die:null, rollCount:0, legal:[], status:'playing', message:'Roll the die to begin.', winner:null, deadline:Date.now()+TURN_MS};
}
export function removePlayer(game,color) {
  if(!game||game.status!=='playing')return;
  const index=game.players.findIndex(p=>p.color===color);
  if(index<0)return;
  const name=game.players[index].name, wasTurn=index===game.turn;
  game.players.splice(index,1);
  if(game.players.length<2) {
    game.status='ended';game.phase='finished';game.turn=0;
    game.legal=[];game.deadline=null;game.winner=null;
    game.message=name+' left. The game ended because only one player remains.';
    return;
  }
  if(wasTurn) {
    game.turn=index%game.players.length;game.phase='roll';game.legal=[];game.die=null;
    game.message=name+' left. '+game.players[game.turn].name+' can roll now.';
    setDeadline(game);
  } else if(index<game.turn)game.turn--;
}
export function legalMoves(game, die) {
  return game.players[game.turn].pieces.flatMap((p,i)=> (p === -1 ? die === 6 : p+die<=56) ? [i] : []);
}
function next(game) {
  game.turn=(game.turn+1)%game.players.length;
  game.phase='roll'; game.legal=[];
  setDeadline(game);
}
export function skipTurn(game) {
  if(game.status!=='playing')return;
  const name=game.players[game.turn].name;
  next(game);
  game.message=name+' ran out of time. Turn skipped.';
}
export function roll(game, die) {
  if(game.status!=='playing'||game.phase!=='roll'||!Number.isInteger(die)||die<1||die>6) throw Error('Cannot roll now.');
  game.die=die; game.rollCount++; game.legal=legalMoves(game,die);
  if(!game.legal.length) {
    game.message=game.players[game.turn].name+' rolled '+die+' and has no move.';
    next(game);
  } else {
    game.phase='move';
    setDeadline(game);
    game.message=game.players[game.turn].name+' rolled '+die+'. Choose a highlighted piece.';
  }
}
export function move(game, piece) {
  if(game.status!=='playing'||game.phase!=='move'||!game.legal.includes(piece)) throw Error('Choose a highlighted piece.');
  const player=game.players[game.turn], old=player.pieces[piece];
  const p=old===-1?0:old+game.die;
  player.pieces[piece]=p;
  let captured=false;
  if(p<51) {
    const square=(player.color*13+p)%52;
    if(square%13!==0 && square%13!==8) {
      for(const other of game.players) if(other!==player) {
        other.pieces=other.pieces.map(q=>{
          if(q>=0&&q<51&&(other.color*13+q)%52===square) {captured=true;return -1;} return q;
        });
      }
    }
  }
  if(player.pieces.every(q=>q===56)) {
    game.status='finished'; game.winner=game.turn; game.phase='finished';
    game.message=player.name+' wins!'; game.legal=[]; game.deadline=null; return;
  }
  const bonus=game.die===6||captured||p===56;
  game.message=captured?player.name+' sent a piece home.':p===56?player.name+' reached home.':player.name+' moved a piece.';
  if(!bonus) next(game);
  else {game.phase='roll';game.legal=[];game.message+=' Roll again!';setDeadline(game);}
}
