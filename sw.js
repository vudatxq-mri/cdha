// CĐHA VPI v5 - Service Worker
// Hỗ trợ hoạt động ngoại tuyến trong phòng máy (CT / MRI / X-quang) khi sóng yếu.
// v5: chỉ xử lý tài nguyên cùng tên miền; thư viện CDN do trình duyệt tự cache.

const CACHE_NAME = 'radops-vpi-cache-v6.3.0';
const STATIC_ASSETS = [
  './',
  './index.html',
  './style.css?v=6.3.0',
  './tailwind.css?v=6.3.0',
  './app.min.js?v=6.3.0',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  './favicon.png',
  './logo-vpi.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.allSettled(STATIC_ASSETS.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Mạng trước, mất mạng thì dùng bản lưu
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => cached || (req.mode === 'navigate' ? caches.match('./index.html') : undefined))
      )
  );
});
