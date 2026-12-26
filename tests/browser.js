import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const base=process.env.BASE_URL||'http://localhost:3000';
if(!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base))throw Error('Browser writes require local test server');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
try{
 if(process.env.LIVE_CHECK==='1'){
 const live=await browser.newPage();
 await live.goto(base+'/matches');
 await live.locator('.scoregrid article').first().waitFor({timeout:15000});
 console.log('ESPN fixtures',await live.locator('.scoregrid article').count());
 for(const width of [1440,390]){
 await live.setViewportSize({width,height:900});
 assert.ok(await live.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await live.screenshot({path:'../../outputs/evidence/scores-'+width+'.png'});
 }
 await live.getByRole('link',{name:/Live Arena/}).click();
 await live.getByRole('heading',{name:'India vs Australia'}).waitFor();
 await live.close();
 }
 const diag=await browser.newPage();
 await diag.goto(base+'/diagnostics');
 await diag.getByRole('button',{name:'Test reconnection'}).click();
 await diag.getByText(/Recovered [1-9]\d* missed deliveries/).waitFor({timeout:20000});
 console.log('Diagnostics',await diag.getByRole('status').filter({hasText:/missed deliveries/}).textContent());
 await diag.screenshot({path:process.env.DIAG_SCREENSHOT||'/tmp/diagnostics.png',fullPage:true});await diag.close();
 const check=await browser.newPage();
 let release;const blocked=new Promise(resolve=>release=resolve);
 await check.route('**/api/matches/demo/recent',async route=>{await blocked;await route.abort()});
 await check.goto(base,{waitUntil:'domcontentloaded'});
 await check.getByText(/Connecting to the match/).waitFor({timeout:5000});
 await check.context().setOffline(true);release();await check.getByRole('alert').waitFor({timeout:5000});await check.close();
 console.log('Fresh startup loading and failed snapshot alert passed');
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 const page=await context.newPage();let errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base);console.log('Browser APIs',await page.evaluate(()=>({push:!!window.PushManager,speech:!!(window.SpeechRecognition||window.webkitSpeechRecognition),notifications:!!window.Notification})));await page.getByRole('heading',{name:'India vs Australia'}).waitFor();await page.locator('.connection.connected').waitFor();await page.locator('.delivery').first().waitFor();
 await page.locator('.bars b').first().waitFor();
 await page.getByText('Live simulation',{exact:true}).first().waitFor();
 await page.getByText(/connected tab/).first().waitFor();
 await page.getByText(/Win estimate/).first().waitFor();
 await page.getByText(/Fall of wickets/).first().waitFor();
 await context.setOffline(true);
 await page.getByText(/Offline · saved scorecard/).waitFor();
 await page.waitForTimeout(6500);
 await context.setOffline(false);
 await page.getByRole('heading',{name:'What did I miss?'}).waitFor({timeout:16000});
 await page.locator('.catchup p strong').waitFor({timeout:10000});
 await page.getByText('View missed deliveries').click();
 const recovered=await page.locator('.catchup .fall').count();
 assert.ok(recovered>=2);
 console.log('Fan network recovery with AI highlight and replay rows',recovered);
 if(process.env.RECAP_SCREENSHOT)await page.screenshot({path:process.env.RECAP_SCREENSHOT});
 await page.getByRole('button',{name:'Dismiss recap'}).click();
 await page.locator('.deadline').first().waitFor();
 await page.screenshot({path:process.env.DESKTOP_SCREENSHOT||'/tmp/krikbuzz-desktop.png',fullPage:false});
 const login=page.getByRole('button',{name:'Sign in',exact:true});
 await login.focus();await page.keyboard.press('Enter');
 await page.getByRole('dialog',{name:'Welcome back'}).waitFor();
 await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});
 assert.ok(await login.evaluate(el=>document.activeElement===el),'focus should return to sign-in');
 await login.click();
 await page.getByRole('button',{name:'New here? Create an account'}).click();
 await page.getByLabel('Name',{exact:true}).fill('Browser Fan');await page.getByLabel('Email',{exact:true}).fill('browser-'+Date.now()+'@example.test');await page.getByLabel('Password',{exact:true}).fill('browser-test-password');await page.getByRole('button',{name:'Create account',exact:true}).click();
 await page.getByText('Browser Fan',{exact:true}).waitFor();
 await page.locator('.right-rail .buckets button').nth(1).click();await page.locator('.right-rail').getByRole('button',{name:'Lock prediction'}).click();await page.getByRole('button',{name:'Prediction submitted'}).waitFor();
 await page.locator('.right-rail').getByRole('button',{name:'Who is the top scorer?'}).click();await page.locator('.right-rail .ask-a').first().waitFor();
 await page.locator('.right-rail').getByLabel('Chat message',{exact:true}).fill('Enjoying this match!');await page.locator('.right-rail').getByLabel('Send chat message',{exact:true}).click();await page.getByText('Enjoying this match!',{exact:true}).waitFor();
 await page.setViewportSize({width:390,height:844});await page.locator('.section-tabs').getByRole('button',{name:'Live',exact:true}).click();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
 await page.evaluate(()=>window.scrollTo(0,0));await page.waitForTimeout(600);await page.screenshot({path:process.env.MOBILE_SCREENSHOT||'/tmp/krikbuzz-mobile.png',fullPage:false});
 for(const label of ['Scorecard','Fan chat','Ask AI','Predict','Live']){
 const item=page.locator('.section-tabs').getByRole('button',{name:label,exact:true});await item.focus();await page.keyboard.press('Enter');
 await page.locator('.section-tabs [aria-current="page"]').getByText(label,{exact:true}).count();
 assert.equal(await item.getAttribute('aria-current'),'page');
 if(label==='Predict'){await page.getByText(/My predictions/).first().waitFor();await page.locator('.main-column .my-pred').first().waitFor();console.log('Prediction history visible')}
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 }
 // Inject only the browser speech boundary; the real UI and API handle the transcript.
 await page.evaluate(()=>{window.SpeechRecognition=class {start(){this.onresult({results:[[{transcript:'What is the run rate?'}]]});this.onend()}}});
 await page.locator('.section-tabs').getByRole('button',{name:'Ask AI'}).click();
 await page.getByRole('button',{name:'Voice input'}).click();
 await page.locator('.ask-a').filter({hasText:'Current run rate'}).waitFor();
 await page.locator('.section-tabs').getByRole('button',{name:'Scorecard'}).click();
 await page.getByRole('heading',{name:'Bowling'}).waitFor();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
 await context.setOffline(true);await page.reload();await page.locator('.total b').first().waitFor();assert.ok(await page.locator('.total b').first().textContent());
 await page.getByRole('heading',{name:'Bowling'}).waitFor({timeout:4000});await page.getByText(/Offline · saved scorecard/).waitFor({timeout:4000});
 if(process.env.OFFLINE_SCREENSHOT)await page.screenshot({path:process.env.OFFLINE_SCREENSHOT,fullPage:true});assert.ok(await page.locator('table tbody tr').count()>1);
 console.log('Offline scorecard tables and speech transcript submission passed.');
 assert.deepEqual(errors,[]);console.log('Browser smoke: desktop, mobile, signup, prediction, ask, chat, cached offline reload passed.');
}finally{await browser.close()}






