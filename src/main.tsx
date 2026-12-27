import {useInsights,Outlook,Diagnostics,Clock as LockClock,Trends,Install} from './Extras';
import Scores from './Scores';
import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Activity,ArrowDownRight,ArrowRight,ArrowUpRight,Bell,ChartNoAxesColumn,Check,ChevronDown,ChevronLeft,CircleHelp,Clock,Flame,House,LogOut,MessageCircle,Mic,Radio,Send,ShieldCheck,Sparkles,Target,Trophy,WifiOff,X} from 'lucide-react';
import './style.css';import './arena.css';
type Batter={name:string,runs:number,balls:number,fours:number,sixes:number,out:boolean};
type Bowler={name:string,legalBalls:number,runs:number,wickets:number};
type Score={innings:number,fixture:number,batting:string,bowling:string,runs:number,wickets:number,legalBalls:number,overs:string,runRate:number,overStarted:boolean,ended:boolean,target:number|null,previous:{team:string,runs:number,wickets:number,overs:string}|null,batters:Batter[],bowlers:Bowler[],striker:number,nonStriker:number,recent:{label:string,over:number,ball:number}[],result:string|null};
type Ball={type:'ball',seq:number,innings:number,over:number,ball:number,runs:number,batRuns:number,extra:string|null,isLegal:boolean,isWicket:boolean,batter:string,bowler:string,score:Score,commentary:string|null,commentarySource:string|null,createdAt:string};
type Match={interval?:number,id:string,seq:number,score:Score,aiEnabled:boolean,predictionWindow:{innings:number,over:number}};
type Player={id:string,name:string,email:string,role:string};
type Auth={token:string,user:Player};
type Chat={moderationSource?:string,id:string,name:string,text:string,createdAt:string,userId:string};
type Rank={rank:number,name:string,userId:string,points:number,predictions:number};
type Prediction={id:string,innings:number,over:number,bucket:string,points:number|null};
type Summary={innings:number,highlights:string[],source:string};
type Snapshot={match:Match,balls:Ball[],summaries:Summary[]};
const CACHE='krikbuzz-score-v1';
function readCache<T>(store:Storage,k:string):T|null{try{return JSON.parse(store.getItem(k)||'null')}catch{return null}}
function writeCache(store:Storage,k:string,v:unknown){try{store.setItem(k,JSON.stringify(v))}catch{}}
async function api<T>(path:string,opt:RequestInit={},token?:string):Promise<T>{
 const res=await fetch('/api'+path,{...opt,signal:opt.signal||AbortSignal.timeout(12000),headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...opt.headers}});
 const data=await res.json().catch(()=>({}));if(!res.ok)throw Error(data.error||'Request failed. Please try again.');return data;
}
const post=(body:unknown)=>({method:'POST',body:JSON.stringify(body)});
const windowFor=(s:Score)=>s.ended?{innings:s.innings+1,over:1}:s.overStarted&&Math.floor(s.legalBalls/6)+1===20?{innings:s.innings+1,over:1}:{innings:s.innings,over:Math.floor(s.legalBalls/6)+1+(s.overStarted?1:0)};
const teamName=(code:string)=>code==='IND'?'India':'Australia';
const time=(date:string)=>new Date(date).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
function Flag({code}:{code:string}){
return <svg className="teamflag" viewBox="0 0 90 60" role="img" aria-label={teamName(code)}>
{code==='IND'?<><rect width="90" height="60" fill="#fff"/><path fill="#ff9529" d="M0 0H90V20H0Z"/><path fill="#098727" d="M0 40H90V60H0Z"/><g stroke="#123bab" fill="none"><circle cx="45" cy="30" r="8.6" strokeWidth="1.6"/>{Array.from({length:12},(_,i)=><path key={i} d="M45 21V39" transform={'rotate('+i*15+' 45 30)'} strokeWidth=".48"/>)}</g></>:<><rect width="90" height="60" fill="#002675"/><path stroke="white" strokeWidth="6" d="M0 0L45 28M0 28L45 0"/><path stroke="#ec1842" strokeWidth="2" d="M0 0L45 28M0 28L45 0"/><path stroke="white" strokeWidth="10" d="M22 0V28M0 14H45"/><path stroke="#e31335" strokeWidth="6" d="M22 0V28M0 14H45"/>{[[22,44,9],[67,11,5],[55,28,5],[80,24,5],[67,47,5],[73,33,3]].map(([x,y,r],i)=><polygon key={i} fill="white" points={Array.from({length:14},(_,k)=>{let a=k*Math.PI/7,d=k%2?r*.45:r;return (x+Math.sin(a)*d)+','+(y-Math.cos(a)*d)}).join(' ')}/>)}</>}
</svg>}
function ballLabel(b:Ball){return b.extra==='wide'?'Wd':b.extra?'Nb':b.isWicket?'W':String(b.runs)}
function Pill({value}:{value:string}){return <span className={'ball-pill '+(value==='W'?'wicket':value==='6'?'six':value==='4'?'four':value==='Wd'||value==='Nb'?'extra':'')}>{value}</span>}
function App(){
 const [missed,catchup]=useState<{count:number,rows:Ball[]}|null>(null);
 const [celebrate,mark]=useState<{seq:number,text:string}|null>(null);
 useEffect(()=>{if(celebrate){const t=setTimeout(()=>mark(null),1600);return()=>clearTimeout(t)}},[celebrate]);

 const diag=location.pathname==='/diagnostics';
 const [latency,measure]=useState<number|null>(null),[recovered,report]=useState<number|null>(null);
 const hold=useRef(0),offset=useRef<number|null>(null);
 useEffect(()=>{if(!diag)return;const start=Date.now();api<{now:number}>('/clock').then(v=>{offset.current=(Date.now()+start)/2-v.now}).catch(()=>{})},[]);

 function selectView(label:string){
  setTab(label);
  history.replaceState(null,'',location.pathname+location.search+(label==='Scorecard'?'#scorecard':''));
  window.scrollTo(0,0)
 }
 useEffect(()=>{function restore(){setTab(location.hash==='#scorecard'?'Scorecard':'Live')}restore();window.addEventListener('hashchange',restore);return()=>window.removeEventListener('hashchange',restore)},[]);
 const [cached]=useState(()=>readCache<Snapshot>(localStorage,CACHE));
 const [match,setMatch]=useState<Match|null>(cached?.match||null),[balls,setBalls]=useState<Ball[]>(cached?.balls||[]),[summaries,setSummaries]=useState<Summary[]>(cached?.summaries||[]);
 const [status,setStatus]=useState('Connecting'),[error,setError]=useState(''),[tab,setTab]=useState('Live'),[auth,setAuth]=useState<Auth|null>(()=>readCache(sessionStorage,'kb-auth'));
 const [modal,setModal]=useState<'login'|'signup'|null>(null),[notice,setNotice]=useState(''),[chat,setChat]=useState<Chat[]>([]),[leaderboard,setLeaderboard]=useState<Rank[]>([]),[predictions,setPredictions]=useState<Prediction[]>([]);
 const [bucket,setBucket]=useState(''),[predictBusy,setPredictBusy]=useState(false),[question,setQuestion]=useState(''),[answers,setAnswers]=useState<{question:string,answer:string,source:string}[]>([]),[askBusy,setAskBusy]=useState(false),[message,setMessage]=useState(''),[chatBusy,setChatBusy]=useState(false);
 const seq=useRef(cached?.match.seq||0), socket=useRef<WebSocket|null>(null), commentaryBuffer=useRef(new Map<number,{commentary:string,source:string}>());
 const [showAll,setShowAll]=useState(false);
 const authDialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(modal&&!authDialog.current?.open)authDialog.current?.showModal();else if(!modal&&authDialog.current?.open)authDialog.current?.close()},[modal]);
 useEffect(()=>{if(notice){const t=setTimeout(()=>setNotice(''),5000);return()=>clearTimeout(t)}},[notice]);
 const mergeChat=(incoming:Chat[])=>setChat(old=>Array.from(new Map([...old,...incoming].map(c=>[c.id,c])).values()).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)).slice(-60));
 const refreshSide=()=>{void api<{messages:Chat[]}>('/matches/demo/chat').then(x=>mergeChat(x.messages)).catch(()=>{});void api<{leaderboard:Rank[]}>('/matches/demo/leaderboard').then(x=>setLeaderboard(x.leaderboard)).catch(()=>{});};
 const refreshPredictions=()=>{if(auth)void api<{predictions:Prediction[]}>('/matches/demo/predictions',{},auth.token).then(x=>setPredictions(x.predictions)).catch(()=>{});};
 useEffect(()=>{refreshPredictions();if(!auth)setPredictions([])},[auth,match?.score.innings,match?.score.legalBalls?Math.floor(match.score.legalBalls/6):0]);
 useEffect(()=>{
 let stopped=false,suspended=false,timer:ReturnType<typeof setTimeout>,hiddenTimer:ReturnType<typeof setTimeout>,backoff=500;
 function connect(){
 if(stopped||suspended)return;
 setStatus(navigator.onLine?'Connecting':'Offline');
 let liveReady=false,replayed=0;const recoveredRows:Ball[]=[];const ws=new WebSocket((location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/ws?matchId=demo&since='+seq.current);socket.current=ws;
 ws.onmessage=({data})=>{
 if(stopped||socket.current!==ws)return;let e;try{e=JSON.parse(data)}catch{return}
 if(e.type==='ball'){
 const b=e as Ball;if(b.seq<=seq.current)return;
 if(b.seq!==seq.current+1){ws.close();return}
 if(!liveReady){replayed++;recoveredRows.push(b);if(recoveredRows.length>100)recoveredRows.shift()}else if(diag&&offset.current!==null)measure(Math.max(0,Math.round(Date.now()-Date.parse(b.createdAt)-offset.current)));
 if(liveReady&&!diag&&!document.hidden&&(b.isWicket||b.batRuns===4||b.batRuns===6))mark({seq:b.seq,text:b.isWicket?'WICKET':b.batRuns===6?'SIX!':'FOUR!'});
 if(liveReady&&b.isWicket)setNotice('WICKET! '+b.batter+' out · '+b.score.batting+' '+b.score.runs+'/'+b.score.wickets+' ('+b.score.overs+' ov)');seq.current=b.seq;const update=commentaryBuffer.current.get(b.seq);if(update){b.commentary=update.commentary;b.commentarySource=update.source;commentaryBuffer.current.delete(b.seq)}
 setBalls(old=>[...old,b].slice(-100));setMatch(old=>({id:'demo',seq:b.seq,score:b.score,predictionWindow:windowFor(b.score),interval:old?.interval,aiEnabled:old?.aiEnabled||false}));setError('');
 }else if(e.type==='ready'){if(hold.current||replayed){report(replayed);hold.current=0;if(replayed)catchup({count:replayed,rows:recoveredRows})}liveReady=true;setStatus('Live');backoff=500;refreshSide();void api<Snapshot>('/matches/demo/recent').then(s=>{if(stopped||socket.current!==ws)return;setSummaries(old=>Array.from(new Map([...old,...s.summaries].map(x=>[x.innings,x])).values()).sort((a,b)=>b.innings-a.innings).slice(0,2));setBalls(old=>{const m=new Map(old.map(b=>[b.seq,b]));for(const b of s.balls)if(b.seq<=seq.current){const prev=m.get(b.seq);m.set(b.seq,b.commentary?b:prev||b)}return [...m.values()].sort((a,b)=>a.seq-b.seq).slice(-100)});}).catch(()=>{});}
 else if(e.type==='commentary'){commentaryBuffer.current.set(e.seq,{commentary:e.commentary,source:e.source});if(commentaryBuffer.current.size>120)commentaryBuffer.current.delete(commentaryBuffer.current.keys().next().value!);setBalls(old=>old.map(b=>b.seq===e.seq?{...b,commentary:e.commentary,commentarySource:e.source}:b));}
 else if(e.type==='chat')mergeChat([e.message]);
 else if(e.type==='leaderboard')setLeaderboard(e.leaderboard);
 else if(e.type==='summary')setSummaries(old=>[e,...old.filter(x=>x.innings!==e.innings)].sort((a,b)=>b.innings-a.innings).slice(0,2));
 };
 ws.onclose=(ev)=>{if(stopped||socket.current!==ws)return;setStatus(navigator.onLine?'Reconnecting':'Offline');if(ev.code===1008){seq.current=0;setBalls([]);setMatch(null);}timer=setTimeout(connect,Math.max(backoff,hold.current-Date.now()));backoff=Math.min(backoff*2,8000)};
 ws.onerror=()=>ws.close();
 }
 api<Snapshot>('/matches/demo/recent').then(s=>{if(stopped)return;seq.current=s.match.seq;setMatch(s.match);setBalls(s.balls);setSummaries(s.summaries);connect();}).catch(()=>{if(stopped)return;setError('Connection unavailable. Showing the last saved score if available.');connect();});
 refreshSide();
 const online=()=>{if(!stopped&&socket.current?.readyState!==WebSocket.OPEN){clearTimeout(timer);socket.current?.close();connect()}};
 const visibility=()=>{
  clearTimeout(hiddenTimer);
  if(document.hidden){
   hiddenTimer=setTimeout(()=>{if(document.hidden&&!stopped){suspended=true;clearTimeout(timer);socket.current?.close()}},60000);
  }else if(suspended){suspended=false;online()}
 };
 document.addEventListener('visibilitychange',visibility);visibility();
 const offline=()=>{setStatus('Offline');socket.current?.close()};window.addEventListener('online',online);window.addEventListener('offline',offline);return()=>{stopped=true;document.removeEventListener('visibilitychange',visibility);clearTimeout(hiddenTimer);clearTimeout(timer);socket.current?.close();window.removeEventListener('online',online);window.removeEventListener('offline',offline)};
 },[]);
 useEffect(()=>{if(match)writeCache(localStorage,CACHE,{match,balls:balls.slice(-30),summaries})},[match,balls,summaries]);
 const w=match?.predictionWindow;
 useEffect(()=>{setBucket('')},[w?.innings,w?.over]);
 const lastPrediction=predictions.find(p=>p.innings===w?.innings&&p.over===w.over);
 const requireLogin=()=>{if(!auth){setModal('login');return false}return true};
 async function predict(){if(!w||!bucket||!requireLogin())return;setPredictBusy(true);try{const x=await api<{prediction:Prediction}>('/matches/demo/predictions',post({...w,bucket}),auth!.token);setPredictions(old=>[x.prediction,...old]);setNotice('Prediction locked in!')}catch(e){setNotice((e as Error).message)}finally{setPredictBusy(false)}}
 async function ask(q=question){if(!q.trim()||askBusy)return;setAskBusy(true);setQuestion('');try{const x=await api<{answer:string,source:string}>('/matches/demo/ask',post({question:q}));setAnswers(old=>[...old,{question:q,answer:x.answer,source:x.source}].slice(-8))}catch(e){setNotice((e as Error).message)}finally{setAskBusy(false)}}
 async function send(){if(!message.trim()||!requireLogin())return;setChatBusy(true);try{const x=await api<{message:Chat}>('/matches/demo/chat',post({text:message}),auth!.token);mergeChat([x.message]);setMessage('')}catch(e){setNotice((e as Error).message)}finally{setChatBusy(false)}}
 async function enablePush(){if(!requireLogin())return;try{if(!('serviceWorker'in navigator)||!('PushManager'in window))throw Error('Push requires a supported browser and HTTPS');if(!('Notification'in window))throw Error('Browser notifications unavailable. Wickets still appear here.');const permission=await Notification.requestPermission();if(permission!=='granted')throw Error('Allow notifications in browser site settings, then try again');setNotice('Checking wicket alerts…');const {publicKey}=await api<{publicKey:string|null}>('/push/key');if(!publicKey)throw Error('Wicket alerts require server VAPID configuration');const sw=await Promise.race([navigator.serviceWorker.ready,new Promise<never>((_,reject)=>setTimeout(()=>reject(Error('Notification service unavailable. Reload and retry.')),10000))]);const raw=atob(publicKey.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(publicKey.length/4)*4,'='));const sub=await sw.pushManager.getSubscription()||await sw.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(raw,c=>c.charCodeAt(0))});await api('/push/subscribe',post(sub.toJSON()),auth!.token);setNotice('Subscribed. Test push sent. If missing, check browser and system notifications.')}catch(e){setNotice((e as Error).message)}}
 const [listening,setListening]=useState(false);
 const listener=useRef<any>(null);
 useEffect(()=>()=>{listener.current?.abort()},[]);
 function voice(){
  if(listener.current){listener.current.stop();return}
  const Speech=(window as any).SpeechRecognition||(window as any).webkitSpeechRecognition;
  if(!Speech){setNotice('Voice input unavailable here. Type your question or try Chrome.');return}
  try{
   const rec=new Speech();listener.current=rec;rec.lang='en-IN';rec.continuous=false;rec.interimResults=false;
   rec.onresult=(e:any)=>{const text=e.results[0][0].transcript.trim();if(text){setNotice('');void ask(text)}};
   rec.onend=()=>{listener.current=null;setListening(false)};
   rec.onerror=(e:any)=>setNotice(e.error==='not-allowed'?'Allow microphone access in site settings or type your question.':'Could not hear a question. Retry or type it instead.');
   rec.start();setListening(true);
  }catch{listener.current=null;setListening(false);setNotice('Could not start voice input')}
 }
 const s=match?.score;const newest=balls.at(-1);
 const insights=useInsights(match?.seq||0,!!match&&!diag&&status==='Live');
 const info=insights?.innings===s?.innings?insights:undefined;
 const recapCard=missed&&<ReturnCard key={missed.rows.at(-1)?.seq} {...missed} dismiss={()=>catchup(null)}/>;
 if(diag)return <><Diagnostics status={status} seq={match?.seq||0} recovered={recovered} latency={latency} source={[...balls].reverse().find(b=>b.commentarySource)?.commentarySource||'Waiting'} test={()=>{hold.current=Date.now()+8000;report(null);setStatus('Reconnecting');socket.current?.close()}}/><div className="diag-return">{recapCard}</div></>;
 const tabs=[{label:'Live',icon:Activity},{label:'Scorecard',icon:ChartNoAxesColumn},{label:'Predict',icon:Target},{label:'Fan chat',icon:MessageCircle},{label:'Ask AI',icon:Sparkles}];
 const renderPred=()=> <section className="card prediction" id="predict"><div className="section-title"><span className="iconbox purple"><Target size={18}/></span><div><h2>Predict the next over</h2><p>Make your call, earn points.</p></div></div><div className="over-label"><span>INNINGS {w?.innings||'—'} · OVER {w?.over||'—'}</span><span className="open-tag"><span/> {lastPrediction?'Locked in':status==='Live'?'Open':'Offline'}</span></div>{!lastPrediction&&s&&status==='Live'&&<LockClock balls={s.ended||!s.overStarted?1:7-s.legalBalls%6} interval={match?.interval||2500} stamp={newest?.createdAt}/>}<div className="buckets">{['0-5','6-10','11+'].map(b=><button key={b} disabled={!!lastPrediction||predictBusy} className={(lastPrediction?.bucket||bucket)===b?'selected':''} onClick={()=>setBucket(b)} aria-pressed={(lastPrediction?.bucket||bucket)===b}><strong>{b}</strong><small>RUNS</small></button>)}</div><button className="primary full" disabled={!w||!bucket||!!lastPrediction||predictBusy||status!=='Live'} onClick={predict}>{lastPrediction?<><Check size={16}/> Prediction submitted</>:predictBusy?'Submitting…':<>Lock prediction <ArrowRight size={16}/></>}</button><div className="point-note"><Trophy size={15}/> <span><b>+10</b> exact bucket · <b>+3</b> adjacent bucket</span></div>{auth&&<details open={tab==='Predict'}><summary>My predictions · last 20</summary><RecordLine predictions={predictions}/>{!predictions.length&&<p>No predictions yet.</p>}{predictions.slice(0,20).map(p=><div className="my-pred" key={p.id}>I{p.innings} · O{p.over} · {p.bucket}<strong>{p.points===null?'Pending':'+'+p.points+' pts'}</strong></div>)}</details>}</section>;
 const renderRanks=()=> <section className="card"><div className="section-title"><span className="iconbox gold"><Trophy size={18}/></span><div><h2>Leaderboard</h2><p>Top fans · all demo fixtures</p></div></div>{leaderboard.length===0?<div className="empty"><Trophy size={24}/><p>No scores yet. Be the first to predict!</p></div>:<div className="rank-list">{leaderboard.slice(0,10).map(r=><div className="ranking" key={r.userId}><span className={'rank '+(r.rank===1?'first':'')}>{String(r.rank).padStart(2,'0')}</span><div className="avatar">{r.name[0].toUpperCase()}</div><strong>{r.name}{r.userId===auth?.user.id?' (you)':''}</strong><span className="rank-points">{r.points} <small>pts</small></span></div>)}</div>}</section>;
 const renderAsk=()=> <section className="card ask"><div className="section-title"><span className="iconbox green"><Sparkles size={18}/></span><div><h2>Ask the match</h2><p>Answers grounded in the scorecard</p></div></div><div className="suggestions">{['Who is the top scorer?','What is the run rate?','Who is the best bowler?'].map(q=><button key={q} disabled={askBusy} onClick={()=>ask(q)}>{q}<ArrowUpRight size={13}/></button>)}</div><div className="answers" aria-live="polite">{answers.map((a,i)=><div key={i}><div className="ask-q">{a.question}</div><div className="ask-a"><Sparkles size={15}/><span>{a.answer}<small className="origin">{a.source==='gemini'?'Gemini · verified facts':a.source==='refusal'?'Outside match data':'Recorded scorecard'}</small></span></div></div>)}{askBusy&&<p>Checking match data…</p>}</div><form className="text-entry" onSubmit={e=>{e.preventDefault();void ask()}}><input aria-label="Ask a question about the match" placeholder="Ask about this match…" maxLength={300} value={question} onChange={e=>setQuestion(e.target.value)}/><button type="button" className="icon-button" title="Speak to ask automatically" aria-label={listening?"Stop listening":"Voice input"} disabled={askBusy} aria-pressed={listening} onClick={voice}><Mic size={17}/></button><button className="send" aria-label="Send question" disabled={askBusy||!question.trim()}><Send size={16}/></button></form>{listening&&<p role="status">Listening… Speak your question to send it.</p>}<p className="ai-note"><ShieldCheck size={13}/> Answers use recorded match facts only</p></section>;
 const renderChat=()=> <section className="card chat"><div className="section-title"><span className="iconbox blue"><MessageCircle size={18}/></span><div><h2>Fan chat</h2><p>Talk cricket with other fans</p></div></div><div className="messages" aria-live="polite">{chat.length===0?<div className="empty"><MessageCircle size={25}/><p>No messages yet. Start the conversation.</p></div>:chat.map(c=><div key={c.id} className="message"><span className="avatar">{c.name[0].toUpperCase()}</span><div><div className="message-meta"><strong>{c.name}</strong><small>{time(c.createdAt)}{c.moderationSource?(c.moderationSource==='gemini'?' · Gemini moderation':' · Local moderation'):''}</small></div><p>{c.text}</p></div></div>)}</div><form className="text-entry" onSubmit={e=>{e.preventDefault();void send()}}><input aria-label="Chat message" value={message} onChange={e=>setMessage(e.target.value)} maxLength={280} placeholder={auth?'Say something…':'Sign in to join the chat'}/><button className="send" aria-label="Send chat message" disabled={!message.trim()||chatBusy}><Send size={16}/></button></form><p className="ai-note"><ShieldCheck size={13}/> Moderated · 5 messages / 10 sec</p></section>;
 const renderFeed=()=> <section className={showAll?"card feed expanded":"card feed"}><div className="section-title"><span className="iconbox green"><Radio size={18}/></span><div><h2>Ball-by-ball</h2><p>Latest deliveries</p></div><span className="feed-live"><span/> {status==='Live'?'LIVE':status.toUpperCase()}</span></div>{balls.length===0?<div className="empty"><Activity size={24}/><p>Waiting for the first delivery…</p></div>:<div className="feed-list">{[...balls].reverse().slice(0,showAll?100:6).map(b=><article className={'delivery '+(b.isWicket?'delivery-wicket':'')} key={b.seq}><div className="delivery-num"><strong>{b.over-1}.{b.ball}</strong><small>Inn {b.innings}</small></div><Pill value={ballLabel(b)}/><div className="delivery-copy"><div><strong>{b.bowler} to {b.batter}</strong><small className="seq">#{b.seq}</small></div><p title={b.commentarySource==='gemini'?'Gemini':b.commentarySource==='trigram'?'Local AI':'Scorecard'}>{b.commentary&&<span className="byline">{b.commentarySource==='gemini'?'Gemini':b.commentarySource==='trigram'?'Local AI':'Local'}</span>}{b.commentary||(b.isWicket?'Wicket! '+b.batter+' dismissed.':b.extra?b.extra+' · '+b.runs+' extra':b.runs===0?'Dot ball.':b.runs+' run'+(b.runs===1?'':'s')+' scored.')}</p><small>{b.score.batting} {b.score.runs}/{b.score.wickets} · {b.commentarySource==='trigram'?'Local AI commentary':b.commentarySource==='gemini'?'Gemini commentary':b.commentary?'Match commentary':'Commentary pending'}</small></div></article>)}</div>}<button className="secondary full" onClick={()=>setShowAll(v=>!v)}>{showAll?'Show recent deliveries':'View more deliveries'} <ChevronDown size={15}/></button></section>;
 const renderScorecard=()=> <section className="card"><div className="section-title"><span className="iconbox green"><ChartNoAxesColumn size={18}/></span><div><h2>Scorecard</h2><p>{s?teamName(s.batting)+' batting · innings '+s.innings:'Waiting for match data'}</p></div></div>{s&&<><div className="table-scroll"><table><thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead><tbody>{s.batters.map((b,i)=><tr key={b.name}><td><strong>{b.name}{i===s.striker&&!s.ended?' *':''}</strong><small>{b.out?'out':b.balls||i===s.striker||i===s.nonStriker?'not out':'yet to bat'}</small></td><td>{b.runs}</td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td><td>{b.balls?(b.runs*100/b.balls).toFixed(1):'—'}</td></tr>)}</tbody></table></div><h3 className="subhead">Bowling</h3><div className="table-scroll"><table><thead><tr><th>Bowler</th><th>O</th><th>R</th><th>W</th><th>Econ</th></tr></thead><tbody>{s.bowlers.map(b=><tr key={b.name}><td>{b.name}</td><td>{Math.floor(b.legalBalls/6)}.{b.legalBalls%6}</td><td>{b.runs}</td><td>{b.wickets}</td><td>{b.legalBalls?(b.runs*6/b.legalBalls).toFixed(2):'—'}</td></tr>)}</tbody></table></div></>}</section>;
 return <><header className="topbar"><div className="header-inner"><a className="brand" href="/" aria-label="Krikbuzz Live home"><span className="brand-mark"><Activity size={23} strokeWidth={3}/></span><span>krikbuzz<span className="brand-live">live</span></span></a><nav className="header-nav" aria-label="Main">{tabs.map(({label})=><button key={label} aria-current={tab===label?'page':undefined} className={tab===label?'active':''} onClick={()=>{selectView(label)}}>{label}</button>)}</nav><div className="header-actions"><button className="icon-button bell" aria-label="Enable wicket notifications" title="Enable and test wicket notifications" onClick={enablePush}><Bell size={19}/></button>{auth?<><span className="signed-name">{auth.user.name}</span><button className="icon-button" aria-label="Sign out" onClick={()=>{setAuth(null);sessionStorage.removeItem('kb-auth');setNotice('Signed out')}}><LogOut size={18}/></button></>:<button className="login-btn" onClick={()=>setModal('login')}>Sign in <ArrowRight size={15}/></button>}</div></div></header>
 <main className="layout"><aside className="left-rail"><button className="home" aria-label="Match home" onClick={()=>{selectView('Live')}}><House/></button><nav className="side-nav" aria-label="Match sections">{tabs.map(({label,icon:Icon})=><button key={label} aria-current={tab===label?'page':undefined} className={tab===label?'active':''} onClick={()=>{selectView(label)}}><Icon size={18}/>{label}<span>{tab===label?'•':''}</span></button>)}</nav></aside>
 <div className="main-column"><div className="breadcrumb"><a href="/">Live Arena</a><span>/</span><span>Match centre</span><span>/</span><strong>IND vs AUS</strong></div><div className="page-heading"><div><h1>India vs Australia</h1><p>T20 simulation <span>·</span> Match #{s?.fixture||'—'}</p></div><span className={'connection '+(status==='Live'?'connected':'')} aria-live="polite">{status==='Live'?<Radio size={20}/>:<WifiOff size={14}/>} {status==='Live'?'Live simulation':status}</span></div>
 <div className="arena-links"><a href="/matches">Real matches ↗</a>{info&&<span className="watching" title="Open WebSocket tabs on this server, including this tab">{info.connections} connected {info.connections===1?'tab':'tabs'}</span>}<Install/>{status==='Offline'&&<strong role="status">Offline · saved scorecard</strong>}</div>
 {recapCard}
 {error&&<div role="alert" className="warning">{error}</div>}
 <section className="arena" aria-label="Live score"><i/><i/>{s?<><p className="sr-match">{s.batting} {s.runs} for {s.wickets} after {s.overs} overs.</p><div className="duel">
{[s.batting,s.bowling].map((team,i)=>{const side=i?s.previous:s;return <div className="squad" key={team}><div className="identity"><Flag code={team}/><div><b>{team}</b>{teamName(team)}{!i&&!s.ended&&<em>BAT</em>}</div></div><div className="total"><b>{side?side.runs+'/'+side.wickets:'—'}</b>{side?'('+side.overs+' ov)':'Yet to bat'}</div></div>})}<span>VS</span></div>
<div className="stats"><div>Run rate<b>{s.runRate.toFixed(2)}</b></div><div>{s.target?'Target':'Projected'}<b>{s.target||Math.round(s.runRate*20)}</b></div><div>{s.target?'Runs needed':'Wickets left'}<b>{s.target?Math.max(0,s.target-s.runs):10-s.wickets}</b></div><div>Balls left<b>{Math.max(0,120-s.legalBalls)}</b></div></div>
{s.result&&<div className="result">{s.result}</div>}<div className="balls" aria-label="Recent deliveries"><b>LAST BALLS</b>{s.recent.length?s.recent.slice(-6).map((b,i)=><Pill key={i} value={b.label}/>):'Awaiting delivery'}<small>#{match?.seq}</small></div></>:<div role="status" className="loading-score">Connecting to the match…</div>}</section>
{tab==='Live'&&<div className="field" aria-hidden="true"><div/><i/>{celebrate&&<b key={celebrate.seq} className="burst">{celebrate.text}</b>}</div>}
 <nav className="section-tabs" aria-label="Match content">{tabs.map(({label,icon:Icon})=><button key={label} aria-current={tab===label?'page':undefined} className={tab===label?'active':''} onClick={()=>{selectView(label)}}><Icon size={16}/>{label}</button>)}</nav>
 {tab==='Live'&&<><div className="live-grid">{s&&<div className="batter-card"><div className="mini-heading"><span>AT THE CREASE</span><span>R (B)</span></div>{[s.striker,s.nonStriker].map((i,j)=>{const b=s.batters[i];return <div key={j} className="batter-row"><span className="avatar">{b.name.split(' ').at(-1)?.[0]}</span><strong>{b.name}{j===0&&!s.ended?' *':''}</strong><span>{b.runs} <small>({b.balls})</small></span></div>})}<div className="crease-foot">Innings {s.innings} · {s.overs} overs · RR {s.runRate.toFixed(2)}{s.target&&!s.ended&&s.legalBalls<120?' · Req. RR '+(Math.max(0,s.target-s.runs)*6/(120-s.legalBalls)).toFixed(2):''}</div></div>}{renderFeed()}</div>{summaries.length>0&&<section className="card summary" aria-live="polite"><div className="section-title"><span className="iconbox green"><Sparkles size={18}/></span><div><h2>Innings {summaries[0].innings} recap</h2><p>{summaries[0].source==='gemini'?'Gemini · 3 highlights':summaries[0].source==='textrank'?'Local AI · 3 highlights':'Scorecard highlights'}</p></div></div><ul>{summaries[0].highlights.map((h,i)=><li key={i}>{h}</li>)}</ul></section>}</>}
 {(tab==='Live'||tab==='Scorecard')&&s&&match&&<>{info&&<Outlook data={info} ended={s.ended&&!!s.result}/>}<Trends innings={s.innings} info={info}/></>}
 {tab==='Scorecard'&&renderScorecard()}{tab==='Predict'&&<>{renderPred()}{renderRanks()}</>}{tab==='Fan chat'&&renderChat()}{tab==='Ask AI'&&renderAsk()}
 {auth?.user.role==='admin'&&<section className="card"><h2>Admin controls</h2><button className="secondary" onClick={()=>api('/matches/demo/simulate',post({}),auth.token).then(()=>setNotice('Delivery simulated')).catch(e=>setNotice(e.message))}>Simulate delivery</button></section>}
 </div><aside className="right-rail">{tab!=='Predict'&&renderPred()}{tab!=='Ask AI'&&renderAsk()}{tab!=='Predict'&&renderRanks()}{tab!=='Fan chat'&&renderChat()}</aside></main>
 <footer><a href="/diagnostics">Diagnostics</a><button onClick={enablePush}>Enable &amp; test push</button><span>Simulated cricket · Built for real-time fans</span></footer>
 <dialog aria-labelledby="auth-heading" ref={authDialog} onCancel={()=>setModal(null)} className="auth-dialog">{modal&&<AuthForm mode={modal} setMode={setModal} complete={a=>{setAuth(a);writeCache(sessionStorage,'kb-auth',a);setModal(null);setNotice('Welcome, '+a.user.name+'!')}}/>}</dialog>{notice&&<div role="status" className="toast">{notice}<button className="icon-button" aria-label="Dismiss message" onClick={()=>setNotice('')}><X size={16}/></button></div>}</>
}
function AuthForm({mode,setMode,complete}:{mode:'login'|'signup',setMode:(v:'login'|'signup'|null)=>void,complete:(a:Auth)=>void}){
 const [name,setName]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[err,setErr]=useState('');
 async function submit(e:React.FormEvent){e.preventDefault();setBusy(true);setErr('');try{complete(await api<Auth>('/auth/'+mode,post({email,password,...(mode==='signup'?{name}:{})})))}catch(e){setErr((e as Error).message)}finally{setBusy(false)}}
 return <form onSubmit={submit}><div className="dialog-title"><span className="brand-mark"><Activity size={23}/></span><button type="button" aria-label="Close dialog" className="icon-button" onClick={()=>setMode(null)}><X size={20}/></button></div><h2 id="auth-heading">{mode==='signup'?'Join the match':'Welcome back'}</h2><p>{mode==='signup'?'Create an account to predict and chat.':'Sign in to make predictions and join fan chat.'}</p>{mode==='signup'&&<label>Name<input autoFocus required minLength={2} maxLength={40} value={name} onChange={e=>setName(e.target.value)} autoComplete="name"/></label>}<label>Email<input autoFocus={mode==='login'} type="email" required value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email"/></label><label>Password<input type="password" minLength={8} maxLength={72} required value={password} onChange={e=>setPassword(e.target.value)} autoComplete={mode==='signup'?'new-password':'current-password'}/></label>{err&&<div role="alert" className="warning">{err}</div>}<button className="primary full" disabled={busy}>{busy?'Please wait…':mode==='signup'?'Create account':'Sign in'} <ArrowRight size={16}/></button><button type="button" className="switch-auth" onClick={()=>{setErr('');setMode(mode==='signup'?'login':'signup')}}>{mode==='signup'?'Already have an account? Sign in':'New here? Create an account'}</button></form>
}
createRoot(document.getElementById('root')!).render(location.pathname==='/matches'?<Scores/>:<App/>);
if('serviceWorker'in navigator&&import.meta.env.PROD)window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));





function RecordLine({predictions}:{predictions:Prediction[]}){
 const results=predictions.slice(0,20).filter(p=>p.points!==null);
 const firstMiss=results.findIndex(p=>p.points!==10);
 const hits=results.filter(p=>p.points===10).length;
 return results.length?<div className="recordline"><strong>{Math.round(hits*100/results.length)}% exact · {hits}/{results.length}</strong><span>Streak {firstMiss<0?results.length:firstMiss}</span></div>:<p>Accuracy appears after scoring.</p>;
}

function amount(n:number,unit:string){return n+' '+unit+(n===1?'':unit==='six'?'es':'s')}
function ReturnCard({rows,count,dismiss}:{rows:Ball[],count:number,dismiss:()=>void}){
 const [pick,set]=useState<{line:string,ranked:boolean,source:string,seq:number,innings:number}>();
 const [failed,fail]=useState(false);
 useEffect(()=>{
  const ctrl=new AbortController();
  api<{highlight:typeof pick}>('/matches/demo/recap?since='+(rows[0].seq-1)+'&through='+rows.at(-1)!.seq,{signal:ctrl.signal})
   .then(x=>set(x.highlight)).catch(()=>{if(!ctrl.signal.aborted)fail(true)});
  return()=>ctrl.abort()
 },[rows]);
 const groups=Array.from(new Set(rows.map(b=>b.innings)));
 return <section className="card catchup" aria-label="What did I miss?">
 <button onClick={dismiss} aria-label="Dismiss recap">×</button>
 <h2>What did I miss?</h2>
 <p role="status">Recovered {count} {count===1?'delivery':'deliveries'}{count>rows.length?' · showing the last '+rows.length:''}</p>
 {groups.map(i=>{
 const part=rows.filter(b=>b.innings===i),sum=part.reduce((n,b)=>n+b.runs,0);
 return <div className="return-row" key={i}><strong>{part[0].score.batting} · Innings {i}</strong>  +{amount(sum,'run')} · {amount(part.filter(b=>b.isWicket).length,'wicket')} · {amount(part.filter(b=>b.batRuns===4).length,'four')} · {amount(part.filter(b=>b.batRuns===6).length,'six')}</div>
 })}
 {pick?<p><strong>{pick.ranked?'Gemini pick · ':''}{pick.source==='gemini'?'Gemini':pick.source==='deterministic'?'Scorecard':'Local AI'} · #{pick.seq}</strong> {pick.line}</p>:<p>{failed?'Highlight unavailable. All recovered scores are below.':'Selecting a highlight…'}</p>}
 <details><summary>View missed deliveries</summary>{rows.map(b=><div className="fall" key={b.seq}><b>#{b.seq}</b><span>{b.bowler} to {b.batter} · {ballLabel(b)}</span><strong>{b.score.runs}/{b.score.wickets}</strong></div>)}</details>
 </section>
}

