import {networkInterfaces} from 'node:os';
import {mkdir,writeFile} from 'node:fs/promises';
const interfaces=networkInterfaces();
const candidates=Object.entries(interfaces)
  .filter(([name])=>/^en[0-9]+$/.test(name))
  .sort(([a],[b])=>a.localeCompare(b))
  .flatMap(([,entries])=>entries||[])
  .filter(entry=>entry.family==='IPv4'&&!entry.internal);
let url;
try {
  url=new URL(process.argv[2]||('http://'+(candidates[0]?.address||'')+':3000'));
  if(url.protocol!=='http:'||!url.hostname||url.pathname!=='/'||url.search||url.hash||url.username||url.password)throw Error();
} catch {
  console.error('Could not select a Mac address. Run npm run android:local -- http://192.168.1.20:3000');
  process.exit(1);
}
const dir=new URL('../android/app/src/debug/res/values/',import.meta.url);
await mkdir(dir,{recursive:true});
const origin=url.origin.replace(/&/g,'&amp;');
await writeFile(new URL('strings.xml',dir),'<resources>\n    <string name="server_url" translatable="false">'+origin+'</string>\n</resources>\n');
console.log('Debug APK server address: '+url.origin);
