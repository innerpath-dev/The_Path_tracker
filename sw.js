// The Path Tracker: keeps the page and photos on the phone so it opens at once, even offline.
// It holds no data and no personal text. Your sheet is never cached here.
var V='pt-shell-v2';
var FILES=['./','index.html','devaru-s.jpg','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'];
self.addEventListener('install',function(e){e.waitUntil(caches.open(V).then(function(c){return Promise.all(FILES.map(function(f){return fetch(new Request(f,{cache:'reload'})).then(function(r){if(r.ok)return c.put(f,r)})}))}).then(function(){return self.skipWaiting()}))});
self.addEventListener('activate',function(e){e.waitUntil(caches.keys().then(function(ks){return Promise.all(ks.filter(function(k){return k!==V}).map(function(k){return caches.delete(k)}))}).then(function(){return self.clients.claim()}))});
function tell(){self.clients.matchAll().then(function(cs){cs.forEach(function(c){c.postMessage('updated')})})}
self.addEventListener('fetch',function(e){
  var r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
  e.respondWith(caches.open(V).then(function(c){
    return c.match(r,{ignoreSearch:true}).then(function(hit){
      var net=fetch(r,{cache:'no-cache'}).then(function(res){
        if(res&&res.ok){
          var isPage=r.mode==='navigate'||/index\.html$|\/$/.test(new URL(r.url).pathname);
          var copy=res.clone();
          if(hit&&isPage){Promise.all([hit.clone().text(),res.clone().text()]).then(function(t){if(t[0]!==t[1]){c.put(r,copy).then(tell)}})}
          else c.put(r,copy);
        }
        return res}).catch(function(){return hit});
      return hit||net||c.match('index.html');
    });
  }));
});
