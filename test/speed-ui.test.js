// Run with the test server: PORT=8790 node test/server.js, then PORT=8790 node test/speed-ui.test.js
// The phone's side of a sync with a lot of data: a full refresh of many rows takes moments, not seconds, and the phone's
// copy is only written again when a sync changed something in it. Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
(async () => {
  const browser = await pw.chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 390, height: 854}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    // a full refresh brings 20,000 more made-up payments (and one twice), as two years of a bank feed would
    let extra = 0, hold = false;
    await p.route("**/exec", async route => {
      const body = JSON.parse(route.request().postData() || "{}"), held = hold ? body.ops || [] : [];
      // (held: the sheet is busy for the changes this phone sends, so they wait on the phone)
      const res = await route.fetch(hold ? {postData: JSON.stringify(Object.assign({}, body, {ops: []}))} : undefined), j = await res.json();
      if (held.length) j.rejected = held.map((o, i) => ({i, table: o.table, id: (o.row || {}).id || o.id, error: "Your sheet is busy", retry: true, notTried: true}));
      if (body.full && extra && j.ok && j.rows) {
        for (let i = 0; i < extra; i++) j.rows.transactions.push({id: "sp-big-" + i, date: "2026-" + String(1 + (i % 12)).padStart(2, "0") + "-10", person: "ethan", amount: 1 + (i % 7), budget: "e-fun", account: "e-main", note: "Made up " + i, updated: 1000 + i});
        j.rows.transactions.push({id: "sp-big-5", date: "2026-05-10", person: "ethan", amount: 99, budget: "e-fun", account: "e-main", note: "Sent twice", updated: 999999});
        j.count += extra + 1;
      }
      await route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify(j)});
    });
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing, null, {timeout: 60000});
    await p.waitForTimeout(500);
    // a change waiting to go up stays on top of what the sheet sends
    extra = 20000; hold = true;
    const r = await p.evaluate(async () => {
      const A = BudgieApp, S = A.S;
      S.data.queue.push({op: "put", table: "transactions", row: {id: "sp-big-7", date: "2026-08-10", person: "ethan", amount: 7.77, budget: "e-fun", account: "e-main", note: "Changed here"}});
      const s = performance.now(); await A.sync(true);
      const ms = performance.now() - s, tx = S.data.tables.transactions, ids = {}; let dupes = 0; tx.forEach(x => { if (ids[x.id]) dupes++; ids[x.id] = x; });
      return {ms: Math.round(ms), last: S.lastSyncMs, n: tx.filter(x => /^sp-big-/.test(x.id)).length, dupes, twice: ids["sp-big-5"] && ids["sp-big-5"].note, waiting: ids["sp-big-7"] && ids["sp-big-7"].note, queue: S.data.queue.length};
    });
    hold = false;
    console.log("full refresh with 20,000 more payments: " + r.ms + " ms (sync " + r.last + " ms)");
    ok("full refresh: every row arrives once", r.n === 20000 && r.dupes === 0, r);
    ok("full refresh: a row sent twice is the later one", r.twice === "Sent twice", r.twice);
    ok("full refresh: a change waiting to go up stays on top", r.waiting === "Changed here" && r.queue === 1, r);
    ok("full refresh: in moments, not seconds", r.last < 2500, r.last);
    extra = 0;
    await p.evaluate(() => { BudgieApp.S.data.queue = []; });
    await p.evaluate(() => BudgieApp.sync(true));

    // the phone's copy is written again only when a sync changed something in it
    const saved = () => p.evaluate(() => BudgieApp.S.data.savedAt);
    await p.evaluate(() => BudgieApp.sync(false));
    let a = await saved(); await p.waitForTimeout(30);
    await p.evaluate(() => BudgieApp.sync(false));
    ok("saving: a sync that brought nothing doesn't write the copy again", await saved() === a, {a, b: await saved()});
    // (Sophie logs a payment Ethan can see: his next sync brings it, and saves it)
    const sophie = await browser.newContext({serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), sp = await sophie.newPage();
    await sp.goto(links.sophie); await sp.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing, null, {timeout: 60000});
    await sp.evaluate(async () => { BudgieApp.put("transactions", {id: "sp-shared-1", date: "2026-12-27", person: "sophie", amount: 12, budget: "s-food", account: "s-main", split: "half", note: "Made-up shop"}, true); await new Promise(r => setTimeout(r, 600)); while (BudgieApp.S.syncing || BudgieApp.S.data.queue.length) await new Promise(r => setTimeout(r, 100)); });
    await sophie.close();
    a = await saved(); await p.waitForTimeout(30);
    await p.evaluate(() => BudgieApp.sync(false));
    ok("saving: a sync that brought something writes it", await saved() !== a && await p.evaluate(() => BudgieApp.S.data.tables.transactions.some(x => x.id === "sp-shared-1")));
    // (and the sheet's time is written at least every ten minutes)
    await p.evaluate(() => { BudgieApp.S.data.savedAt = Date.now() - 11 * 60000; });
    a = await saved(); await p.evaluate(() => BudgieApp.sync(false));
    ok("saving: after ten minutes the copy is written anyway", await saved() !== a);
    // (a change made on the phone is written straight away, as always)
    a = await saved(); await p.waitForTimeout(30);
    await p.evaluate(() => BudgieApp.put("transactions", {id: "sp-e-2", date: "2026-12-27", person: "ethan", amount: 3, budget: "e-fun", account: "e-main", note: "Made up"}, true));
    ok("saving: a change on the phone is written at once", await saved() !== a);
    // and what was written is what's on the phone after it's opened again
    await p.waitForFunction(() => !BudgieApp.S.syncing && !BudgieApp.S.data.queue.length, null, {timeout: 30000});
    await p.reload(); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing, null, {timeout: 60000});
    ok("saving: opened again, everything is there", await p.evaluate(() => ["sp-shared-1", "sp-e-2"].every(id => BudgieApp.S.data.tables.transactions.some(x => x.id === id))));
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(fails ? fails + " failed, " + passes + " passed" : "All " + passes + " passed");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
