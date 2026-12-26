const zone = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'});
function tomorrow(now){
 let a=now,b=now+26*3600000;
 while(b-a>1000){const m=Math.floor((a+b)/2);if(zone.format(m)===zone.format(now))a=m;else b=m;}
 return b;
}
export function classifyQuota(error={},retryHeader='',now=Date.now()){
 const details=Array.isArray(error.details)?error.details:[];
 const labels=details.flatMap(d=>d.violations||[]).map(v=>[v.quotaId,v.quotaMetric].join(' ')).join(' ')+' '+(error.message||'');
 const kind=/per[ _-]?day|daily|\brpd\b/i.test(labels)?'daily':/per[ _-]?(minute|second)|\b(rpm|tpm)\b/i.test(labels)?'rate':'unknown';
 const delay=parseFloat(details.find(d=>d.retryDelay)?.retryDelay)||0;
 const header=/^\d+$/.test(retryHeader)?Number(retryHeader)*1000:Date.parse(retryHeader)-now;
 return {kind,wait:Math.max(0,header||0,delay*1000,kind==='daily'?tomorrow(now)-now:0)};
}
const key=process.env.GEMINI_API_KEY;
const model=process.env.GEMINI_MODEL||'gemini-3.1-flash-lite';
const limit=(name,n)=>{const v=Number(process.env[name]??n);return Number.isSafeInteger(v)&&v>=0?v:n};
const rpm=limit('GEMINI_RPM',8),rpd=limit('GEMINI_RPD',100);
const recent=[],jobs=new Map();
let day='',spent=0,next=0,blocked=0,failures=0,reason='ready',active=0;
export const aiEnabled=Boolean(key);
function reset(now){
 const today=zone.format(now);
 if(day!==today){day=today;spent=0;}
 while(recent.length&&recent[0]<=now-60000)recent.shift();
}
export function capacity(){
 reset(Date.now());
 return {configured:aiEnabled,model,reason:!key?'no-key':Date.now()<blocked?reason:spent>=rpd?'daily budget':recent.length>=rpm?'minute budget':active>=2?'busy':'ready',retryAt:blocked>Date.now()?new Date(blocked).toISOString():null,spent,rpm,rpd};
}
export function backoff(n,base=2000){
 return Math.min(300000,base*2**Math.min(8,n))+Math.floor(Math.random()*1000);
}
// No unbounded wait queue. Interactive requests can use reserved slots. Duplicate jobs share one call.
export async function gemini(prompt,system,task='interactive'){
 const id=JSON.stringify([task,system,prompt]);
 if(jobs.has(id))return jobs.get(id);
 const now=Date.now();reset(now);
 const background=task==='commentary';
 if(!key||now<blocked||active>=2||spent>=rpd||recent.length>=rpm)return null;
 if(background&&(active>0||now<next||recent.length>=Math.ceil(rpm*.6)||spent>=Math.ceil(rpd*.65)))return null;
 if(background)next=now+Math.max(5000,Math.ceil(60000/Math.max(1,rpm*.6)));
 recent.push(now);spent++;active++;
 const run=async()=>{
  try{
   const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent',{
    method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},signal:AbortSignal.timeout(background?3200:4500),
    body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{temperature:background?.55:0,maxOutputTokens:320}})});
   const body=await response.json().catch(()=>({}));
   if(!response.ok){
    const q=classifyQuota(body.error,response.headers.get('retry-after')||'');
    const kind=response.status===429?q.kind:'http-'+response.status;
    const delay=Math.max(q.wait,backoff(failures++,response.status===429?15000:3000),[400,401,403,404].includes(response.status)?300000:0);
    if(now+delay>=blocked){reason=kind;blocked=Date.now()+delay;}
    console.warn('Gemini cooldown',JSON.stringify({status:response.status,kind,task,retryAt:new Date(blocked).toISOString()}));
    return null;
   }
   failures=0;
   return body.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text||'').join('').trim()||null;
  }catch{
   const until=Date.now()+backoff(failures++);
   if(until>blocked){reason='transport';blocked=until;}
   return null;
  }finally{active--;}
 };
 const job=run();jobs.set(id,job);
 try{return await job}finally{jobs.delete(id)}
}

