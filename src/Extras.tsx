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
export function Trends({innings,seq}:{innings:number,seq:number}){
 const [data,set]=useState<Row[]>([]),[failed,fail]=useState(false);
 useEffect(()=>{
 const ctrl=new AbortController();
 fetch('/api/matches/demo/trends',{signal:ctrl.signal}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(x=>{set(x.overs);fail(false)}).catch(()=>{if(!ctrl.signal.aborted)fail(true)});
 return()=>ctrl.abort()
 },[seq]);
 const current=data.filter(d=>d.innings===innings),previous=data.filter(d=>d.innings===innings-1&&innings%2===0);
 const max=Math.max(6,...current.map(d=>d.runs));
 const line=(rows:Row[])=>{let total=0;return rows.map(d=>({x:d.over*15,y:92-84*(total+=d.runs)/limit}))};
 const limit=Math.max(10,...[previous,current].map(rows=>rows.reduce((a,b)=>a+b.runs,0)));
 return <section className="card trends"><h2>Over by over</h2>
 <p>Innings {innings} · runs per over · red marks a wicket</p>
 {failed?<p role="status">Chart unavailable. Retrying with the next ball.</p>:!current.length?<p>Waiting for the first ball.</p>:<>
 <div className="bars">{current.map(d=><div key={d.over} title={d.runs+' runs, '+d.wickets+' wickets'}><b>{d.runs}</b><span style={{height:(65*d.runs/max+3)+'px',background:d.wickets?'#cc354d':'#0753ea'}}/><small>{d.over}</small><span className="sr-match">{d.wickets} wickets</span></div>)}</div>
 <h3>Scoring pace</h3><p>Runs by over · blue this innings{previous.length?' · orange first innings':''}</p>
 <svg viewBox="0 0 330 110" role="img" aria-label={'Cumulative runs by over, chart maximum '+limit}><path d="M22 8H322M22 50H322M22 92H322" stroke="#dae6ff"/><g fontSize="9" fill="#405377"><text y="12">{limit}</text><text y="94">0</text>{[0,5,10,15,20].map(n=><text key={n} x={20+n*15} y="106">{n}</text>)}</g>
 {[previous,current].map((rows,i)=><polyline key={i} points={'22,92 '+line(rows).map(p=>(22+p.x)+','+p.y).join(' ')} stroke={i?'#0753ea':'#e57e00'} fill="none" strokeWidth="2.4"/>)}</svg>
 <details><summary>View data</summary>{[...previous,...current].map(d=><p key={d.innings+'-'+d.over}>Innings {d.innings}, over {d.over} · {d.runs} runs, {d.wickets} wickets, {d.balls} legal balls</p>)}</details></>}
 </section>
}
export function Diagnostics({status,seq,recovered,latency,test,source}:{status:string,seq:number,recovered:number|null,latency:number|null,test:()=>void,source:string}){
 const [m,set]=useState<Metrics>();
 useEffect(()=>{const ctrl=new AbortController();const read=()=>fetch('/api/diagnostics',{signal:ctrl.signal}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(set).catch(()=>set(undefined));read();const id=setInterval(read,4000);return()=>{clearInterval(id);ctrl.abort()}},[]);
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

