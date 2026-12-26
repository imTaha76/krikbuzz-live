import React,{useState,useEffect} from 'react';
import {Activity,ArrowUpRight,Radio} from 'lucide-react';
import './scores.css';
type Match={id:string,series:string,teams:{name:string,score:string}[],phase:string,date:string,note:string,info:string,link:string};
type Board={checkedAt:number,stale:boolean,matches:Match[]};
export default function Scores(){
 const [data,set]=useState<Board>(),[failed,error]=useState(false),[filter,choose]=useState('All');
 useEffect(()=>{
  const controller=new AbortController();
  let busy=false;
  async function refresh(){
   if(document.hidden||busy)return;
   busy=true;
   try{
    const r=await fetch('/api/live',{signal:controller.signal,cache:'no-store'});
    if(!r.ok)throw Error();
    const body=await r.json();
    if(!Array.isArray(body.matches))throw Error();
    set(body);error(false);
   }catch{if(!controller.signal.aborted)error(true)}finally{busy=false}
  }
  refresh();const timer=setInterval(refresh,25000);
  document.addEventListener('visibilitychange',refresh);
  return ()=>{clearInterval(timer);controller.abort();document.removeEventListener('visibilitychange',refresh)};
 },[]);
 const stale=failed||data?.stale;
 const matches=data?.matches.filter(m=>filter==='All'||(filter==='Live'?m.phase.toUpperCase()==='LIVE':filter===m.phase));
 return <div className="scores">
 <header className="topbar"><div className="header-inner"><a className="brand" href="/"><span className="brand-mark"><Activity/></span><span>krikbuzz <span className="brand-live">live</span></span></a><a href="/">Live Arena →</a></div></header>
 <main><h1>Match centre</h1>
 <p role="status">{stale?'Updates unavailable. '+(data?'Showing last known scores.':'Retrying automatically. '):''}{data?'Checked '+new Date(data.checkedAt).toLocaleTimeString()+' · Scores may be delayed':failed?'':'Checking live scores…'}</p>
 <div className="filters">{['All','Live','Upcoming','Result'].map(f=><button key={f} aria-pressed={filter===f} onClick={()=>choose(f)}>{f==='Result'?'Results':f}</button>)}</div>
 {matches?.length===0&&<p>No matches in this view right now.</p>}
 <div className="scoregrid">{matches?.map(m=><article key={m.id}>
 <div className={'scoreface '+(!stale&&m.phase.toUpperCase()==='LIVE'?'playing':'')}>
 <div className="phase"><Radio size={16}/>{stale?'Last known':m.phase}</div>
 <h2>{m.series}</h2>
 {m.teams.map((t,i)=><div className="teamline" key={i}><strong>{t.name}</strong><b>{t.score||'—'}</b></div>)}
 </div>
 <div className="scorefoot"><strong>{m.note}</strong><p>{m.info}</p>
 {m.date&&Number.isFinite(Date.parse(m.date))&&<p>Start · {new Date(m.date).toLocaleString()}</p>}
 <a href={m.link} target="_blank" rel="noreferrer">Match details on ESPN <ArrowUpRight size={15}/></a></div>
 </article>)}</div>
 <p>Source · <a href="https://www.espn.com/cricket/scores">ESPN Cricket</a> · Checks every 25 seconds while open. Simulated features are in the Live Arena.</p></main></div>
}
