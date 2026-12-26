// Avisos do CRM. Não guarda páginas nem dados.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => e.waitUntil(self.registration.showNotification('Conversa transferida para você', { body: 'Abra o CRM para ver a conversa e a observação.', tag: 'transferencia', renotify: true, requireInteraction: true })));
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => l.length ? l[0].focus().then(c => c.navigate('/#whatsapp')).catch(() => {}) : self.clients.openWindow('/#whatsapp'))); });
