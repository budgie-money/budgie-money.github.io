// Opening Budgie shows the Home it showed last time straight away, while the rest of it starts. It's only a picture:
// it can't be tapped, the real Home takes its place, and one from an earlier day says so. It isn't shown with the
// fingerprint lock on, in Show and tell, with amounts hidden since, or once the phone is disconnected. If Budgie never
// starts, the picture gives way to "Load Budgie again".
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    // app.js can be made to arrive late (a slow phone still starting), or broken
    let slow = 0, broken = false;
    await ctx.route(/\/app\.js$/, async route => { if (broken) return route.fulfill({status: 200, contentType: "text/javascript", body: "this is not javascript {{{"}); if (slow) await new Promise(r => setTimeout(r, slow)); route.fallback(); });
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing && document.querySelector(".n-status"));
    await p.waitForTimeout(1600);
    const snap = await p.evaluate(() => JSON.parse(localStorage.getItem("budgie.snap") || "null"));
    ok("Home is kept as a picture once it's drawn", snap && /Left to spend/.test(snap.main) && /Hi Ethan/.test(snap.top) && /Pots/.test(snap.nav), snap && Object.keys(snap));
    // (what's on screen once boot.js and the engine have run, while app.js is still on its way)
    const early = async () => { await p.reload({waitUntil: "commit"}).catch(() => {}); await p.waitForFunction(() => window.Budgie, null, {timeout: 15000}); return p.evaluate(() => ({snap: document.querySelector("#main").hasAttribute("data-snap"), inert: document.querySelector("#main").hasAttribute("inert") && document.querySelector("#nav").hasAttribute("inert"), main: document.querySelector("#main").innerText, live: !!window.BudgieApp, styles: document.querySelectorAll("style[data-snap]").length})); };
    slow = 1500;
    let e = await early();
    ok("opening again shows it before Budgie has started", e.snap && !e.live && /Left to spend/.test(e.main), e);
    ok("it can't be tapped", e.inert, e);
    ok("it has the screens' own look meanwhile", e.styles > 0, e);
    ok("from today, it doesn't say it's old", !/These figures are from/.test(e.main), e.main.slice(0, 200));
    await p.waitForFunction(() => window.BudgieApp && document.querySelector(".n-status") && !document.querySelector("[data-snap]"), null, {timeout: 15000});
    const after = await p.evaluate(() => ({inert: !!document.querySelector("[inert]"), styles: document.querySelectorAll("style[data-snap]").length, busy: document.querySelector("#main").getAttribute("aria-busy")}));
    ok("the real Home takes its place, and can be tapped", !after.inert && !after.styles && !after.busy, after);
    // from an earlier day
    await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("budgie.snap")); s.day = "2026-12-01"; localStorage.setItem("budgie.snap", JSON.stringify(s)); BudgieApp.go("pots"); });
    e = await early();
    ok("one from an earlier day says so, in full words", e.snap && /These figures are from Tuesday 1 December\. Budgie is updating them\./.test(e.main), e.main.slice(0, 200));
    await p.waitForFunction(() => window.BudgieApp && document.querySelector(".n-status") && !document.querySelector("[data-snap]"), null, {timeout: 15000});
    await p.waitForTimeout(1600);
    ok("and today's takes its place once Home is drawn", await p.evaluate(() => JSON.parse(localStorage.getItem("budgie.snap")).day !== "2026-12-01"));
    // never with the fingerprint lock, in Show and tell, or with amounts hidden since it was taken
    for (const [label, set, undo] of [["the fingerprint lock on", "localStorage.setItem('budgie.lock', JSON.stringify({id: 'x'}))", "localStorage.removeItem('budgie.lock')"],
      ["Show and tell on", "localStorage.setItem('budgie.prefs', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('budgie.prefs') || '{}'), {demo: true})))", "localStorage.setItem('budgie.prefs', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('budgie.prefs') || '{}'), {demo: false})))"],
      ["amounts hidden since", "localStorage.setItem('budgie.prefs', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('budgie.prefs') || '{}'), {hide: true})))", "localStorage.setItem('budgie.prefs', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('budgie.prefs') || '{}'), {hide: false})))"]]) {
      await p.evaluate(set); e = await early();
      ok("no picture with " + label, !e.snap && !/Left to spend/.test(e.main), e);
      await p.waitForFunction(() => window.BudgieApp, null, {timeout: 15000}); await p.evaluate(undo);
    }
    // the lock turned on in the app takes the picture away
    slow = 0; await p.reload(); await p.waitForFunction(() => window.BudgieApp && document.querySelector(".n-status")); await p.waitForTimeout(1600);
    ok("(the picture is back)", await p.evaluate(() => !!localStorage.getItem("budgie.snap")));
    // Budgie never starts (a broken copy): the picture gives way to "Load Budgie again"
    broken = true; errors.length = 0;
    await p.reload({waitUntil: "domcontentloaded"}); await p.waitForTimeout(500);
    ok("(Budgie really didn't start)", await p.evaluate(() => !window.BudgieApp));
    await p.waitForFunction(() => /Budgie is taking a while to start/.test(document.querySelector("#main").innerText), null, {timeout: 16000}).catch(() => {});
    const stuck = await p.evaluate(() => ({text: document.querySelector("#main").innerText, inert: document.querySelector("#main").hasAttribute("inert"), btn: !!document.getElementById("bootReload")}));
    ok("if Budgie never starts, the picture gives way to Load Budgie again", /taking a while to start/.test(stuck.text) && stuck.btn && !stuck.inert, stuck);
    broken = false;
    await p.click("#bootReload"); await p.waitForFunction(() => window.BudgieApp && document.querySelector(".n-status"), null, {timeout: 15000});
    ok("and Load Budgie again starts it", true);
    errors.length = 0;
    // disconnecting takes the picture away
    await p.evaluate(() => { BudgieApp.go("more"); }); 
    await p.evaluate(() => { const b = document.createElement("button"); b.dataset.a = "disconnect2"; document.getElementById("main").appendChild(b); b.click(); });
    ok("disconnecting takes the picture away", await p.evaluate(() => !localStorage.getItem("budgie.snap")));
    e = await early();
    ok("so a disconnected phone opens on Connect, with no picture", !e.snap && !/Left to spend/.test(e.main), e);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
