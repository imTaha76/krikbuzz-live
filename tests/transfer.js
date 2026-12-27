import EmbeddedPostgres from 'embedded-postgres';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {PrismaClient} from '@prisma/client';
import {transfer} from '../server/transfer.js';
import {newInnings,advance} from '../server/engine.js';
import assert from 'node:assert/strict';
const dir=await mkdtemp(join(tmpdir(),'krikbuzz-copy-'));
const port=55476;
const pg=new EmbeddedPostgres({databaseDir:join(dir,'db'),user:'krikbuzz',password:'local-test-password',port,persistent:false,postgresFlags:['-k','','-h','127.0.0.1'],initdbFlags:['--locale=C','--encoding=UTF8']});
const url=name=>'postgresql://krikbuzz:local-test-password@127.0.0.1:'+port+'/'+name;
const source=url('original'),target=url('destination');
let started=false;
const db=new PrismaClient({datasourceUrl:source}),dst=new PrismaClient({datasourceUrl:target});
try{
 await pg.initialise();await pg.start();started=true;
 for(const name of ['original','destination']){
  await pg.createDatabase(name);
  const result=spawnSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{env:{...process.env,DATABASE_URL:url(name)},stdio:'inherit'});
  assert.equal(result.status,0);
 }
 let state=newInnings();const deliveries=[];
 for(let seq=1;seq<=505;seq++){
  const ball=advance(state);state=ball.state;
  deliveries.push({matchId:'demo',seq,...ball.delivery});
 }
 await db.match.create({data:{id:'demo',state,seq:505}});
 await db.ball.createMany({data:deliveries});
 const total=process.env.LARGE_COPY==='1'?55005:505;
 if(total>505){
  await db.$executeRawUnsafe('INSERT INTO "Ball" SELECT (jsonb_populate_record(b,jsonb_build_object(\'seq\',n))).* FROM "Ball" b CROSS JOIN generate_series(506,55005) n WHERE b.seq=505');
  await db.match.update({where:{id:'demo'},data:{seq:total}});
 }
 const {id:userId}=await db.user.create({data:{name:'Test',email:'copy@example.test',passwordHash:'placeholder'}});
 const pair={matchId:'demo',userId};
 await db.chat.create({data:{...pair,text:'Testing'}});
 await db.chatAttempt.create({data:{userId}});
 await db.subscription.create({data:{endpoint:'https://example.test',userId,payload:{test:true}}});
 await db.prediction.create({data:{...pair,innings:1,over:1,bucket:'11+',points:10}});
 await db.summary.create({data:{matchId:'demo',innings:1,highlights:['a','b','c'],source:'test'}});
 await assert.rejects(transfer(target,source),/Target not empty/);
 const counts=await transfer(source,target);
 assert.equal(counts.Ball,total);assert.equal(Object.keys(counts).length,8);
 assert.deepEqual(await db.match.findMany(),await dst.match.findMany());
 assert.equal(await transfer(url('missing'),target),'already verified');
 console.log('COPY PASS',JSON.stringify(counts),'nonempty target refused and restart independent of source');
}finally{
 await db.$disconnect();await dst.$disconnect();
 if(started&&process.platform==='win32'){
 spawnSync('node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe',['stop','-m','fast','-D',join(dir,'db'),'-w'],{timeout:10000});
 }else if(started)await pg.stop().catch(()=>{});
 await rm(dir,{recursive:true,force:true});
}
