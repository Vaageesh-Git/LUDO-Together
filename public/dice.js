export const FAIR_WEIGHTS = Array(6).fill(1);
export function validWeights(weights) {
  return Array.isArray(weights) && weights.length===6 &&
    weights.every(n=>Number.isInteger(n)&&n>=0&&n<=100) &&
    weights.some(n=>n>0);
}
export function pickWeighted(weights,draw) {
  if(!validWeights(weights)) throw Error('Set at least one weight above zero.');
  let value=draw(weights.reduce((a,b)=>a+b,0));
  for(let i=0;i<6;i++) {
    if(value<weights[i]) return i+1;
    value-=weights[i];
  }
  throw Error('Invalid dice draw.');
}
export function uniformDraw(limit) {
  const range=0x100000000;
  const ceiling=range-range%limit;
  const buffer=new Uint32Array(1);
  do { crypto.getRandomValues(buffer); } while(buffer[0]>=ceiling);
  return buffer[0]%limit;
}
