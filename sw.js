'use strict';

const CACHE_NAME = 'mbi-image-lab-v4.7.4';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './assets/app-icon-192.png',
  './assets/app-icon-512.png',
  './assets/custom-cursor.png',
  './css/base.css',
  './css/layout.css',
  './css/components.css',
  './css/views.css',
  './css/responsive.css',
  './js/utils.js',
  './js/db.js',
  './js/theme.js',
  './js/ui.js',
  './js/pdf-export.js',
  './js/processor.js',
  './js/perspective.js',
  './js/router.js',
  './js/gallery.js',
  './js/lightbox.js',
  './js/editor.js',
  './js/command-palette.js',
  './js/shortcuts.js',
  './js/app.js',
  './js/pwa.js',
  './js/pdfjs-bootstrap.js',
  './js/worker.js',
  './vendor/pdfjs/pdf.min.mjs',
  './vendor/pdfjs/pdf.worker.min.mjs',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith('mbi-image-lab-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin) {
    if (requestUrl.hostname === 'cdnjs.cloudflare.com') {
      event.respondWith(caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      }));
    }
    return;
  }

  event.respondWith(caches.match(request).then(async (cached) => {
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      if (request.mode === 'navigate') {
        const offlinePage = await caches.match('./index.html');
        if (offlinePage) return offlinePage;
      }
      throw error;
    }
  }));
});
