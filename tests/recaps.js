import assert from 'node:assert/strict';
import {advance,newInnings} from '../server/engine.js';
process.env.GEMINI_API_KEY='';
const {inningsSummary}=await import('../server/ai.js');
let seed=4521,s=newInnings(),balls=0,completed=0;
const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/2**32);
while(completed<100){
 s=advance(s,random).state;balls++;
 if(!s.ended)continue;
 const {highlights:h}=await inningsSummary(s);
 assert.equal(h.length,3);assert.equal(new Set(h).size,3);
 assert.equal(h[0],s.batting+' are '+s.runs+'/'+s.wickets+' after '+Math.floor(s.legalBalls/6)+'.'+s.legalBalls%6+' overs (innings '+s.innings+').'+(s.result?' '+s.result:''));
 const max=Math.max(...s.batters.map(x=>x.runs));
 const best=[...s.bowlers].filter(x=>x.runs||x.legalBalls).sort((a,b)=>b.wickets-a.wickets||a.runs-b.runs)[0];
 for(const line of h.slice(1)){
 if(line.includes('top scorer'))assert.equal(line.split(' (')[0],s.batters.find(x=>x.runs===max).name),assert.ok(line.includes('('+max+' runs)'));
 else if(line.includes('bowling figures'))assert.ok(line.startsWith(best.name+' led the bowling figures with '+best.wickets+' wickets'));
 else if(line.includes('run rate'))assert.ok(line.includes(String(s.runRate)));
 else assert.equal(line,'Boundaries: '+s.batters.reduce((n,b)=>n+b.fours,0)+' fours and '+s.batters.reduce((n,b)=>n+b.sixes,0)+' sixes.');
 }
 completed++;
}
console.log({seed:4521,balls,completed,highlightsChecked:completed*3});
