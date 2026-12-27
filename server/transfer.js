import {PrismaClient} from '@prisma/client';
import {spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';

// Only these application tables are copied, in foreign key order.
const models=['User','Match','Ball','Prediction','Chat','ChatAttempt','Summary','Subscription'];
const opts={timeout:900000,maxWait:20000};
async function signature(tx,name){
 // Table names come exclusively from the constant list above. No data is logged.
 const [row]=await tx.$queryRawUnsafe('SELECT count(*)::int AS n,md5(string_agg(h,\'\' ORDER BY h COLLATE "C")) AS digest FROM (SELECT md5(to_jsonb(t)::text) h FROM "'+name+'" t) a');
 return row;
}
export async function transfer(from,to){
 if(!from||!to||from===to)throw Error('Invalid database pair');
 const source=new PrismaClient({datasourceUrl:from}),dest=new PrismaClient({datasourceUrl:to});
 try{
  return await dest.$transaction(async dst=>{
   await dst.$executeRawUnsafe('SELECT pg_advisory_xact_lock(52841562)');
   await dst.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "_KrikbuzzImport" (id int PRIMARY KEY, finished_at timestamptz DEFAULT now())');
   if((await dst.$queryRawUnsafe('SELECT id FROM "_KrikbuzzImport" WHERE id=1')).length)return 'already verified';
   for(const model of models)if(await dst[model[0].toLowerCase()+model.slice(1)].count())throw Error('Target not empty');
   return source.$transaction(async src=>{
    await src.$executeRawUnsafe('SET TRANSACTION READ ONLY');
    const match=await src.match.findUniqueOrThrow({where:{id:'demo'}});
    if(match.seq!==await src.ball.count({where:{matchId:'demo'}}))throw Error('Incomplete sequence');
    const counts={};
    for(const model of models){

     // Serialize in PostgreSQL. Keep only one bounded text page in Node.
     const order=model==='Ball'?'"matchId","seq"':model==='Summary'?'"matchId","innings"':model==='Subscription'?'"endpoint"':'"id"';
     let offset=0;
     for(;;){
      const [page]=await src.$queryRawUnsafe('SELECT count(*)::int AS n,json_agg(t)::text AS data FROM (SELECT * FROM "'+model+'" ORDER BY '+order+' LIMIT 200 OFFSET $1) t',offset);
      if(!page.n)break;
      await dst.$executeRawUnsafe('INSERT INTO "'+model+'" SELECT * FROM json_populate_recordset(NULL::"'+model+'",$1::json)',page.data);
      offset+=page.n;
      if(page.n<200)break;
     }
     console.info('Copied',model,offset,'RSS MiB',Math.round(process.memoryUsage().rss/1048576));
     const a=await signature(src,model),b=await signature(dst,model);
     if(a.n!==b.n||a.digest!==b.digest)throw Error('Verification mismatch');
     counts[model]=a.n;
    }
    await dst.$executeRawUnsafe('INSERT INTO "_KrikbuzzImport" (id) VALUES (1)');
    return counts;
   },{...opts,isolationLevel:'RepeatableRead'});
  },opts);
 }finally{await Promise.allSettled([source.$disconnect(),dest.$disconnect()])}
}
async function main(){
 const {NEON_DATABASE_URL:target,DATABASE_URL:source,MIGRATION_PAUSE:pause}=process.env;
 if(!target&&pause==='1'){
  createServer((req,res)=>{
   if(req.url==='/api/health'){res.writeHead(200,{'Content-Type':'application/json'});return res.end('{"status":"ok","maintenance":true}')}
   res.writeHead(503,{'Retry-After':'60','Content-Type':'text/plain'});res.end('Moving match data. Please retry shortly.');
  }).listen(Number(process.env.PORT)||3000);
  return;
 }
 if(!target)throw Error('No destination configured');
 const url=new URL(target);
 if(!url.hostname.endsWith('.neon.tech')||url.hostname.includes('-pooler.')||!['postgresql:','postgres:'].includes(url.protocol)||!['require','verify-full'].includes(url.searchParams.get('sslmode')||''))throw Error('Direct secure Neon URL required');
 process.env.DATABASE_URL=target;
 const migrate=spawnSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{stdio:'ignore'});
 if(migrate.status!==0)throw Error('Migration failed');
 if(pause==='1'){
  console.info('Verified transfer',await transfer(source,target));
 }else{
  const targetDb=new PrismaClient({datasourceUrl:target});
  try{if(!(await targetDb.$queryRawUnsafe('SELECT id FROM "_KrikbuzzImport" WHERE id=1')).length)throw Error('Missing verification')}finally{await targetDb.$disconnect()}
 }
 delete process.env.NEON_DATABASE_URL;
 await import('./index.js');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{
 console.error('Cutover stopped. Check direct TLS URL, maintenance mode, migration and empty target.',/^P\d{4}$/.test(e.code)?e.code:'');
 process.exitCode=1;
});
