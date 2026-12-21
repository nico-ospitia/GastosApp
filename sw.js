/* Cuentas claras · trabajador de fondo
   Guarda la app en el teléfono para que abra rápido y sin señal.
   Los archivos de la app se piden primero a internet (así siempre llega la última versión);
   las librerías con versión fija (Firebase, Tesseract, fuentes) se sirven de lo guardado.
   También muestra los avisos de movimientos nuevos (llegan por Firebase Cloud Messaging). */
const VERSION = '2';
const APP = 'cc-app-' + VERSION;
const LIBRERIAS = 'cc-librerias-1';
const ARCHIVOS = ['./', 'index.html', 'app.js', 'nube.js', 'lector.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/badge-96.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('cc-app-') && k !== APP).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const fija = u =>
  (u.hostname === 'www.gstatic.com' && u.pathname.startsWith('/firebasejs/')) ||
  (u.hostname === 'cdn.jsdelivr.net' && /^\/npm\/(@[^/]+\/)?[^/@]+@\d/.test(u.pathname)) ||
  u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com';

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin === self.location.origin) e.respondWith(redPrimero(r));
  else if (fija(u)) e.respondWith(guardadoPrimero(r));
});

// Internet primero, con un límite: si tarda más de 4 s y hay copia, se usa la copia.
async function redPrimero(r) {
  const c = await caches.open(APP);
  const copia = () => c.match(r, { ignoreSearch: true }).then(x => x || (r.mode === 'navigate' ? c.match('index.html') : undefined));
  const red = fetch(r).then(res => {
    if (res.ok && res.type === 'basic') c.put(r, res.clone());
    return res;
  });
  try {
    return await Promise.race([red, new Promise((ok, mal) => setTimeout(() => copia().then(x => x ? ok(x) : red.then(ok, mal)), 4000))]);
  } catch (err) {
    const x = await copia();
    if (x) return x;
    throw err;
  }
}

async function guardadoPrimero(r) {
  const c = await caches.open(LIBRERIAS);
  const x = await c.match(r);
  if (x) return x;
  const res = await fetch(r);
  if (res.ok) c.put(r, res.clone());
  return res;
}

/* ---------- avisos ---------- */
// FCM entrega {"data": {titulo, cuerpo, mov}, "from": ..., "fcmMessageId": ...} (ver functions/aviso.js).
self.addEventListener('push', e => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch (err) { p = {}; }
  const d = p.data || {};
  const n = p.notification || {};
  e.waitUntil((async () => {
    // Si la app está abierta y a la vista, el movimiento ya aparece en la libreta: no hace falta aviso.
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (ventanas.some(v => v.focused && v.visibilityState === 'visible')) return;
    await self.registration.showNotification(d.titulo || n.title || 'Cuentas claras', {
      body: d.cuerpo || n.body || 'Hay un movimiento nuevo en la libreta.',
      icon: 'icons/icon-192.png',
      badge: 'icons/badge-96.png',
      tag: d.mov ? 'mov-' + d.mov : 'cuentas-claras',
      lang: 'es',
      data: { url: self.registration.scope }
    });
  })());
});

// Tocar el aviso abre la app (o la trae al frente si ya estaba abierta).
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const abierta = ventanas.find(v => v.url.startsWith(self.registration.scope));
    if (abierta) return abierta.focus();
    return self.clients.openWindow((e.notification.data && e.notification.data.url) || self.registration.scope);
  })());
});
