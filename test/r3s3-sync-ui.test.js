// A sync that brings nothing new (every minute while Budgie is open, and on every open) keeps the engine's figures
// instead of working everything out again (about a third of a second each time on a slow phone); one that brings a
// change works them out again, so the change shows.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-12T18:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
    // count the engine's loads
    await p.evaluate(() => { const real = Budgie.load; window.__loads = 0; Budgie.load = function () { window.__loads++; return real.apply(this, arguments); }; BudgieApp.go("today"); });
    const quiet = await p.evaluate(async () => { const db0 = BudgieApp.db(); window.__loads = 0; await BudgieApp.sync(false); const same = BudgieApp.db() === db0; BudgieApp.render(); return {loads: window.__loads, same, home: document.querySelector(".n-status") ? document.querySelector(".n-status").innerText : ""}; });
    ok("a sync with nothing new keeps the engine's figures", quiet.loads === 0 && quiet.same, quiet);
    ok("and Home is still there", /Payday/.test(quiet.home), quiet.home);
    // a payment logged elsewhere (another phone, the bank feed): the next sync brings it, and Home shows it
    const cfg = JSON.parse(Buffer.from(links.ethan.split("#connect=")[1], "base64url").toString());
    const r = await (await fetch(cfg.u, {method: "POST", body: JSON.stringify({key: cfg.k, ops: [{op: "put", table: "transactions", row: {id: "t-sync-elsewhere", date: "2026-12-12", person: "ethan", amount: 12.34, budget: "e-fun", account: "e-main", note: "Logged elsewhere"}}]})})).json();
    ok("(the sheet took the payment)", r.ok, r);
    const after = await p.evaluate(async () => { window.__loads = 0; await BudgieApp.sync(false); BudgieApp.render(); return {loads: window.__loads, latest: [...document.querySelectorAll(".n-pay")].map(x => x.innerText.replace(/\n/g, " "))}; });
    ok("a sync that brings a change works the figures out again", after.loads >= 1, after.loads);
    ok("so the payment shows on Home", after.latest.some(x => /Logged elsewhere £12\.34/.test(x)), after.latest);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
