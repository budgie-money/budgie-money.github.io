// Offline support for Budgie, and a quick open. The app's files come from the copy saved on the phone, so a slow or
// missing signal never holds Budgie up. Each time Budgie opens, the saved copy is checked against the web in the
// background (cheaply: unchanged files come back as "not modified"). When anything has changed, every file is fetched
// again and saved as one new set, never half old and half new, and the open app is told, so it can reload itself.
// A broken saved copy (a file missing or spoiled) is put right the same way. VERSION changes with each release, so the
// phone also notices a new Budgie as soon as it's published.
const VERSION = "2.7.0";
const APP = "budgie-app-", FONTS = "budgie-fonts";
const FILES = ["./index.html", "./boot.js", "./app.js", "./experience.js", "./clarity.js", "./trust.js", "./planning.js", "./cooldown.js", "./home.js", "./now.js", "./engine.js", "./demo.js", "./themes.js", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png", "./maskable-512.png", "./icon.svg"];
const URLS = FILES.map(f => new URL(f, self.location).href);
const SHELL = new Set(URLS.concat([new URL("./", self.location).href]));

// the newest complete set (each set is named by when it was saved; an older one only lasts until the next is complete)
let curName = "";
async function current() {
  if (curName && await caches.has(curName)) return caches.open(curName);
  const ks = (await caches.keys()).filter(k => k.startsWith(APP)).sort((a, b) => +b.slice(APP.length) - +a.slice(APP.length));
  curName = ks[0] || "";
  return curName ? caches.open(curName) : null;
}
async function keepOnly(name) {
  // (older sets, and the single cache Budgie 2.6.0 and before used, named budgie-<version>)
  await Promise.all((await caches.keys()).filter(k => k.startsWith("budgie-") && k !== name && k !== FONTS).map(k => caches.delete(k)));
}
// every file, fetched together; null if any of them didn't come (a passing blip: the saved set stays as it is)
async function fetchAll(how) {
  try {
    const rs = await Promise.all(URLS.map(u => fetch(u, {cache: how})));
    return rs.every(r => r.ok && r.type === "basic" && !r.redirected) ? rs : null;
  } catch (e) { return null; }
}
// a site part-way through being published can send some new files and some old ones: the app and the engine each say
// which Budgie they are, and a set where they disagree isn't saved (the next check tries again)
// (and one older than the set saved already, from a part of the web that hasn't caught up yet, isn't saved either)
const appVersion = async r => ((r ? await r.clone().text() : "").match(/APP_VERSION = "([\d.]+)"/) || [])[1] || "";
const older = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };
async function agrees(rs, c) {
  const a = await appVersion(rs[FILES.indexOf("./app.js")]), e = ((await rs[FILES.indexOf("./engine.js")].clone().text()).match(/var VERSION = "([\d.]+)"/) || [])[1];
  if (!a || a !== e) return false;
  const was = c ? await appVersion(await c.match(URLS[FILES.indexOf("./app.js")])) : "";
  return !was || !older(a, was);
}
async function save(rs) {
  const name = APP + Date.now(), c = await caches.open(name);
  await Promise.all(rs.map((r, i) => c.put(URLS[i], r)));
  curName = name;
  await keepOnly(name);
  return name;
}

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const rs = await fetchAll("reload");
    if (!rs || !(await agrees(rs, null))) throw new Error("Budgie's files didn't all arrive together");   // (the phone tries the new version again later)
    await save(rs);
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", e => { e.waitUntil((async () => { const ks = (await caches.keys()).filter(k => k.startsWith(APP)).sort(); if (ks.length) await keepOnly(ks[ks.length - 1]); await self.clients.claim(); })()); });

// ---- the check: is the saved copy still what's on the web? ----
let checking = null, lastCheck = 0;
function check(force) {
  if (checking) return checking;
  if (!force) { if (Date.now() - lastCheck < 5000) return Promise.resolve(false); lastCheck = Date.now(); }   // (not again for a reload straight after)
  checking = (async () => {
    const c = await current(), rs = await fetchAll("no-cache");
    if (!rs) return false;
    let changed = !c;
    for (let i = 0; !changed && i < URLS.length; i++) {
      const old = await c.match(URLS[i]);
      if (!old) { changed = true; break; }
      const t1 = old.headers.get("etag"), t2 = rs[i].headers.get("etag");
      if (t1 && t2 && t1 === t2) continue;   // (the same tag is the same file; a different tag may only be another server's, so the bytes decide)
      const [a, b] = await Promise.all([old.arrayBuffer(), rs[i].clone().arrayBuffer()]);
      if (a.byteLength !== b.byteLength) { changed = true; break; }
      const x = new Uint8Array(a), y = new Uint8Array(b);
      for (let j = 0; j < x.length; j++) if (x[j] !== y[j]) { changed = true; break; }
    }
    if (!changed || !(await agrees(rs, c))) return false;
    await save(rs);
    (await self.clients.matchAll({type: "window"})).forEach(w => w.postMessage({type: "budgie-updated"}));
    return true;
  })().catch(() => false).finally(() => { checking = null; });
  return checking;
}
self.addEventListener("message", e => {
  const m = e.data || {};
  // "check now" (the app's "A new version is ready" button): the answer says whether a new set was saved
  if (m.type === "budgie-check") e.waitUntil(check(true).then(updated => { if (e.ports && e.ports[0]) e.ports[0].postMessage({updated}); }));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    // fonts: kept once they've loaded; the Google Sheet always goes to the network
    if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) e.respondWith(caches.open(FONTS).then(async c => (await c.match(req)) || fetch(req).then(r => { if (r.ok || r.type === "opaque") c.put(req, r.clone()); return r; })));
    return;
  }
  const nav = req.mode === "navigate", key = nav ? URLS[0] : url.origin + url.pathname;
  if (!nav && !SHELL.has(key)) return;   // (anything that isn't Budgie's own files goes to the network as usual)
  e.respondWith((async () => {
    const c = await current(), hit = c && await c.match(key);
    if (hit) return hit;
    // not saved yet (or the saved set has lost it): from the web, and the check puts the saved set right
    try { return await fetch(nav ? URLS[0] : req); }
    catch (err) { return (c && await c.match(URLS[0])) || Response.error(); }
  })());
  // each time Budgie opens: is there anything new? (a moment later, so it doesn't slow the opening down)
  if (nav) e.waitUntil(new Promise(r => setTimeout(r, 1500)).then(() => check(false)));
});
