import {WebSocket} from 'ws';
import assert from 'node:assert/strict';
const base=process.env.BASE_URL||'http://localhost:3000',second=process.env.SECOND_URL;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// The server samples its clock between the client send and receive times.
async function offsetBounds(url){
 let low=-Infinity,high=Infinity;
 for(let i=0;i<6;i++){
 const a=Date.now(),{now}=await fetch(url+'/api/clock').then(r=>r.json()),b=Date.now();
 low=Math.max(low,a-now);high=Math.min(high,b-now);
 }
 assert.ok(low<=high,'Unstable clock offset');
 return {low,high};
}
const urls=[base,...(second?[second]:[])];const before=await Promise.all(urls.map(offsetBounds));
const snapshot=await fetch(base+'/api/matches/demo').then(r=>r.json());
const start=snapshot.seq, clients=[],latencies=[];
const open=async(url,since)=>{const c={url,ws:new WebSocket(url.replace(/^http/,'ws')+'/ws?matchId=demo&since='+since),balls:[],ready:false};clients.push(c);c.ws.on('message',raw=>{const e=JSON.parse(raw);if(e.type==='ready')c.ready=true;if(e.type==='ball'){c.balls.push(e.seq);latencies.push({seq:e.seq,ms:Date.now()-new Date(e.createdAt).getTime(),live:c.ready});}});await new Promise((r,j)=>{c.ws.once('open',r);c.ws.once('error',j)});return c;};
async function until(fn,ms=22000){const t=Date.now();while(!fn()){if(Date.now()-t>ms)throw Error('Timed out waiting for clients');await sleep(30)}}
try{
 const count=Number(process.env.CLIENTS||50);const all=await Promise.all(Array.from({length:count},(_,i)=>open(second&&i%2?second:base,start)));await until(()=>all.every(c=>c.ready));
 const boundary=(await fetch(base+'/api/matches/demo').then(r=>r.json())).seq;
 await until(()=>all.every(c=>c.balls.includes(boundary+3)));
 for(const c of all){assert.deepEqual(c.balls.slice(0,boundary+3-start),Array.from({length:boundary+3-start},(_,i)=>start+i+1));}
 const measured=latencies.filter(x=>x.live&&x.seq>boundary&&x.seq<=boundary+3).map(x=>x.ms).sort((a,b)=>a-b);
 assert.equal(measured.length,count*3);assert.ok(all.every(c=>c.ws.readyState===WebSocket.OPEN));
 const disconnected=all[0],last=disconnected.balls.at(-1);disconnected.ws.close();
 await until(()=>all[1].balls.includes(last+2));const re=await open(second||base,last);await until(()=>re.ready&&re.balls.includes(last+3));
 assert.deepEqual(re.balls.slice(0,3),[last+1,last+2,last+3]);
 const after=await Promise.all(urls.map(offsetBounds));
 const lower=Math.min(...[...before,...after].map(x=>x.low)),upper=Math.max(...[...before,...after].map(x=>x.high));
 const worstUpperMs=measured.at(-1)-lower;
 console.log('BENCHMARK '+JSON.stringify({split:urls.map(url=>all.filter(c=>c.url===url).length),clients:count,liveDeliveries:measured.length,offsetBoundsMs:[lower,upper],worstUpperMs,p95UpperMs:measured[Math.ceil(measured.length*.95)-1]-lower,replay:'passed'}));
 assert.ok(worstUpperMs>=0&&worstUpperMs<1000,'Cannot verify sub-second latency');
}finally{for(const c of clients)c.ws.close()}
