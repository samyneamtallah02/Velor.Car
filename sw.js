/* VELOR CAR — service worker (v29)
   بيخزّن هيكل التطبيق والخطوط والصور اللي اتفتحت قبل كده، عشان التطبيق يفتح من غير نت.
   طلبات السيرفر (supabase) مش بتتخزن: لو النت مقطوع التطبيق لازم يعرف إنه مقطوع. */

const V = 'velor-v29-1';
const SHELL = 'velor-shell-' + V;
const IMG = 'velor-img-' + V;
const BASE = new URL('./', self.location).href;

const ASSETS = ['', 'index.html', 'manifest.json', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png']
  .map(p => BASE + p);

const CDN = [
  'https://unpkg.com/@supabase/supabase-js@2.120.1/dist/umd/supabase.js',
  'https://unpkg.com/react@18.3.1/umd/react.production.min.js',
  'https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js',
  'https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&display=swap'
];

const PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
function blank() {
  const b = atob(PX);
  const a = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
  return new Response(a, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' } });
}

function withTimeout(p, ms) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('timeout')), ms);
    p.then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); });
  });
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    /* كل ملف لوحده: لو واحد ناقص مش بنفشل التثبيت كله */
    await Promise.all(ASSETS.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    await Promise.all(CDN.map(u => fetch(u, { mode: 'cors' })
      .then(r => { if (r && (r.ok || r.type === 'opaque')) return c.put(u, r.clone()); })
      .catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== SHELL && k !== IMG).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function nav(req) {
  const c = await caches.open(SHELL);
  try {
    const r = await withTimeout(fetch(req), 4500);
    if (r && r.ok) {
      c.put(BASE, r.clone()).catch(() => {});
      return r;
    }
    throw new Error('bad');
  } catch (err) {
    const hit = (await c.match(BASE)) || (await c.match(BASE + 'index.html'));
    return hit || Response.error();
  }
}

async function asset(req) {
  const c = await caches.open(SHELL);
  const hit = await c.match(req);
  if (hit) return hit;
  try {
    const r = await fetch(req);
    if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()).catch(() => {});
    return r;
  } catch (err) {
    return (await c.match(req, { ignoreSearch: true })) || Response.error();
  }
}

async function image(req) {
  const c = await caches.open(IMG);
  const hit = await c.match(req);
  if (hit) return hit;
  try {
    const r = await fetch(req);
    if (r && (r.ok || r.type === 'opaque')) {
      c.put(req, r.clone()).catch(() => {});
      const keys = await c.keys();
      if (keys.length > 160) {
        for (const k of keys.slice(0, keys.length - 160)) await c.delete(k);
      }
    }
    return r;
  } catch (err) {
    return blank();
  }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const supa = /(^|\.)supabase\.(co|in)$/.test(url.hostname);
  /* صور العربيات المرفوعة: بتتخزن عشان تبان من غير نت */
  if (supa && url.pathname.indexOf('/storage/v1/object/public/') === 0) {
    e.respondWith(image(req));
    return;
  }
  /* أي طلب بيانات للسيرفر: مفيش تخزين — لازم يفشل عشان التطبيق يقول «محتاج نت» */
  if (supa || /livekit\.cloud$/.test(url.hostname)) return;

  if (req.mode === 'navigate') {
    e.respondWith(nav(req));
    return;
  }
  if (url.origin === self.location.origin) {
    e.respondWith(asset(req));
    return;
  }
  if (/(^|\.)(unpkg\.com|jsdelivr\.net)$/.test(url.hostname) || /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(asset(req));
  }
});
