import {WebSocket} from 'ws';
import {setTimeout as wait} from 'node:timers/promises';
if(!global.gc||!process.env.BASE_URL?.startsWith('http://127.0.0.1:')||!process.env.DATABASE_URL?.includes('@127.0.0.1:'))throw Error('Use isolated harness');
await import('../server/index.js');
const url=process.env.BASE_URL;
for(let i=0;i<11;i++){
 const {seq}=await fetch(url+'/api/matches/demo').then(r=>r.json());
 await Promise.all(Array.from({length:25},()=>new Promise((resolve,reject)=>{
 const ws=new WebSocket(url.replace('http','ws')+'/ws?matchId=demo&since='+seq);
 const deadline=setTimeout(()=>reject(Error('timeout')),5000);
 ws.on('message',msg=>{if(JSON.parse(msg).type==='ready')ws.close()});
 ws.once('close',code=>{clearTimeout(deadline);resolve()});ws.once('error',reject);
 })));
 await wait(200);global.gc();
 const {heapUsed,rss}=process.memoryUsage();
 console.log('Memory sample',JSON.stringify({connections:(i+1)*25,heapUsed,rss}));
}
process.exit(0);
