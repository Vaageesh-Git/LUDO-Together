import {readFile,writeFile} from 'node:fs/promises';
const value=process.argv[2];
let url;
try {url=new URL(value);} catch {console.error('Usage: npm run native:configure -- https://your-game.example');process.exit(1);}
if(url.protocol!=='https:'||url.pathname!=='/'||url.search||url.hash||url.username||url.password) {
  console.error('Provide an HTTPS origin without a path, query or credentials.');process.exit(1);
}
const origin=url.origin;
const xml=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const ios=new URL('../ios/LudoTogether/Info.plist',import.meta.url);
const android=new URL('../android/app/src/main/res/values/strings.xml',import.meta.url);
let a=await readFile(ios,'utf8'),b=await readFile(android,'utf8');
a=a.replace(/(<key>LudoServerURL<\/key><string>)[^<]*(<\/string>)/,'$1'+xml(origin)+'$2');
b=b.replace(/(<string name="server_url" translatable="false">)[^<]*(<\/string>)/,'$1'+xml(origin)+'$2');
await writeFile(ios,a);await writeFile(android,b);
console.log('Native apps now use '+origin);
