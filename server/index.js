import {monitor} from './monitor.js';
import {scoreboard} from './scoreboard.js';
import 'dotenv/config';
import {capacity} from './provider.js';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {PrismaClient} from '@prisma/client';
import {createServer} from 'node:http';
import {WebSocketServer,WebSocket} from 'ws';
import {createClient} from 'redis';
import {z} from 'zod';
import webpush from 'web-push';
import {resolve} from 'node:path';
import {existsSync} from 'node:fs';
import {TEAMS,newInnings,advance,predictionWindow,bucketOf,pointsFor,ballEvent} from './engine.js';
import {recap,commentary,commentaryOptions,moderate,groundedAnswer,inningsSummary,aiEnabled} from './ai.js';

const db=new PrismaClient({transactionOptions:{maxWait:10000,timeout:12000}}), secret=process.env.JWT_SECRET;
if(!secret||secret.length<32)throw Error('JWT_SECRET must have at least 32 characters');
const interval=Math.min(3000,Math.max(500,Number(process.env.BALL_INTERVAL_MS)||2500));
const app=express(), server=createServer(app), wss=new WebSocketServer({noServer:true,maxPayload:4096});
app.disable('x-powered-by');
if(process.env.TRUST_PROXY==='1')app.set('trust proxy',1);
app.use(helmet({contentSecurityPolicy:{directives:{'connect-src':["'self'",'ws:','wss:'],'img-src':["'self'",'data:'],'style-src':["'self'","'unsafe-inline'"]}}}));
app.use('/api',(_,res,next)=>{res.set('Cache-Control','no-store');next()});
app.use(express.json({limit:'16kb'}));
const fail=(status,message)=>Object.assign(Error(message),{status});
const parse=(schema,body)=>{const v=schema.safeParse(body);if(!v.success)throw fail(400,v.error.issues[0].message);return v.data;};
const publicUser=({id,email,name,role})=>({id,email,name,role});
const sign=u=>({token:jwt.sign({sub:u.id},secret,{expiresIn:'12h',algorithm:'HS256',issuer:'krikbuzz'}),user:publicUser(u)});
async function auth(req,res,next){
 try{const token=req.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];if(!token)throw Error();
 const payload=jwt.verify(token,secret,{algorithms:['HS256'],issuer:'krikbuzz'});req.user=await db.user.findUnique({where:{id:payload.sub}});if(!req.user)throw Error();next();}
 catch{next(fail(401,'Authentication required'));}
}
const admin=(req,res,next)=>req.user.role==='admin'?next():next(fail(403,'Admin access required'));
const authLimit=rateLimit({windowMs:60000,limit:30,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Too many authentication requests'}});
const credentials=z.object({email:z.string().trim().email().max(254).transform(x=>x.toLowerCase()),password:z.string().min(8).max(72).refine(x=>Buffer.byteLength(x)<=72,'Password too long')});
app.get('/api/admin/ai',auth,admin,(_,res)=>res.json(capacity()));
app.get('/api/live',scoreboard);
app.get('/api/clock',(_,res)=>res.set('Cache-Control','no-store').json({now:Date.now()}));
app.get('/api/health',(_,res)=>res.json({status:'ok'}));
app.post('/api/auth/signup',authLimit,async(req,res)=>{
 const {email,password,name}=parse(credentials.extend({name:z.string().trim().min(2).max(40)}),req.body);
 if(await db.user.findUnique({where:{email}}))throw fail(409,'Email already registered');
 const user=await db.user.create({data:{email,name,passwordHash:await bcrypt.hash(password,12),role:'fan'}});res.status(201).json(sign(user));
});
app.post('/api/auth/login',authLimit,async(req,res)=>{
 const {email,password}=parse(credentials,req.body),user=await db.user.findUnique({where:{email}});
 if(!(await bcrypt.compare(password,user?.passwordHash||dummyHash))||!user)throw fail(401,'Invalid email or password');
 res.json(sign(user));
});
const dummyHash=await bcrypt.hash(crypto.randomUUID(),12);
const requireMatch=async(id)=>{const m=await db.match.findUnique({where:{id}});if(!m)throw fail(404,'Match not found');return m;};
const sinceParam=x=>{if(x!=null&&(typeof x!=='string'||!/^\d{1,10}$/.test(x)))throw fail(400,'Invalid since sequence');const n=Number(x??0);if(!Number.isSafeInteger(n)||n<0||n>2147483647)throw fail(400,'Invalid since sequence');return n;};
const matchView=m=>({id:m.id,title:'India vs Australia',status:'live',format:'T20',venue:'Krikbuzz Arena • Demo simulation',teams:TEAMS.map(({code,name})=>({code,name})),seq:m.seq,score:m.state,predictionWindow:predictionWindow(m.state),interval,aiEnabled});
// Only demand for the match wakes the simulator. Health probes do not.
const grace=Math.max(12000,Number(process.env.SIMULATOR_IDLE_MS)||45000);
let activeUntil=0,announced=0;
const wanted=()=>process.env.SIMULATOR_ALWAYS_ON==='1'||Date.now()<activeUntil;
function attendance(remote=false){
 const now=Date.now();
 activeUntil=now+grace;
 if(!remote){

  if(pub?.isReady&&now-announced>=4000){
   announced=now;
   pub.publish('krikbuzz:events',JSON.stringify({origin:instance,id:'demo',event:{type:'attendance'}})).catch(()=>{});
  }
 }
}
app.use('/api/matches',(req,res,next)=>{if(req.path==='/'||req.path==='/demo'||req.path.startsWith('/demo/'))attendance();next()});
app.get('/api/matches',async(_,res)=>res.json({matches:(await db.match.findMany()).map(matchView)}));
app.get('/api/matches/:id',async(req,res)=>res.json(matchView(await requireMatch(req.params.id))));
app.get('/api/matches/:id/balls',async(req,res)=>{
 const m=await requireMatch(req.params.id),since=sinceParam(req.query.since);
 // Keep the original JSON contract and freeze the high-water mark across pages.
 let cursor=since,first=true;
 res.type('json');
 try{
  while(cursor<m.seq&&!res.destroyed){
   const page=await db.ball.findMany({where:{matchId:m.id,seq:{gt:cursor,lte:m.seq}},orderBy:{seq:'asc'},take:128});
   if(!page.length||res.destroyed)break;
   const data=(first?'{"balls":[':',')+page.map(b=>JSON.stringify(ballEvent(b))).join(',');
   first=false;cursor=page.at(-1).seq;
   if(!res.write(data)&&!res.destroyed)await new Promise(resolve=>{
    const finish=()=>{res.off('close',finish);res.off('drain',finish);resolve()};
    res.once('close',finish);res.once('drain',finish);
   });
  }
  if(!res.destroyed)res.end(first?'{"balls":[]}':']}');
 }catch(error){if(res.headersSent)res.destroy();else throw error}
});
app.get('/api/matches/:id/recent',async(req,res)=>{
 const m=await requireMatch(req.params.id); const balls=await db.ball.findMany({where:{matchId:m.id,seq:{lte:m.seq}},orderBy:{seq:'desc'},take:30});
 const summaries=await db.summary.findMany({where:{matchId:m.id},orderBy:{innings:'desc'},take:2});
 res.json({match:matchView(m),balls:balls.reverse().map(ballEvent),summaries});
});

let pub,sub;
const peers=new Map(),hubs=new Map();
function safeSend(ws,event){if(ws.readyState!==WebSocket.OPEN)return;if(ws.bufferedAmount>1024*1024){ws.close(1013,'Reconnect to replay');return;}ws.send(typeof event==='string'?event:JSON.stringify(event));}
function broadcast(id,event){const payload=JSON.stringify(event);for(const [ws,p] of peers){if(p.id===id)safeSend(ws,payload);}}
async function pump(id){
 const hub=hubs.get(id);if(!hub)return;
 if(hub.running){hub.again=true;return;}
 hub.running=true;
 try{do{hub.again=false;let found;do{
 found=await db.ball.findMany({where:{matchId:id,seq:{gt:hub.cursor}},orderBy:{seq:'asc'},take:500});
 for(const b of found){hub.cursor=b.seq;const event=ballEvent(b),wire=JSON.stringify(event);
 for(const [ws,p] of peers){if(p.id!==id)continue;if(p.replaying){if(p.buffer.length<500)p.buffer.push(event);else ws.close(1013,'Replay buffer exceeded');}else if(b.seq>p.last){safeSend(ws,wire);p.last=b.seq;}}}
 }while(found.length===500);}while(hub.again);}catch(e){console.error('Replay pump',e.message);}finally{hub.running=false;}
}
async function dispatch(id,event){if(event.type==='attendance'){attendance(true);return}if(event.type==='tick')await pump(id);else broadcast(id,event);}
async function publish(id,event){
 await dispatch(id,event);
 if(pub?.isReady)pub.publish('krikbuzz:events',JSON.stringify({origin:instance,id,event})).catch(e=>console.error('Redis publish',e.message));
}
const instance=crypto.randomUUID();
if(process.env.REDIS_URL){
 pub=createClient({url:process.env.REDIS_URL,socket:{connectTimeout:3000,reconnectStrategy:n=>Math.min(2000,100*n+100)}});
 sub=pub.duplicate();for(const c of [pub,sub])c.on('error',e=>console.error('Redis',e.message));
 await Promise.all([pub.connect(),sub.connect()]);
 await sub.subscribe('krikbuzz:events',raw=>{try{const m=JSON.parse(raw);if(m.origin!==instance)void dispatch(m.id,m.event);}catch{}});
}
server.on('upgrade',(req,socket,head)=>{
 try{const u=new URL(req.url,'http://localhost');if(u.pathname!=='/ws')throw Error();if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)throw Error();
 const id=u.searchParams.get('matchId')||'demo';if(id.length>128)throw Error();const since=sinceParam(u.searchParams.get('since'));
 wss.handleUpgrade(req,socket,head,ws=>{void attach(ws,id,since);});}
 catch{socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');socket.destroy();}
});
async function attach(ws,id,since){
 if(id==='demo')attendance();
 const p={id,last:since,replaying:true,buffer:[],alive:true};peers.set(ws,p);
 ws.on('close',()=>{peers.delete(ws);if(id==='demo')attendance()});ws.on('error',()=>ws.terminate());ws.on('pong',()=>p.alive=true);
 try{
 const m=await requireMatch(id);if(since>m.seq){ws.close(1008,'Sequence ahead of match');return;}
 let cursor=since;
 if(since===m.seq){p.replaying=false;for(const b of p.buffer)if(b.seq>p.last){safeSend(ws,b);p.last=b.seq}p.buffer=[];safeSend(ws,{type:'ready',seq:p.last});return;}
 while(cursor<m.seq&&ws.readyState===WebSocket.OPEN){
 const batch=await db.ball.findMany({where:{matchId:id,seq:{gt:cursor,lte:m.seq}},orderBy:{seq:'asc'},take:500});
 if(!batch.length)throw Error('Missing persisted sequence');
 for(const b of batch){if(ws.readyState!==WebSocket.OPEN)return;while(ws.bufferedAmount>512*1024){await new Promise(r=>setTimeout(r,15));if(ws.readyState!==WebSocket.OPEN)return}if(b.seq!==cursor+1)throw Error('Sequence gap');safeSend(ws,ballEvent(b));cursor=b.seq;}
 }
 p.last=cursor;
 // Backfill the gap even if the local hub had not observed a remote notification yet.
 const tail=await db.ball.findMany({where:{matchId:id,seq:{gt:cursor}},orderBy:{seq:'asc'},take:500});
 for(const b of tail){safeSend(ws,ballEvent(b));p.last=b.seq;}
 if(ws.readyState!==WebSocket.OPEN)return;
 for(const b of p.buffer.sort((a,b)=>a.seq-b.seq))if(b.seq>p.last){safeSend(ws,b);p.last=b.seq;}
 p.buffer=[];p.replaying=false;safeSend(ws,{type:'ready',seq:p.last});
 }catch(e){ws.close(1011,'Replay unavailable');}
}
const heartbeat=setInterval(()=>{for(const [ws,p] of peers){if(!p.alive)ws.terminate();else{p.alive=false;ws.ping();}}},20000);
const repair=setInterval(()=>{if(peers.size)attendance();if(peers.size)for(const id of hubs.keys())void pump(id);},process.env.REDIS_URL?750:3000);

const predictionSchema=z.object({innings:z.number().int().positive(),over:z.number().int().min(1).max(20),bucket:z.enum(['0-5','6-10','11+'])});
const lockMatch=async(tx,id)=>{await tx.$queryRaw`SELECT id FROM "Match" WHERE id = ${id} FOR UPDATE`;const m=await tx.match.findUnique({where:{id}});if(!m)throw fail(404,'Match not found');return m;};
app.post('/api/matches/:id/predictions',auth,async(req,res)=>{
 const v=parse(predictionSchema,req.body),id=req.params.id;
 const prediction=await db.$transaction(async tx=>{
 const m=await lockMatch(tx,id),w=predictionWindow(m.state);
 if(v.innings!==w.innings||v.over!==w.over)throw fail(409,'Prediction window closed or not yet open');
 const existing=await tx.prediction.findUnique({where:{matchId_userId_innings_over:{matchId:id,userId:req.user.id,innings:v.innings,over:v.over}}});
 if(existing)throw fail(409,'Already predicted for this over');
 return tx.prediction.create({data:{...v,matchId:id,userId:req.user.id}});
 });res.status(201).json({prediction});
});
app.get('/api/matches/:id/predictions',auth,async(req,res)=>{await requireMatch(req.params.id);res.json({predictions:await db.prediction.findMany({where:{matchId:req.params.id,userId:req.user.id},orderBy:{createdAt:'desc'},take:20})});});
async function leaderboard(id){
 const rows=await db.prediction.groupBy({by:['userId'],where:{matchId:id,points:{not:null}},_sum:{points:true},_count:{_all:true},orderBy:[{_sum:{points:'desc'}},{userId:'asc'}],take:100});
 const users=await db.user.findMany({where:{id:{in:rows.map(x=>x.userId)}},select:{id:true,name:true}});
 return rows.map((r,i)=>({rank:i+1,userId:r.userId,name:users.find(u=>u.id===r.userId)?.name||'Fan',points:r._sum.points||0,predictions:r._count._all}));
}
app.get('/api/matches/:id/leaderboard',async(req,res)=>{await requireMatch(req.params.id);res.json({leaderboard:await leaderboard(req.params.id)});});
const chatShape=c=>({id:c.id,matchId:c.matchId,userId:c.userId,name:c.user.name,text:c.text,createdAt:c.createdAt});
app.get('/api/matches/:id/chat',async(req,res)=>{await requireMatch(req.params.id);res.json({messages:(await db.chat.findMany({where:{matchId:req.params.id},include:{user:{select:{name:true}}},orderBy:{createdAt:'desc'},take:60})).reverse().map(chatShape)});});
async function chatLimit(userId){
 await db.$transaction(async tx=>{
 await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId} FOR UPDATE`;
 const [{now}]=await tx.$queryRawUnsafe('SELECT clock_timestamp() AS now');const date=new Date(now.getTime()-10000);
 await tx.chatAttempt.deleteMany({where:{userId,createdAt:{lt:date}}});
 if(await tx.chatAttempt.count({where:{userId,createdAt:{gte:date}}})>=5)throw fail(429,'Maximum 5 messages per 10 seconds');
 await tx.chatAttempt.create({data:{userId,createdAt:now}});
 });
}
app.post('/api/matches/:id/chat',auth,async(req,res)=>{
 const {text}=parse(z.object({text:z.string().trim().min(1).max(280)}),req.body);await requireMatch(req.params.id);await chatLimit(req.user.id);
 const decision=await moderate(text);if(!decision.allowed)throw fail(decision.source==='unavailable'?503:422,decision.source==='unavailable'?'Moderation temporarily unavailable':'Message blocked by moderation');
 const c=await db.chat.create({data:{matchId:req.params.id,userId:req.user.id,text},include:{user:{select:{name:true}}}});
 const message={...chatShape(c),moderationSource:decision.source};await publish(req.params.id,{type:'chat',message});res.status(201).json({message});
});
app.get('/api/matches/demo/recap',rateLimit({windowMs:60000,limit:12}),async(req,res)=>{
 const {since,through}=parse(z.object({since:z.string().regex(/^\d{1,10}$/),through:z.string().regex(/^\d{1,10}$/)}),req.query);
 const first=sinceParam(since),last=sinceParam(through);
 if(first>=last||last-first>100)throw fail(400,'Select one to 100 deliveries');
 const rows=await db.ball.findMany({where:{matchId:'demo',seq:{gt:first,lte:last}},orderBy:{seq:'asc'},select:{seq:true,innings:true,bowler:true,batter:true,extra:true,batRuns:true,runs:true,isWicket:true,commentary:true,commentarySource:true}});
 if(rows.length!==last-first)throw fail(404,'Replay unavailable');
 res.json({highlight:await recap(rows)});
});
app.post('/api/matches/:id/ask',rateLimit({windowMs:60000,limit:60,message:{error:'Too many questions'}}),async(req,res)=>{
 const {question}=parse(z.object({question:z.string().trim().min(1).max(300)}),req.body),m=await requireMatch(req.params.id);
 res.json({...await groundedAnswer(question,m.state,async()=> (await db.ball.findFirst({where:{matchId:m.id,innings:m.state.fixture*2-1},orderBy:{seq:'asc'},select:{createdAt:true}}))?.createdAt),asOfSeq:m.seq});
});
const pushEnabled=Boolean(process.env.VAPID_PUBLIC_KEY&&process.env.VAPID_PRIVATE_KEY);
if(pushEnabled)webpush.setVapidDetails(process.env.VAPID_SUBJECT||'mailto:admin@example.com',process.env.VAPID_PUBLIC_KEY,process.env.VAPID_PRIVATE_KEY);
app.get('/api/push/key',(_,res)=>res.json({publicKey:pushEnabled?process.env.VAPID_PUBLIC_KEY:null}));
app.post('/api/push/subscribe',auth,rateLimit({windowMs:60000,limit:5}),async(req,res)=>{
 if(!pushEnabled)throw fail(503,'Push requires VAPID credentials');
 const payload=parse(z.object({endpoint:z.string().url().max(2048),keys:z.object({p256dh:z.string().regex(/^[A-Za-z0-9_-]{87}=?$/),auth:z.string().regex(/^[A-Za-z0-9_-]{22}={0,2}$/)})}),req.body);
 const u=new URL(payload.endpoint);
 if(u.protocol!=='https:'||u.username||u.password||u.port||!['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com','wns.windows.com'].some(h=>u.hostname===h||u.hostname.endsWith('.'+h)))throw fail(400,'Unsupported push provider');
 await db.subscription.upsert({where:{endpoint:payload.endpoint},create:{endpoint:payload.endpoint,userId:req.user.id,payload},update:{userId:req.user.id,payload}});try{await webpush.sendNotification(payload,JSON.stringify({title:'Krikbuzz Live',body:'Test successful. Wicket alerts are on.',tag:'test'}),{TTL:60,timeout:8000,urgency:'high'});}catch(e){console.warn('Push test failed',e.statusCode||e.code);throw fail(502,'Push test failed. Reset site notification permission and retry.')}res.status(201).json({ok:true});
});
app.delete('/api/push/subscribe',auth,async(req,res)=>{const {endpoint}=parse(z.object({endpoint:z.string().url()}),req.body);await db.subscription.deleteMany({where:{endpoint,userId:req.user.id}});res.json({ok:true});});
// Expiring per-wicket acknowledgements contain no endpoint, user ID or device ID.
const receipts=new Map();
app.post('/api/push/receipt',rateLimit({windowMs:60000,limit:60}), (req,res)=>{
 const seq=receipts.get(req.body?.receipt);
 if(seq){receipts.delete(req.body.receipt);console.info('Wicket displayed by service worker',seq)}
 res.sendStatus(204);
});
async function wicketPush(ball){
 if(!pushEnabled||!ball.isWicket)return;
 const receipt=crypto.randomUUID();
 receipts.set(receipt,ball.seq);setTimeout(()=>receipts.delete(receipt),120000).unref();
 const data=JSON.stringify({receipt,tag:'ball-'+ball.seq,title:'Demo wicket! '+ball.batter,body:ball.score.batting+' '+ball.score.runs+'/'+ball.score.wickets+' ('+ball.score.overs+')'});
 let cursor,accepted=0;
 for(;;){
  const batch=await db.subscription.findMany({where:cursor?{endpoint:{gt:cursor}}:{},orderBy:{endpoint:'asc'},take:30});
  await Promise.allSettled(batch.map(async s=>{
   try{await webpush.sendNotification(s.payload,data,{TTL:60,timeout:8000,urgency:'high'});accepted++}
   catch(e){console.warn('Wicket push failed',e.statusCode||e.code);if([404,410].includes(e.statusCode))await db.subscription.deleteMany({where:{endpoint:s.endpoint}})}
  }));
  if(batch.length<30)break;
  cursor=batch.at(-1).endpoint;
 }
 console.info('Wicket push accepted',ball.seq,accepted);
}
let due=0;
async function simulate(id,manual=false){
 const outcome=await db.$transaction(async tx=>{
 const m=await lockMatch(tx,id);
 if(!manual&&m.lastDelivery&&Date.now()-m.lastDelivery.getTime()<interval-75)return null;
 const {state,settled,delivery}=advance(m.state);
 const b=await tx.ball.create({data:{matchId:id,seq:m.seq+1,...delivery}});
 await tx.match.update({where:{id},data:{seq:b.seq,state,lastDelivery:new Date()}});
 // Predictions for overs skipped by an early all-out/chase completion are void, not scored.
 if(settled){const actual=bucketOf(settled.runs);for(const bucket of ['0-5','6-10','11+'])await tx.prediction.updateMany({where:{matchId:id,innings:settled.innings,over:settled.over,bucket,points:null},data:{points:pointsFor(bucket,actual)}});}
 if(state.ended)await tx.prediction.deleteMany({where:{matchId:id,innings:state.innings,over:{gt:delivery.over},points:null}});
 return {b,settled};
 });
 if(!outcome){due=Date.now()+250;return null;}
 due=Date.now()+interval-75;aiDue=true;
 if(outcome.b.score.ended)summaryDue=true;
 await publish(id,{type:'tick'});
 if(outcome.settled){void leaderboard(id).then(board=>publish(id,{type:'leaderboard',leaderboard:board})).catch(console.error);}
 void wicketPush(outcome.b).catch(console.error);
 return ballEvent(outcome.b);
}
app.post('/api/matches/:id/simulate',auth,admin,async(req,res)=>res.json({ball:await simulate(req.params.id,true)}));

let working=false,aiDue=true,summaryDue=true,summaryCheck=0;
async function aiWork(){
 if(working||!wanted()||(!aiDue&&!summaryDue&&Date.now()<summaryCheck))return;working=true;aiDue=false;
 try{
 const pending=await db.ball.findMany({where:{commentary:null},orderBy:{createdAt:'asc'},take:12,select:{matchId:true,seq:true,innings:true,over:true,ball:true,batter:true,bowler:true,isLegal:true,isWicket:true,batRuns:true,runs:true,extra:true}});if(pending.length===12)aiDue=true;
 await Promise.all(pending.map(async b=>{
 const result=await commentary(b);
 const updated=await db.ball.updateMany({where:{matchId:b.matchId,seq:b.seq,commentary:null},data:{commentary:result.text,commentarySource:result.source}});
 if(updated.count)await publish(b.matchId,{type:'commentary',seq:b.seq,commentary:result.text,source:result.source});
 }));
 // Summaries are a separately recoverable job, so a crash after commentary cannot lose them.
 if(!summaryDue&&Date.now()<summaryCheck)return;summaryDue=false;summaryCheck=Date.now()+120000;
 const completed=await db.$queryRaw`SELECT b."matchId",b.innings,b.score FROM "Ball" b WHERE b.score->>'ended'='true' AND NOT EXISTS (SELECT 1 FROM "Summary" s WHERE s."matchId"=b."matchId" AND s.innings=b.innings) ORDER BY b.seq LIMIT 4`;
 if(completed.length===4)summaryDue=true;
 await Promise.all(completed.map(async b=>{const summary=await inningsSummary(b.score);const r=await db.summary.createMany({data:[{matchId:b.matchId,innings:b.innings,...summary}],skipDuplicates:true});if(r.count)await publish(b.matchId,{type:'summary',innings:b.innings,...summary});}));
 }catch(e){aiDue=true;console.error('AI worker',e.message);}finally{working=false;}
}
monitor(app,db,peers,()=>!pub?'Single instance':pub.isReady&&sub?.isReady?'Connected':'Reconnecting',interval,wanted);
app.use('/api',(_,res)=>res.status(404).json({error:'Unknown endpoint'}));
if(existsSync(resolve('dist/index.html'))){app.use(express.static(resolve('dist')));app.get(/.*/,(_,res)=>res.sendFile(resolve('dist/index.html')));}
app.use((err,req,res,next)=>{if(res.headersSent)return next(err);const status=err.code==='P2002'?409:err.status||500;if(status===500)console.error(err);res.status(status).json({error:status===500?'Internal server error':err.code==='P2002'?'Already exists':err.message});});

const cleanup=setInterval(()=>wanted()&&void db.chatAttempt.deleteMany({where:{createdAt:{lt:new Date(Date.now()-3600000)}}}).catch(()=>{}),3600000);cleanup.unref();
await db.match.upsert({where:{id:'demo'},create:{id:'demo',state:newInnings()},update:{}});
if(process.env.ADMIN_EMAIL&&process.env.ADMIN_PASSWORD){
 const email=process.env.ADMIN_EMAIL.toLowerCase();if(process.env.ADMIN_PASSWORD.length<12||Buffer.byteLength(process.env.ADMIN_PASSWORD)>72)throw Error('Admin password must be at least 12 characters');
 const existing=await db.user.findUnique({where:{email}});if(existing&&existing.role!=='admin')throw Error('Admin email belongs to a fan; choose a different email');
 if(!existing)await db.user.create({data:{email,name:'Match admin',role:'admin',passwordHash:await bcrypt.hash(process.env.ADMIN_PASSWORD,12)}});
}
for(const m of await db.match.findMany())hubs.set(m.id,{cursor:m.seq,running:false,again:false});
let ticking=false;
console.info('Worker roles',JSON.stringify({port:process.env.PORT,simulator:process.env.SIMULATOR_DISABLED!=='1',ai:process.env.AI_WORKER_DISABLED!=='1'}));
const tick=async()=>{if(ticking||!wanted()||Date.now()<due)return;ticking=true;try{await simulate('demo');}catch(e){console.error('Simulator',e.message);}finally{ticking=false;}};
const timer=process.env.SIMULATOR_DISABLED==='1'?null:setInterval(tick,100);
const aiTimer=process.env.AI_WORKER_DISABLED==='1'?null:setInterval(aiWork,700);
server.listen(Number(process.env.PORT)||3000,'0.0.0.0',()=>console.log('Krikbuzz Live ready on '+(process.env.PORT||3000)+'; Gemini '+(aiEnabled?'enabled':'fallback')));
async function stop(){clearInterval(timer);clearInterval(aiTimer);clearInterval(heartbeat);clearInterval(repair);for(const ws of peers.keys())ws.terminate();server.close();await Promise.allSettled([pub?.quit(),sub?.quit(),db.$disconnect()]);process.exit(0);}
process.on('SIGTERM',stop);process.on('SIGINT',stop);



