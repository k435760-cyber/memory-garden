// Memory Garden 서비스 워커
// 1) 앱으로 설치(PWA)할 수 있게 하고, 인터넷이 끊겼을 때 안내 화면을 보여 준다.
// 2) 브라우저 알림을 띄우고, 알림을 누르면 열려 있는 정원 창으로 돌아가게 한다.
// 파일을 저장(캐시)하지 않으므로 항상 최신 사이트를 받아 오며, 서버로 아무것도 보내지 않는다.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  if (self.registration.navigationPreload) { try { await self.registration.navigationPreload.enable(); } catch { /* 지원 안 함 */ } }
  await self.clients.claim();
})()));

const OFFLINE = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Memory Garden · 연결 끊김</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:'Apple SD Gothic Neo','Malgun Gothic',system-ui,sans-serif;color:#3a4166;
background:linear-gradient(180deg,#eef4ff,#f7f5ff 50%,#fdf7fa);text-align:center;padding:24px;box-sizing:border-box}
@media (prefers-color-scheme:dark){body{color:#e6e8fa;background:linear-gradient(180deg,#161a33,#1b1d3a 50%,#201b34)}}
.c{max-width:340px}.f{font-size:46px}h1{font-size:22px;margin:10px 0 6px}p{margin:0 0 18px;line-height:1.6;opacity:.8}
button{border:0;border-radius:999px;padding:11px 22px;font:inherit;font-weight:700;color:#fff;background:linear-gradient(135deg,#b9a6f5,#f5a3c2);cursor:pointer}
</style></head><body><div class="c"><div class="f">❄</div><h1>인터넷에 연결되어 있지 않아요</h1>
<p>정원은 인터넷이 연결되어야 열 수 있어요.<br>연결을 확인한 뒤 다시 시도해 주세요.</p>
<button onclick="location.reload()">다시 시도</button></div></body></html>`;

// 페이지 이동(주소 열기)만 다룬다: 먼저 인터넷에서 받아 오고, 실패하면 안내 화면
self.addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate' || e.request.method !== 'GET') return;
  e.respondWith((async () => {
    try {
      const pre = await e.preloadResponse;
      if (pre) return pre;
      return await fetch(e.request);
    } catch {
      return new Response(OFFLINE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const go = e.notification.data?.go || null;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = wins.find(c => c.url.startsWith(self.registration.scope));
    if (w) { await w.focus(); w.postMessage({ mgGo: go }); return; }
    await self.clients.openWindow(self.registration.scope);
  })());
});
