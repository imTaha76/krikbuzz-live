import 'dotenv/config';
import EmbeddedPostgres from 'embedded-postgres';
import {mkdir,readFile,writeFile,access} from 'node:fs/promises';
import {resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
const path=resolve('.local-pg'),port=Number(process.env.LOCAL_PG_PORT||55432),password='local-only-db-password';
await mkdir(path,{recursive:true});
let secret=process.env.JWT_SECRET;
if(!secret){try{secret=await readFile(resolve(path,'jwt-secret'),'utf8')}catch{secret=randomBytes(48).toString('hex');await writeFile(resolve(path,'jwt-secret'),secret,{mode:0o600})}}
const pg=new EmbeddedPostgres({databaseDir:resolve(path,'db'),user:'krikbuzz',password,port,persistent:true,postgresFlags:['-k','','-h','127.0.0.1'],initdbFlags:['--locale=C','--encoding=UTF8'],onLog:()=>{}});
const env={...process.env,DATABASE_URL:'postgresql://krikbuzz:'+password+'@127.0.0.1:'+port+'/krikbuzz?schema=public',JWT_SECRET:secret,REDIS_URL:'',PORT:process.env.PORT||3000};
let child;
try{
 let fresh=false;try{await access(resolve(path,'db/PG_VERSION'))}catch{fresh=true;await pg.initialise()}
 await pg.start();if(fresh)await pg.createDatabase('krikbuzz');
 const migration=spawnSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{env,stdio:'inherit'});if(migration.status!==0)throw Error('Migration failed');
 child=spawn(process.execPath,['server/index.js'],{env,stdio:'inherit'});
 console.log('Persistent local demo: http://localhost:'+env.PORT);
 for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));
 await new Promise((res,rej)=>{child.on('error',rej);child.on('exit',code=>code&&code!==0?rej(Error('Server exited '+code)):res())});
}finally{await pg.stop().catch(()=>{});}
