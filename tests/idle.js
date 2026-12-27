import {WebSocket} from 'ws';
import {setTimeout as pause} from 'node:timers/promises';
import assert from 'node:assert/strict';
const base=process.env.BASE_URL;
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const state=async()=> (await fetch(base+'/api/diagnostics')).json();
const initial=await state();
assert.match(initial.simulator,/Paused/);
const ws=new WebSocket((process.env.SECOND_URL||base).replace('http:','ws:')+'/ws?matchId=demo&since='+initial.seq);
const seq=[];
ws.on('message',raw=>{const e=JSON.parse(raw);if(e.type==='ball')seq.push(e.seq)});
try{
 for(let i=0;seq.length<2&&i<100;i++)await pause(100);
 assert.deepEqual(seq.slice(0,2),[initial.seq+1,initial.seq+2]);
}finally{ws.close()}
await pause(14500);
const idle=await state();
assert.match(idle.simulator,/Paused/);
assert.equal(idle.queue,0);
for(let i=0;i<4;i++){await fetch(base+'/api/health');await pause(1000)}
assert.equal((await state()).seq,idle.seq);
await fetch(base+'/api/matches/demo/recent');
await pause(2800);
const resumed=await state();
assert.ok(resumed.seq>idle.seq);
console.log('Audience wake, idle pause, health-only stability, resume',JSON.stringify({initial:initial.seq,idle:idle.seq,resumed:resumed.seq}));
