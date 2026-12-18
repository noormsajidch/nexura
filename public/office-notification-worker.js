self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    const workspace = windows.find(client => {
      const path = new URL(client.url).pathname;
      return path === '/' || path === '/index.html';
    });
    if (workspace) await workspace.focus();
    else await self.clients.openWindow('/');
  })());
});
