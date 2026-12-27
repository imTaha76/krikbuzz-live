import EmbeddedPostgres from 'embedded-postgres';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
const dir=await mkdtemp(join(tmpdir(),'krikbuzz-pg-'));
const pg=new EmbeddedPostgres({databaseDir:join(dir,'db'),user:'krikbuzz',password:'local-test-password',port:Number(process.env.TEST_PG_PORT||55432),persistent:false,onLog:msg=>console.log('[postgres]',msg.trim()),postgresFlags:['-k','','-h','127.0.0.1'],onError:console.error,initdbFlags:['--locale=C','--encoding=UTF8']});
const env={...process.env,DATABASE_URL:'postgresql://krikbuzz:local-test-password@127.0.0.1:'+(process.env.TEST_PG_PORT||55432)+'/krikbuzz?schema=public',JWT_SECRET:'local-test-secret-only-32-bytes-long',ADMIN_EMAIL:'admin@local.test',ADMIN_PASSWORD:'local-test-admin-password',PORT:process.env.TEST_PORT||3300,BASE_URL:'http://127.0.0.1:'+(process.env.TEST_PORT||3300),REDIS_URL:process.env.TEST_REDIS_URL||'',GEMINI_API_KEY:'',VAPID_PUBLIC_KEY:'',VAPID_PRIVATE_KEY:'',SIMULATOR_DISABLED:'0',AI_WORKER_DISABLED:'0',BALL_INTERVAL_MS:'2500',SIMULATOR_ALWAYS_ON:'0',SIMULATOR_IDLE_MS:'12000'};
let server,second,pgStarted=false;
const run=(args,extra={})=>{const r=spawnSync(process.execPath,args,{env:{...env,...extra},stdio:'inherit'});if(r.status!==0)throw Error('Failed: '+args.join(' '))};
try{
 if(!process.argv.includes('--isolated-gate')){await pg.initialise();await pg.start();pgStarted=true;await pg.createDatabase('krikbuzz');}run(['node_modules/prisma/build/index.js','migrate','deploy']);
 if(env.REDIS_URL){const {createClient}=await import('redis');const probe=createClient({url:env.REDIS_URL});await probe.connect();const version=(await probe.info('server')).match(/redis_version:([^\r\n]+)/)?.[1];console.log('Broker version',version);await probe.quit();if(!version?.startsWith('7.'))throw Error('Redis 7 required')}
 if(process.argv.includes('--churn'))run(['--expose-gc','tests/churn.js']);else{server=spawn(process.execPath,['server/index.js'],{env,stdio:'inherit'});
 await ready(env.BASE_URL);
 if(env.REDIS_URL){second=spawn(process.execPath,['server/index.js'],{env:{...env,PORT:String(Number(env.PORT)+1),SIMULATOR_DISABLED:'1',AI_WORKER_DISABLED:'1'},stdio:'inherit'});await ready('http://127.0.0.1:'+(Number(env.PORT)+1));}
 if(process.argv.includes('--serve')){console.log('Local preview: '+env.BASE_URL);await new Promise(r=>process.on('SIGINT',r));}
 else{run(['tests/idle.js'],second?{SECOND_URL:'http://127.0.0.1:'+(Number(env.PORT)+1)}:{});run(['--test','tests/contract.test.js'],second?{SECOND_URL:'http://127.0.0.1:'+(Number(env.PORT)+1)}:{});run(['tests/load.js'],second?{SECOND_URL:'http://127.0.0.1:'+(Number(env.PORT)+1)}:{});if(process.env.BROWSER_TEST==='1')run(['tests/browser.js']);}
}}finally{server?.kill('SIGTERM');second?.kill('SIGTERM');await new Promise(r=>setTimeout(r,700));if(pgStarted&&process.platform==='win32'){spawnSync('node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe',['stop','-m','fast','-D',join(dir,'db'),'-w'],{timeout:10000});await new Promise(r=>setTimeout(r,600));}else if(pgStarted)await pg.stop().catch(()=>{});await rm(dir,{recursive:true,force:true});}
async function ready(url){for(let i=0;i<100;i++){try{if((await fetch(url+'/api/health')).ok)return}catch{}await new Promise(r=>setTimeout(r,200))}throw Error('Server failed to start')}




