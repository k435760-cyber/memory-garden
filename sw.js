// Memory Garden 알림 전용 서비스 워커
// 브라우저 알림을 띄우고, 알림을 누르면 열려 있는 정원 창으로 돌아가게 한다.
// 파일을 저장(캐시)하거나 네트워크 요청을 가로채지 않으며, 서버로 아무것도 보내지 않는다.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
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
