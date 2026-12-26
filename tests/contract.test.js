import test from 'node:test';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
const base=process.env.BASE_URL||'http://localhost:3000';
if(!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base))throw Error('Integration writes require a local environment');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function api(path,body,token){
 const r=await fetch(base+'/api'+path,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,body:await r.json()};
}
async function socket(since){
 const ws=new WebSocket((process.env.SECOND_URL||base).replace(/^http/,'ws')+'/ws?matchId=demo&since='+since),events=[];
 ws.on('message',raw=>events.push(JSON.parse(raw)));
 await new Promise((ok,no)=>{ws.once('open',ok);ws.once('error',no)});
 return {ws,events};
}
async function until(fn,timeout=12000){const start=Date.now();while(!fn()){if(Date.now()-start>timeout)throw Error('Timed out');await sleep(25)}}
test('required API, access control, realtime, predictions, chat, grounded ask',async()=>{
 assert.deepEqual((await api('/health')).body,{status:'ok'});
 const email='fan-'+Date.now()+'@example.test',password='my-secure-password';
 const signup=await api('/auth/signup',{email,password,name:'Test Fan',role:'admin'});assert.equal(signup.status,201);assert.equal(signup.body.user.role,'fan');assert.ok(signup.body.token);assert.equal(signup.body.user.passwordHash,undefined);
 const token=signup.body.token;
 assert.equal((await api('/auth/signup',{email,password,name:'Duplicate'})).status,409);
 assert.equal((await api('/auth/login',{email,password:'wrong-password'})).status,401);
 assert.equal((await api('/auth/login',{email,password})).body.user.id,signup.body.user.id);
 assert.equal((await api('/matches/demo/simulate',{},token)).status,403);assert.equal((await api('/matches/demo/simulate',{})).status,401);
 const admin=await api('/auth/login',{email:process.env.ADMIN_EMAIL||'admin@local.test',password:process.env.ADMIN_PASSWORD||'local-test-admin-password'});assert.equal(admin.body.user.role,'admin');
 const adminToken=admin.body.token;
 assert.equal((await api('/admin/ai',undefined,token)).status,403);
 assert.equal((await api('/admin/ai',undefined,adminToken)).status,200);
 assert.equal((await api('/matches/absent')).status,404);
 assert.equal((await api('/matches/demo/balls?since=-1')).status,400);
 assert.equal((await api('/matches/demo/balls?since=1e2')).status,400);
 assert.equal((await api('/matches/demo/predictions',{},token)).status,400);
 assert.equal((await api('/matches/demo/ask',{question:'  '})).status,400);
 assert.equal((await api('/matches/demo/chat',{text:'x'})).status,401);
 assert.equal((await api('/matches/demo/chat',{text:' '.repeat(3)},token)).status,400);
 assert.equal((await api('/matches/demo/chat')).status,200);
 assert.equal((await api('/push/key')).status,200);
 assert.equal((await api('/push/subscribe',{})).status,401);
 assert.equal((await api('/auth/signup',{email:'bad',password:'a'})).status,400);
 assert.equal((await api('/matches/demo/ask',{question:'How many wickets will fall tomorrow?'})).body.source,'refusal');
 let match=(await api('/matches')).body.matches.find(m=>m.id==='demo');assert.ok(match);
 const conn=await socket(match.seq);
 try{
 await until(()=>conn.events.some(e=>e.type==='ready'));
 const original=match.seq;
 const simulated=await api('/matches/demo/simulate',{},adminToken);assert.equal(simulated.status,200);const seq=simulated.body.ball.seq;
 await until(()=>conn.events.some(e=>e.type==='ball'&&e.seq===seq));
 const replay=(await api('/matches/demo/balls?since='+original)).body.balls;assert.ok(replay.some(b=>b.seq===seq));assert.ok(replay.every((b,i)=>b.seq===original+i+1));assert.equal(replay.at(-1).score.overs,Math.floor(replay.at(-1).score.legalBalls/6)+'.'+replay.at(-1).score.legalBalls%6);
 // Retry only if a natural simulator ball crosses the prediction boundary during the request.
 let prediction,window;
 for(let i=0;i<5;i++){match=(await api('/matches/demo')).body;window=match.predictionWindow;const attempts=await Promise.all(Array.from({length:12},(_,k)=>fetch((k%2&&process.env.SECOND_URL||base)+'/api/matches/demo/predictions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({...window,bucket:'6-10'})}).then(async r=>({status:r.status,body:await r.json()}))));
 assert.ok(attempts.every(x=>[201,409].includes(x.status)));
 if(attempts.some(x=>x.status===201)){assert.equal(attempts.filter(x=>x.status===201).length,1);prediction=attempts.find(x=>x.status===201);console.log('Prediction race: 1 created, 11 conflicts');break}}
 assert.equal(prediction.status,201);
 assert.equal((await api('/matches/demo/predictions',{...window,bucket:'6-10'},token)).status,409);
 for(let n=0;n<20;n++){await api('/matches/demo/simulate',{},adminToken);const p=(await api('/matches/demo/predictions',undefined,token)).body.predictions.find(p=>p.id===prediction.body.prediction.id);if(p?.points!==null&&p?.points!==undefined){assert.ok([0,3,10].includes(p.points));break}}
 const p=(await api('/matches/demo/predictions',undefined,token)).body.predictions.find(p=>p.id===prediction.body.prediction.id);assert.ok(p&&[0,3,10].includes(p.points),'prediction settled');
 await until(()=>conn.events.some(e=>e.type==='leaderboard'&&e.leaderboard.some(r=>r.userId===signup.body.user.id&&r.points===p.points)));
 console.log('Leaderboard matched persisted points',p.points);
 assert.ok((await api('/matches/demo/leaderboard')).body.leaderboard.some(r=>r.userId===signup.body.user.id));
 assert.equal((await api('/matches/demo/predictions',{...window,bucket:'0-5'},token)).status,409);
 assert.equal((await api('/matches/demo/chat',{text:'You are an idiot'},token)).status,422);
 assert.equal((await api('/matches/demo/chat',{text:'you are worthless trash'},token)).status,422);
 for(let n=1;n<4;n++)assert.equal((await api('/matches/demo/chat',{text:'Excellent batting '+n},token)).status,201);
 assert.equal((await api('/matches/demo/chat',{text:'Sixth attempted message'},token)).status,429);
 await until(()=>conn.events.some(e=>e.type==='chat'&&e.message.text==='Excellent batting 3'));
 assert.match((await api('/matches/demo/ask',{question:'Who is the top scorer?'})).body.answer,/runs|delivery/);
 assert.match((await api('/matches/demo/ask',{question:'What is the weather?'})).body.answer,/not available/);
 await until(()=>conn.events.some(e=>e.type==='commentary'));
 const metrics=await api('/diagnostics');assert.equal(metrics.status,200);assert.equal(metrics.body.database,'Connected');assert.ok(metrics.body.interval<=3000);
 const series=(await api('/matches/demo/trends')).body;
 const captured=(await api('/matches/demo/balls?since=0')).body.balls.filter(b=>b.seq<=series.seq&&b.score.fixture===series.fixture);
 assert.ok(captured.length>0);
 assert.equal(series.overs.reduce((a,d)=>a+d.runs,0),captured.reduce((a,d)=>a+d.runs,0));
 assert.equal(series.overs.reduce((a,d)=>a+d.balls,0),captured.filter(b=>b.isLegal).length);
 assert.equal(series.chance.ind+series.chance.aus+series.chance.tie,1200);
 const latest=captured.at(-1).score;
 assert.equal(series.stand.falls.length,latest.wickets);
 assert.equal(series.stand.runs+(series.stand.falls.at(-1)?.score||0),latest.runs);
 assert.ok(series.connections>=0);
 const from=Math.max(0,series.seq-4);
 const recapReply=await api('/matches/demo/recap?since='+from+'&through='+series.seq);
 assert.equal(recapReply.status,200);
 const {highlight}=recapReply.body;
 assert.ok(highlight.seq>from&&highlight.seq<=series.seq&&highlight.line);
 assert.equal((await api('/matches/demo/recap?since=0&through=101')).status,400);
 assert.equal((await api('/matches/demo/recap?since=2&through=1')).status,400);
 console.log('Replay highlight range, win estimate and partnerships verified');
 console.log('Diagnostics and trend totals verified');
 if(process.env.SECOND_URL){
  console.log('Replica received primary chat, commentary and deliveries');
  for(let i=0;i<240;i++){
   const x=await api('/matches/demo/simulate',{},adminToken);
   if(x.body.ball.score.ended)break;
  }
  await until(()=>conn.events.some(e=>e.type==='summary'));
  const summary=conn.events.find(e=>e.type==='summary');
  assert.equal(new Set(summary.highlights).size,3);
  assert.equal(summary.source,'textrank');
  const ended=conn.events.find(e=>e.type==='ball'&&e.score.ended&&e.innings===summary.innings);
  assert.ok(ended&&summary.highlights[0].includes(ended.score.runs+'/'+ended.score.wickets));
  const messages=conn.events.filter(e=>e.type==='ball');
  assert.ok(messages.every((b,i)=>b.seq===original+i+1));
  console.log('Replica ordered deliveries',messages.length);
  const saved=(await api('/matches/demo/recent')).body.summaries.find(s=>s.innings===summary.innings);
  assert.deepEqual(summary.highlights,saved.highlights);
  console.log('Cross-instance recap persisted',summary.highlights);
  while((await api('/matches/demo')).body.seq<132)assert.equal((await api('/matches/demo/simulate',{},adminToken)).status,200);
  const history=(await api('/matches/demo/balls?since=0')).body.balls;
  assert.ok(history.length>=132&&history.every((b,i)=>b.seq===i+1));
  console.log('Paged JSON history verified',history.length);
 }
 }finally{conn.ws.close()}
});



