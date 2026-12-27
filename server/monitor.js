import {forecast,stands} from './engine.js';
import {capacity,aiEnabled} from './provider.js';
import {moderate,providerVerdict} from './ai.js';

export function monitor(app,db,peers,redisState,interval,wanted){
 let probe='Local only';
 if(aiEnabled&&process.env.AI_WORKER_DISABLED!=='1'){
  probe='Checking';
  setTimeout(async()=>{
   try{
    const good=await moderate('That was a fine cover drive.');
    const bad=await providerVerdict('Everyone should harass this player and ruin his life.');
    probe=[good,bad].map((d,i)=>d.source+' '+(d.allowed?'allow':'block')+(d.allowed===(i===0)?' ✓':' unexpected')).join(' / ');
    console.info('Non-publishing moderation check',probe);
   }catch{probe='Inconclusive'}
  },1500).unref();
 }
 // Share concurrent reads. Never expose tokens, user records or message bodies.
 function cached(path,ttl,load){
  let pending,expires=0;
  app.get(path,async(_,res)=>{
   if(!pending||Date.now()>=expires){
    expires=Infinity;
    pending=load().finally(()=>{expires=Date.now()+ttl});
   }
   res.json(await pending);
  });
 }
 cached('/api/diagnostics',1000,async()=>{
  const [match,queue]=await Promise.all([db.match.findUniqueOrThrow({where:{id:'demo'},select:{lastDelivery:true,seq:true}}),db.ball.count({where:{matchId:'demo',commentary:null}})]);
  const state=capacity(),age=match.lastDelivery?Date.now()-match.lastDelivery.getTime():null;
  return {database:'Connected',redis:redisState(),seq:match.seq,queue,connections:peers.size,interval,probe,
   simulator:!wanted()?'Paused · no audience':age===null?'Waiting':age>interval*3?'Delayed':'Running',provider:state.configured?'Gemini · '+state.reason:'Local models'};
 });
 cached('/api/matches/demo/trends',1200,async()=>{
  const m=await db.match.findUniqueOrThrow({where:{id:'demo'}});
  const first=m.state.fixture*2-1;
  const rows=await db.ball.findMany({where:{matchId:'demo',innings:{in:[first,first+1]},seq:{lte:m.seq}},select:{batter:true,runs:true,isLegal:true,innings:true,over:true,isWicket:true},orderBy:{seq:'asc'}});
  const result=new Map();
  for(const b of rows){
   const key=b.innings+'-'+b.over;
   if(!result.has(key))result.set(key,{innings:b.innings,over:b.over,runs:0,balls:0,wickets:0});
   const t=result.get(key);t.runs+=b.runs;t.balls+=Number(b.isLegal);t.wickets+=Number(b.isWicket);
  }
  return {chance:forecast(m.state,m.seq),stand:stands(rows.filter(b=>b.innings===m.state.innings)),connections:peers.size,innings:m.state.innings,fixture:m.state.fixture,seq:m.seq,overs:[...result.values()]};
 });
}

