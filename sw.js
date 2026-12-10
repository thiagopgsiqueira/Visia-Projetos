/* sw.js — deixa o app instalável e abre a casca sem rede.
   Rede primeiro. Nunca intercepta login, Graph, OneDrive nem o Apps Script (dados sempre ao vivo). */
const CACHE = 'visia-projetos-v11';
const PDFS = 'vp-pdfs';                    // PDFs abertos no visor: ficam só neste aparelho
const CASCA = ['./', 'index.html', 'css/app.css', 'js/config.js', 'js/util.js', 'js/parser.js', 'js/auth.js', 'js/graph.js',
  'js/producao.js', 'js/etiquetas.js', 'js/leitor.js', 'js/app.js', 'vendor/qrcode-generator.js', 'vendor/html5-qrcode.min.js',
  'js/visor.js', 'js/esquadrias.js', 'js/ambientes.js', 'vendor/pdfjs/pdf.min.js', 'vendor/pdfjs/pdf.worker.min.js',
  'manifest.json', 'icons/logo.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CASCA)).catch(() => {}));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== PDFS).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;   // só arquivos do próprio app
  if (u.search.includes('code=')) return;                                       // retorno do login: sempre rede
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); }
      return r;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
  );
});
