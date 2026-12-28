// A payment added by hand can be deleted straight from the sheet Home opens (O15: it took four taps, through More options
// and Details and budget), with Undo; one from the bank keeps Delete in More options. Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [295, 412]) {
      const ctx = await browser.newContext({viewport: {width, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate((w) => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); const A = BudgieApp;
        A.put("transactions", {id: "del-cash-" + w, date: "2026-12-27", person: "ethan", amount: 14.2, note: "Made-up market stall", budget: "e-fun", account: "e-main"});
        A.go("today"); }, width);
      await p.waitForTimeout(200);
      const funBefore = await p.evaluate(() => [...document.querySelectorAll(".n-ar")].find(x => /Fun/.test(x.querySelector(".k").innerText)).querySelector(".v").innerText);
      // tap 1: the payment on Home; tap 2: Delete
      await p.click('#main .n-pay[data-v="del-cash-' + width + '"]'); await p.waitForTimeout(150);
      const btns = await p.evaluate(() => [...document.querySelectorAll("#sheets .two button")].map(b => ({t: b.innerText.trim(), top: Math.round(b.getBoundingClientRect().top), fits: b.scrollWidth <= b.clientWidth})));
      ok(width + ": the sheet has Delete beside More options and Close", btns.map(b => b.t).join("|") === "More options|Delete|Close", btns);
      const tops = [...new Set(btns.map(b => b.top))];
      ok(width + ": the three buttons fit, side by side or one under another", btns.every(b => b.fits) && (tops.length === 1 || tops.length === 3), btns);
      await p.click('#sheets [data-a=nPayDel]'); await p.waitForTimeout(200);
      const gone = await p.evaluate((w) => ({row: !!document.querySelector('#main .n-pay[data-v="del-cash-' + w + '"]'), del: BudgieApp.db().transactions.filter(x => x.id === "del-cash-" + w).length === 0, toast: document.querySelector("#toast").innerText}), width);
      ok(width + ": deleted in two taps, with Undo", !gone.row && /Payment deleted/.test(gone.toast) && /Undo/.test(gone.toast), gone);
      const funMid = await p.evaluate(() => [...document.querySelectorAll(".n-ar")].find(x => /Fun/.test(x.querySelector(".k").innerText)).querySelector(".v").innerText);
      ok(width + ": Fun gets the money back", +funMid.replace(/[£,]/g, "") - +funBefore.replace(/[£,]/g, "") > 14.19, [funBefore, funMid]);
      await p.click("#toast [data-a=undo]"); await p.waitForTimeout(250);
      ok(width + ": Undo brings it back", await p.locator('#main .n-pay[data-v="del-cash-' + width + '"]').count() === 1);
      // a bank payment (the server keeps bank rows for the feed, so it's put on this phone only): no quick Delete
      await p.waitForFunction(() => !BudgieApp.S.syncing && !BudgieApp.S.data.queue.length); await p.waitForTimeout(300);
      const bk = await p.evaluate((w) => { const a = BudgieApp, t = JSON.parse(JSON.stringify(a.S.data.tables)); t.transactions.push({id: "bk-del-" + w, bankId: "tx_made_up_" + w, date: "2026-12-26", person: "ethan", amount: 9.99, note: "Made-up bank shop", budget: "e-fun", account: "e-main"}); Object.assign(a.db(), Budgie.load(t, "2026-12-28")); a.go("today");
        const row = document.querySelector('#main .n-pay[data-v="bk-del-' + w + '"]'); if (!row) return null; row.click(); return {del: !!document.querySelector("#sheets [data-a=nPayDel]"), more: !!document.querySelector("#sheets [data-a=payedit1]")}; }, width);
      ok(width + ": a bank payment has no quick Delete", !!bk && !bk.del && bk.more, bk);
      ok(width + ": no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
