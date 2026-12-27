const CACHE='krikbuzz-shell-v8';
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 await c.addAll(['/','/icon.svg','/manifest.webmanifest','/icon-192.png','/icon-512.png']);
 const html=await (await c.match('/')).text();
 const assets=[...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(m=>m[1]);
 await c.addAll(assets);await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k!==CACHE&&k.startsWith('krikbuzz-shell-'))await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);if(u.origin!==self.location.origin||e.request.method!=='GET'||u.pathname.startsWith('/api')||u.pathname==='/ws')return;
 if(e.request.mode==='navigate')e.respondWith(fetch(e.request).then(async r=>r.ok?r:(await caches.match('/'))||r).catch(()=>caches.match('/')));
 else if(u.pathname.startsWith('/assets/')||['/icon.svg','/manifest.webmanifest'].includes(u.pathname))e.respondWith(caches.match(e.request).then(c=>c||fetch(e.request).then(async r=>{if(r.ok)(await caches.open(CACHE)).put(e.request,r.clone());return r})));
});
self.addEventListener('push',e=>{let d={title:'Krikbuzz Live',body:'A wicket has fallen!'};try{d=e.data.json()}catch{}e.waitUntil(self.registration.showNotification(d.title,{body:d.body,icon:'/icon.svg',tag:'krikbuzz-'+(d.tag||'wicket'),renotify:true}).then(()=>d.receipt?fetch('/api/push/receipt',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({receipt:d.receipt}),credentials:'omit'}).catch(()=>{}):undefined))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.openWindow('/?demo'))});

