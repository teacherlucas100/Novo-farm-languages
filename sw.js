/* 学生园地 · Farm Languages — service worker (v66+)
   - A casca (index.html) é sempre buscada na rede primeiro: quem está online recebe a versão nova na hora.
   - Os cursos têm a versão no endereço (curso-en.html?v=NN): ficam guardados e não mudam mais.
   - Fontes, ícones, música e áudios gravados: guardados na primeira vez que são usados (cache "portal-midia").
   - Vozes (pasta voz/ e Hugging Face) NÃO passam por aqui: o app guarda no cache "piper-voz".
   - Nunca apagar: "piper-voz" (vozes baixadas), "audio-pack" (pacotes .flpack do aluno) e "portal-midia". */
const V = '7', APP = 'cz-portal-v' + V, MIDIA = 'portal-midia', MANTER = [APP, MIDIA, 'piper-voz', 'audio-pack'];
const CASCA = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-180.png', './icon-32.png',
  './fontes/andika-regular.woff2', './fontes/andika-bold.woff2', './fontes/fredoka.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => Promise.all(CASCA.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.indexOf('cz-portal-v') === 0 && MANTER.indexOf(k) < 0).map(k => caches.delete(k))))
    /* v69: as gravações foram refeitas; as antigas (endereço sem ?a=69) saem do aparelho */
    .then(() => caches.open(MIDIA)).then(c => c.keys().then(ks => Promise.all(ks.filter(r => /\/audio\/(en-ryan|zh)\/[0-9a-f]+\.mp3$/.test(new URL(r.url).pathname) && r.url.indexOf('a=69') < 0).map(r => c.delete(r))))).catch(() => {})
    .then(() => self.clients.claim())
    .then(() => self.clients.matchAll({ type: 'window' })).then(cs => cs.forEach(c => c.postMessage({ type: 'sw-versao', v: V }))));
});
self.addEventListener('message', e => { if (e.data === 'pular') self.skipWaiting(); });

const guarda = (nome, req, res) => { if (res && res.ok && res.type !== 'opaque') { const c = res.clone(); caches.open(nome).then(x => x.put(req, c)).catch(() => {}); } return res; };
const comPrazo = (req, ms) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('prazo')), ms); fetch(req).then(r => { clearTimeout(t); ok(r); }, x => { clearTimeout(t); no(x); }); });

self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url), mesmo = u.origin === self.location.origin;
  if (req.headers.has('range')) return;                                   // pedidos parciais vão direto à rede
  if (mesmo && u.pathname.indexOf('/voz/') >= 0) return;                  // vozes: o app cuida (cache piper-voz)
  if (!mesmo && !/cdn\.jsdelivr\.net$/.test(u.hostname)) return;          // Hugging Face etc.: sem intermediário
  if (!mesmo) {                                                           // motor de voz (onnxruntime / fonetizador): endereço com versão
    e.respondWith(caches.match(req).then(m => m || fetch(req).then(r => guarda(MIDIA, req, r)))); return;
  }
  const curso = /\/curso-[a-z-]+\.html$/.test(u.pathname), midia = /\.(mp3|woff2|png|webp|jpg|svg)$/.test(u.pathname);
  if (curso && u.searchParams.get('v') === V) {                           // curso da versão atual: guardado para sempre
    e.respondWith(caches.open(APP).then(c => c.match(req).then(m => m || fetch(req).then(r => guarda(APP, req, r)))).catch(() => caches.match(req, { ignoreSearch: true }).then(m => m || Response.error()))); return;
  }
  if (midia) {                                                            // áudios, fontes, ícones, música
    e.respondWith(caches.match(req).then(m => m || fetch(req).then(r => guarda(MIDIA, req, r)))); return;
  }
  // casca e o resto: rede primeiro (até 4 s), depois o que estiver guardado
  e.respondWith(comPrazo(req, req.mode === 'navigate' ? 4000 : 8000).then(r => guarda(APP, req, r)).catch(() =>
    caches.match(req, { ignoreSearch: curso }).then(m => m || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))));
});
