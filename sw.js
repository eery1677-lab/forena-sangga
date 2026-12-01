/* ============================================================
   에코시티 포레나 상가번영회 포털 — 서비스 워커
   · 네트워크 우선(Network First): 온라인일 때는 항상 최신 파일을 쓴다.
     (관리자가 공지·안건을 고치면 바로 반영되도록 cache-first 는 쓰지 않는다)
   · 오프라인·연결 불안정할 때만 캐시로 대신 보여 준다.
   · 페이지를 고쳐 올릴 때는 아래 CACHE 이름의 날짜를 함께 올린다.
   ============================================================ */
var CACHE = "forena-sangga-v20261201g";

var CORE = [
  "./",
  "index.html",
  "manifest.json",
  "config.js",
  "assets/style.css",
  "assets/app.js",
  "assets/data.js",
  "assets/icon-192.png",
  "assets/icon-512.png"
];

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return c.addAll(CORE).catch(function () {});
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== CACHE) return caches.delete(k);
        return null;
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;

  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  // 외부(구글 Apps Script 등) 요청은 서비스 워커가 건드리지 않는다
  if (url.origin !== self.location.origin) return;

  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.status === 200 && res.type === "basic") {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
      }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) {
        if (hit) return hit;
        if (req.mode === "navigate") return caches.match("index.html");
        return new Response("", { status: 504, statusText: "offline" });
      });
    })
  );
});
