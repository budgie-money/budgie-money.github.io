// The service worker: Budgie opens from the copy saved on the phone (offline too), and always gets a new version
// without anyone clearing caches by hand. Checked here:
// - a new phone saves one complete set of files, and the cache an older Budgie used is cleared;
// - a new version on the web is saved as one set and Budgie reloads itself, at once if it hasn't been touched,
//   or when you leave it (with the "new version" line meanwhile);
// - a half-published site (the app and the engine disagree) or an older copy is never saved;
// - a spoiled or missing file in the saved copy is put right, and Budgie reloads into the working version;
// - a new service worker taking over reloads Budgie too;
// - offline: Budgie opens, changes wait, and go up once back online.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const BASE = links.ethan.split("#")[0];
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, locale: "en-GB", timezoneId: "Europe/London"}), errors = [];
    let p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message));
    // what the web serves: the real files, or with changes this test makes (a "new version"). Each answer has a tag
    // (ETag) of its own, as different servers of one website can give the same file: the bytes decide what's new
    const edits = {}; let tag = 0;
    await ctx.route(/\/(now|app|engine|sw)\.js$/, async route => {
      const f = new URL(route.request().url()).pathname.slice(1), r = await route.fetch(), headers = Object.assign({}, r.headers(), {etag: '"t' + (++tag) + '"'});
      if (!edits[f]) return route.fulfill({response: r, headers});
      route.fulfill({response: r, headers, body: edits[f](await r.text())});
    });
    // (Budgie may reload itself at the same moment as the test does, which is what it's for: that isn't a failure)
    const reload = () => p.reload().catch(e => { if (!/ERR_ABORTED|detached|interrupted/i.test(e.message)) throw e; });
    const ready = (pg) => pg.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing && document.querySelector(".n-status"), null, {timeout: 20000});
    const appCaches = (pg) => pg.evaluate(async () => (await caches.keys()).filter(k => /^budgie-/.test(k) && k !== "budgie-fonts"));
    // an older Budgie's cache on this phone
    await p.goto(BASE + "manifest.webmanifest");
    await p.evaluate(async () => { const c = await caches.open("budgie-2.5.1"); await c.put("./old.txt", new Response("old")); });
    await p.goto(links.ethan); await ready(p);
    await p.waitForFunction(() => navigator.serviceWorker.controller, null, {timeout: 20000});
    let cs = await appCaches(p);
    ok("a new phone saves one set of files, and the older cache is cleared", cs.length === 1 && /^budgie-app-\d+$/.test(cs[0]), cs);
    const files = await p.evaluate(async n => (await (await caches.open(n)).keys()).map(r => new URL(r.url).pathname), cs[0]);
    ok("the set has every file", ["/index.html", "/app.js", "/engine.js", "/now.js", "/themes.js", "/icon-192.png"].every(f => files.includes(f)), files);
    await reload(); await ready(p);
    ok("(this page is run by the service worker)", await p.evaluate(() => !!navigator.serviceWorker.controller));
    await p.waitForTimeout(6000);   // (the check runs a moment after opening, and not again for a few seconds)
    ok("nothing new on the web (only new tags): the same set is kept", JSON.stringify(await appCaches(p)) === JSON.stringify(cs), await appCaches(p));

    // a new version on the web, opened and not touched: it reloads itself into it
    edits["now.js"] = t => t + "\nwindow.__swMark = 'next';";
    await reload(); await ready(p);
    ok("(the first open shows the saved copy)", !(await p.evaluate(() => window.__swMark)));
    await p.waitForFunction(() => window.__swMark === "next", null, {timeout: 15000}).catch(() => {});
    await ready(p);
    ok("a new version reloads an untouched Budgie straight into it", await p.evaluate(() => window.__swMark === "next"));
    const cs2 = await appCaches(p);
    ok("and it's one new set in place of the old", cs2.length === 1 && cs2[0] !== cs[0], cs2);

    // touched already: no reload under your finger; the "new version" line, then a reload once you leave
    edits["now.js"] = t => t + "\nwindow.__swMark = 'next2';";
    await p.mouse.click(5, 300);
    await p.evaluate(() => navigator.serviceWorker.controller.postMessage({type: "budgie-check"}));
    await p.waitForFunction(() => /A new version of Budgie is ready/.test(document.querySelector("main").innerText), null, {timeout: 15000}).catch(() => {});
    ok("once you've touched it, it says a new version is ready instead", /A new version of Budgie is ready/.test(await p.innerText("main")) && (await p.evaluate(() => window.__swMark)) === "next");
    await p.evaluate(() => { Object.defineProperty(document, "visibilityState", {configurable: true, get: () => "hidden"}); document.dispatchEvent(new Event("visibilitychange")); });
    ok("(not straight away: a page that's closing isn't reloaded instead)", await p.evaluate(() => window.__swMark === "next"));
    await p.waitForFunction(() => window.__swMark === "next2", null, {timeout: 15000}).catch(() => {});
    await ready(p);
    ok("and leaving the app reloads it into the new version", await p.evaluate(() => window.__swMark === "next2"));
    ok("(the line has gone)", !/A new version of Budgie is ready/.test(await p.innerText("main")));

    // a site part-way through being published: a new app with the old engine isn't saved; once both are, it is
    const ask = () => p.evaluate(() => new Promise(res => { const ch = new MessageChannel(); ch.port1.onmessage = e => res(e.data.updated); navigator.serviceWorker.controller.postMessage({type: "budgie-check"}, [ch.port2]); }));
    const before = await appCaches(p);
    await p.mouse.click(5, 300);
    edits["app.js"] = t => t.replace(/APP_VERSION = "[\d.]+"/, 'APP_VERSION = "9.9.0"');
    ok("a new app with the old engine isn't saved", (await ask()) === false && JSON.stringify(await appCaches(p)) === JSON.stringify(before));
    edits["engine.js"] = t => t.replace(/var VERSION = "[\d.]+"/, 'var VERSION = "9.9.0"');
    ok("once the engine is new too, the set is saved", (await ask()) === true && JSON.stringify(await appCaches(p)) !== JSON.stringify(before));
    delete edits["app.js"]; delete edits["engine.js"];
    const nine = await appCaches(p);
    ok("an older copy (part of the web that hasn't caught up) never replaces a newer one", (await ask()) === false && JSON.stringify(await appCaches(p)) === JSON.stringify(nine));
    // (back to this release for the rest: a phone that has never saved a set, as on its first day)
    await p.waitForTimeout(6000);
    await p.evaluate(async () => { for (const k of await caches.keys()) if (/^budgie-app-/.test(k)) await caches.delete(k); });
    await reload(); await ready(p);
    for (let i = 0; i < 60 && !(await appCaches(p)).length; i++) await p.waitForTimeout(250);
    await reload(); await ready(p);
    ok("(back on this release)", await p.evaluate(() => Budgie.VERSION !== "9.9.0" && window.__swMark === "next2"));

    // a spoiled file in the saved copy: Budgie breaks for one open, then the check puts it right and reloads it
    await p.waitForTimeout(6000);   // (the check that ran on opening is done)
    const cur = (await appCaches(p))[0];
    await p.evaluate(async n => { const c = await caches.open(n); await c.put("/now.js", new Response("this is not javascript {{{", {headers: {"Content-Type": "text/javascript"}})); }, cur);
    await p.waitForTimeout(6000);   // (past the gap the check leaves after one that ran on opening)
    errors.length = 0;
    await reload();
    await p.waitForFunction(() => window.__swMark === "next2" && document.querySelector(".n-status"), null, {timeout: 20000}).catch(() => {});
    ok("a spoiled file in the saved copy is put right, and Budgie reloads into it", await p.evaluate(() => window.__swMark === "next2" && !!document.querySelector(".n-status")));
    ok("(it really was broken on that open)", errors.some(e => /Unexpected|token/i.test(e)), errors);
    errors.length = 0;
    // a file missing from the saved copy: it comes from the web meanwhile
    await p.evaluate(async () => { const n = (await caches.keys()).filter(k => /^budgie-app-/.test(k))[0]; await (await caches.open(n)).delete("/app.js"); });
    await reload(); await ready(p);
    ok("a file missing from the saved copy comes from the web", await p.evaluate(() => !!window.BudgieApp));

    // offline: it opens from the saved copy, changes wait, and go up once online again
    await ctx.setOffline(true);
    const t0 = Date.now(); await reload(); await p.waitForFunction(() => document.querySelector(".n-status"), null, {timeout: 15000});
    ok("offline, Budgie opens from the saved copy", Date.now() - t0 < 8000, Date.now() - t0);
    await p.evaluate(() => BudgieApp.put("transactions", {id: "t-sw-off", date: "2026-12-28", person: "ethan", amount: 7.5, budget: "e-fun", account: "e-main", note: "Offline coffee"}));
    await p.waitForTimeout(800);
    ok("a payment made offline waits on the phone", /1 change waiting/.test(await p.innerText("#top")), await p.innerText("#top"));
    await ctx.setOffline(false);
    await p.evaluate(() => window.dispatchEvent(new Event("online")));
    await p.waitForFunction(() => BudgieApp.S.data.queue.length === 0 && !BudgieApp.S.syncing, null, {timeout: 15000});
    const rows = await (await fetch(BASE + "dump?transactions")).json();
    ok("and goes up once back online", rows.some(r => r.id === "t-sw-off"));
    // a new service worker taking over (a new release) reloads an untouched Budgie too
    // (the phone fetches the service worker's own file past any test routing, so it's changed on disk for a moment)
    await reload(); await ready(p);
    const swFile = require("path").join(__dirname, "..", "sw.js"), swWas = require("fs").readFileSync(swFile, "utf8");
    const putBack = () => require("fs").writeFileSync(swFile, swWas);
    process.once("SIGTERM", () => { putBack(); process.exit(1); }); process.once("SIGINT", () => { putBack(); process.exit(1); });
    try {
      require("fs").writeFileSync(swFile, swWas + "\n// (a test: the next release)\n");
      await p.evaluate(() => { window.__old = 1; navigator.serviceWorker.getRegistration().then(r => r.update()); });
      await p.waitForFunction(() => !window.__old, null, {timeout: 15000}).catch(() => {});
    } finally { putBack(); }
    ok("a new service worker reloads an untouched Budgie", await p.evaluate(() => !window.__old));
    // (and putting the file back is a "new release" again: let that one settle too)
    await ready(p); await p.evaluate(() => { window.__old = 1; });
    await p.waitForFunction(() => !window.__old, null, {timeout: 12000}).catch(() => {});
    await p.waitForTimeout(1500); await ready(p);

    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
