/* Cuentas claras · trabajador de fondo
   Guarda la app en el teléfono para que abra rápido y sin señal.
   Los archivos de la app se piden primero a internet (así siempre llega la última versión);
   las librerías con versión fija (Firebase, Tesseract, fuentes) se sirven de lo guardado. */
const VERSION = '1';
const APP = 'cc-app-' + VERSION;
const LIBRERIAS = 'cc-librerias-1';
const ARCHIVOS = ['./', 'index.html', 'app.js', 'nube.js', 'lector.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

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
