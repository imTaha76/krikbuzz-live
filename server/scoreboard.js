const url='https://www.espn.com/cricket/scores';
export function parseBoard(html){
 const state=html.match(/window\.__INITIAL_STATE__\s*=\s*(\{[^\n]+?\})\s*;?\s*\n/);
 if(!state)throw Error('Missing board');
 const leagues=JSON.parse(state[1]).scoreboard.leagues;
 const seen=new Map();
 for(const league of leagues)for(const e of league.events||[]){
  const id=String(e.gameId),home=e.teams?.home,away=e.teams?.away;
  if(!/^\d+$/.test(id)||!home?.name||!away?.name)continue;
  const teams=[home,away].map(t=>({name:t.name,score:t.score||''}));
  const phase=e.gameState==='pregame'?'Upcoming':e.gameState==='live'?(e.statusText==='LIVE'&&!teams.some(t=>t.score)&&/^Starts at/i.test(e.note)?'Awaiting start':e.statusText||'Live'):'Result';
  seen.set(id,{id,series:league.name,teams,phase,date:e.date,note:e.note,info:e.info,
   link:/^\/cricket\/series\/\d+\/game\/\d+[\w/-]*$/.test(e.gameUrl)?'https://www.espn.com'+e.gameUrl:url});
 }
 if(leagues.some(l=>l.events?.length)&&!seen.size)throw Error('Unknown event format');
 return [...seen.values()].sort((a,b)=>Number(b.phase.toUpperCase()==='LIVE')-Number(a.phase.toUpperCase()==='LIVE'));
}
let last,pending,next=0;
export async function scoreboard(req,res){
 if(Date.now()>=next&&!pending){
  pending=(async()=>{
   try{
    const response=await fetch(url,{signal:AbortSignal.timeout(8000)});
    if(!response.ok)throw Error('HTTP '+response.status);
    const matches=parseBoard(await response.text());
    last={matches,checkedAt:Date.now(),stale:false};
    next=Date.now()+20000;
   }catch(err){
    console.warn('Scoreboard refresh failed',err.message);
    if(last)last.stale=true;
    next=Date.now()+60000;
   }
  })().finally(()=>{pending=null});
 }
 await pending;
 if(!last||Date.now()-last.checkedAt>900000)return res.status(503).json({error:'Live scores temporarily unavailable'});
 res.json(last);
}
