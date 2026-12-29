// Loaded by the generated service worker to show notifications while the app is closed.
self.addEventListener('push', (event) => {
  let message = {}
  try {
    message = event.data ? event.data.json() : {}
  } catch {
    message = {}
  }
  event.waitUntil(
    self.registration.showNotification(message.title || 'Wags & Walks', {
      body: message.body || '',
      icon: '/pwa-192.png',
      data: { url: message.url || '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows[0]
      return open ? open.focus() : self.clients.openWindow(event.notification.data.url)
    }),
  )
})
