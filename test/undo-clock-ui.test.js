// Run with the test server: PORT=8790 node test/server.js, then PORT=8790 node test/undo-clock-ui.test.js
// A payment deleted and put back (Undo) on a phone whose clock is ahead of Google's, while another phone changed it:
// putting it back only undoes the delete, and the other phone's change stays. Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const links = require("./.links.json"), PORT = +process.env.PORT || 8790;
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
const tap = (p, a, v, where) => p.evaluate(([a, v, where]) => { const x = document.createElement("button"); x.dataset.a = a; if (v !== undefined) x.dataset.v = v; x.style.display = "none"; document.querySelector(where || "#main").appendChild(x); x.click(); }, [a, v, where]);
const settled = p => p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing && !BudgieApp.S.data.queue.length, null, {timeout: 30000});
(async () => {
  const browser = await pw.chromium.launch();
  try {
    const mk = async () => { const ctx = await browser.newContext({viewport: {width: 390, height: 854}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}); return {ctx, p: await ctx.newPage()}; };
    const A = await mk(), Bp = await mk(), errors = [];
    [A.p, Bp.p].forEach(p => p.on("pageerror", e => errors.push(e.message)));
    // this phone's clock is two hours ahead of the sheet's
    await A.p.clock.setFixedTime(new Date(Date.now() + 2 * 3600000));
    await A.p.goto(links.ethan); await settled(A.p);
    await A.p.evaluate(() => BudgieApp.put("transactions", {id: "uc-1", date: "2026-12-20", person: "ethan", amount: 14.2, budget: "e-fun", account: "e-main", note: "Cinema"}, true));
    await A.p.waitForTimeout(600); await settled(A.p);
    await Bp.p.goto(links.ethan); await settled(Bp.p);
    // offline: delete it, then Undo
    let offline = true; await A.p.route("**/exec", r => offline ? r.abort() : r.continue());
    await A.p.evaluate(() => { BudgieApp.S.ui.payEdit = "uc-1"; });
    await tap(A.p, "pedel"); await A.p.waitForTimeout(100);
    await A.p.evaluate(() => document.querySelector('#toast [data-a="undo"]').click()); await A.p.waitForTimeout(100);
    ok("undo: back on this phone straight away", await A.p.evaluate(() => { const r = BudgieApp.S.data.tables.transactions.find(x => x.id === "uc-1"); return !!r && !r.deleted; }));
    // meanwhile the other phone changes its note
    await Bp.p.evaluate(() => { const r = BudgieApp.S.data.tables.transactions.find(x => x.id === "uc-1"); BudgieApp.put("transactions", Object.assign({}, r, {note: "Cinema with popcorn"}), true); });
    await Bp.p.waitForTimeout(600); await settled(Bp.p);
    // back online
    offline = false; await A.p.evaluate(() => BudgieApp.sync(false)); await settled(A.p);
    const sheet = JSON.parse(await (await fetch("http://localhost:" + PORT + "/dump?transactions")).text()).find(x => x.id === "uc-1");
    ok("undo: the payment is in the sheet", !!sheet && !/^(true|yes)$/i.test(String(sheet.deleted)), sheet);
    ok("undo: the other phone's change to it stays", sheet && sheet.note === "Cinema with popcorn", sheet && sheet.note);
    ok("no errors", errors.length === 0, errors);
    await A.ctx.close(); await Bp.ctx.close();
  } finally { await browser.close(); }
  console.log(fails ? fails + " failed, " + passes + " passed" : "All " + passes + " passed");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
