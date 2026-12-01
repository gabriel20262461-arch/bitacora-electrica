// Guarda los archivos de la app para abrirla sin internet. No guarda ni envía tus datos.
// IMPORTANTE: cada vez que cambies un archivo de la app, sube este número (1, 2, 3…). Si no, el celular seguirá usando la versión anterior.
const VERSION = 2;

const PREFIJO = 'bitacora-electrica-app-', CACHE = PREFIJO + VERSION;
const JSZIP = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
const ARCHIVOS = ["index.html","local.js","logica.js","maestro.js","pptx.js","graficos.js","informe.js","app.js","instalar.js","manifest.webmanifest","logo-180.png","logo-192.png","logo-512.png","logo-redondo-512.png"];
const direccion = f => new URL(f, self.registration.scope).href;

// La versión nueva se activa solo si se descargaron todos sus archivos
self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  const pedidos = [...ARCHIVOS.map(f => new Request(direccion(f), { cache: 'reload' })), new Request(JSZIP, { mode: 'cors', credentials: 'omit' })];
  const respuestas = await Promise.all(pedidos.map(async p => { const r = await fetch(p); if (!r.ok) throw new Error('No se pudo descargar ' + p.url); return r; }));
  await Promise.all(respuestas.map((r, i) => cache.put(pedidos[i].url, r)));
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n.startsWith(PREFIJO) && n !== CACHE) await caches.delete(n);
})()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url); u.search = ''; u.hash = '';
  const pagina = e.request.mode === 'navigate' && [self.registration.scope, direccion('index.html')].includes(u.href);
  const buscada = pagina ? direccion('index.html') : u.href;
  if (buscada !== JSZIP && !ARCHIVOS.some(f => direccion(f) === buscada)) return;
  e.respondWith((async () => (await (await caches.open(CACHE)).match(buscada)) || fetch(e.request))());
});
