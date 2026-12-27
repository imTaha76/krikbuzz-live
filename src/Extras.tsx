import React,{useState,useEffect} from 'react';
import './extras.css';
type Row={innings:number,over:number,runs:number,balls:number,wickets:number};
type Metrics={connections:number,queue:number,simulator:string,redis:string,database:string,provider:string,probe:string};
export function Clock({balls,interval,stamp}:{balls:number,interval:number,stamp?:string}){
 const [now,tick]=useState(Date.now());
 useEffect(()=>{const timer=setInterval(()=>tick(Date.now()),500);return()=>clearInterval(timer)},[]);
 const secs=Math.ceil(((stamp?Date.parse(stamp):now)+balls*interval-now)/1000);
 return <small className="deadline">Lock estimate · {secs>0&&secs<=30?secs+'s':balls===1?'next delivery':'about '+balls+' balls'} · extras may extend play</small>
}

type Insights={seq:number,innings:number,connections:number,overs:Row[],chance:{ind:number,aus:number,tie:number,trials:number},stand:{balls:number,runs:number,falls:{name:string,score:number,overs:string,stand:number,balls:number}[]}};
export function useInsights(seq:number,active:boolean){
 const [info,set]=useState<Insights>();
 useEffect(()=>{
  if(!active)return;
  const ctrl=new AbortController();
  let timer:ReturnType<typeof setTimeout>;
  async function load(){
   try{
    const r=await fetch('/api/matches/demo/trends',{signal:ctrl.signal});
    if(!r.ok)throw Error();
    const x=await r.json();
    if(ctrl.signal.aborted)return;
    if(x.seq===seq)set(x);
    else if(x.seq<seq)timer=setTimeout(load,1300);
   }catch{if(!ctrl.signal.aborted)set(undefined)}
  }
  void load();return()=>{clearTimeout(timer);ctrl.abort()}
 },[seq,active]);
 return active&&info&&info.seq<=seq&&seq-info.seq<=1?info:undefined;
}
export function Outlook({data,ended}:{data:Insights,ended:boolean}){
 const {chance:c,stand:t}=data;
 const percent=(n:number)=>(100*n/c.trials).toFixed(1)+'%';
 return <section className="outlook card">
 {!ended&&<details><summary>Win estimate · #{data.seq}</summary><p>1,200 possible finishes from this score using the demo’s scoring rules. The simulator treats both teams equally. These are estimates, not betting odds.</p></details>}
 {!ended&&<><div className="probnums"><strong>IND {percent(c.ind)}</strong><span>Tie {percent(c.tie)}</span><strong>AUS {percent(c.aus)}</strong></div>
 <div className="probline" aria-hidden="true"><b style={{flex:c.ind}}/><i style={{flex:c.tie}}/><em style={{flex:c.aus}}/></div></>}
 <div className="standline"><strong>{ended?'Innings complete':'Partnership · '+t.runs+' ('+t.balls+(t.balls===1?' ball)':' balls)')}</strong><span>Innings {data.innings}</span></div>
 <details><summary>Fall of wickets ({t.falls.length})</summary>
 {!t.falls.length&&<p>No wickets yet.</p>}
 {t.falls.map((w,i)=><div className="fall" key={i}><b>{w.score}/{i+1}</b><span>{w.name} · {w.overs} ov</span><small>Stand {w.stand} ({w.balls})</small></div>)}</details>
 </section>
}
export function Trends({innings,info}:{innings:number,info?:Insights}){
 const data=info?.overs||[],failed=!info;
 const current=data.filter(d=>d.innings===innings),previous=data.filter(d=>d.innings===innings-1&&innings%2===0);
 const max=Math.max(6,...current.map(d=>d.runs));
 const line=(rows:Row[])=>{let total=0;return rows.map(d=>({x:d.over*15,y:92-84*(total+=d.runs)/limit}))};
 const limit=Math.max(10,...[previous,current].map(rows=>rows.reduce((a,b)=>a+b.runs,0)));
 return <section className="card trends"><h2>Over by over</h2>
 <p>Innings {innings} · runs per over · red marks a wicket</p>
 {failed?<p role="status">Waiting for updated match data…</p>:!current.length?<p>Waiting for the first ball.</p>:<>
 <div className="bars">{current.map(d=><div key={d.over} title={d.runs+' runs, '+d.wickets+' wickets'}><b>{d.runs}</b><span style={{height:(65*d.runs/max+3)+'px',background:d.wickets?'#cc354d':'#0753ea'}}/><small>{d.over}</small><span className="sr-match">{d.wickets} wickets</span></div>)}</div>
 <h3>Scoring pace</h3><p>Runs by over · blue this innings{previous.length?' · orange first innings':''}</p>
 <svg viewBox="0 0 330 110" role="img" aria-label={'Cumulative runs by over, chart maximum '+limit}><path d="M22 8H322M22 50H322M22 92H322" stroke="#dae6ff"/><g fontSize="9" fill="#405377"><text y="12">{limit}</text><text y="94">0</text>{[0,5,10,15,20].map(n=><text key={n} x={20+n*15} y="106">{n}</text>)}</g>
 {[previous,current].map((rows,i)=><polyline key={i} points={'22,92 '+line(rows).map(p=>(22+p.x)+','+p.y).join(' ')} stroke={i?'#0753ea':'#e57e00'} fill="none" strokeWidth="2.4"/>)}</svg>
 <details><summary>View data</summary>{[...previous,...current].map(d=><p key={d.innings+'-'+d.over}>Innings {d.innings}, over {d.over} · {d.runs} runs, {d.wickets} wickets, {d.balls} legal balls</p>)}</details></>}
 </section>
}
export function Diagnostics({status,seq,recovered,latency,test,source}:{status:string,seq:number,recovered:number|null,latency:number|null,test:()=>void,source:string}){
 const [m,set]=useState<Metrics>();
 useEffect(()=>{const ctrl=new AbortController();const read=()=>!document.hidden&&fetch('/api/diagnostics',{signal:ctrl.signal}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(set).catch(()=>set(undefined));read();const id=setInterval(read,4000);return()=>{clearInterval(id);ctrl.abort()}},[]);
 return <main className="diagnostics"><a href="/">← Live Arena</a><h1>Match diagnostics</h1><p>Demo match · current server instance</p>
 <dl>{Object.entries({'WebSocket':status,'Last sequence':seq,'Live delivery':latency===null?'Sampling…':latency+' ms estimated','Socket connections':m?.connections,'Database':m?.database,'Redis':m?.redis,'Simulator':m?.simulator,'Commentary queue':m?.queue,'AI provider':m?.provider,'Latest commentary':source,'Moderation check':m?.probe}).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value??'Unavailable'}</dd></div>)}</dl>
 <section className="card"><h2>Replay test</h2><p>Pause this socket for eight seconds. The server keeps playing. On reconnect, check how many consecutive balls arrived before the live feed resumed.</p>
 <button className="primary" disabled={status!=='Live'} onClick={test}>Test reconnection</button>
 <p role="status">{status!=='Live'?status:recovered===null?'Ready to test':'Recovered '+recovered+' missed deliveries in order.'}</p></section>
 <p>Latency uses the server clock midpoint estimate. Connections include multiple tabs. Moderation runs on two fixed prompts without publishing to chat.</p></main>
}
export function Install(){
 const [prompt,set]=useState<any>();
 useEffect(()=>{const listen=(e:Event)=>{e.preventDefault();set(e)};window.addEventListener('beforeinstallprompt',listen);return()=>window.removeEventListener('beforeinstallprompt',listen)},[]);
 return prompt?<button onClick={async()=>{await prompt.prompt();set(undefined)}}>Install app</button>:null;
}


