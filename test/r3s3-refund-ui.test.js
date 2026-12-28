// Money back on Home: a refund the bank feed files to an area gives that area its money back, but Home's Latest
// payments only listed money going out, so an area's left went up by £15 with nothing to say why. A refund is listed
// with a plus, where it went and "Money back", and tapping it opens it to move, like a payment.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    for (const easy of [false, true]) {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      if (easy) await p.addInitScript(() => localStorage.setItem("budgie.prefs", JSON.stringify({mode: "system", colour: "", special: "", size: "normal", easy: true, _local: true})));
      await p.clock.setFixedTime(new Date("2026-12-12T18:00:00Z"));
      await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      await p.evaluate(() => {
        BudgieApp.put("transactions", {id: "t-ref-buy", date: "2026-12-10", person: "ethan", amount: 40, budget: "e-fun", account: "e-main", note: "Shoe shop"}, true);
        BudgieApp.put("transactions", {id: "t-ref-back", date: "2026-12-12", person: "ethan", amount: -15, budget: "e-fun", account: "e-main", note: "Shoe shop", review: true}, true);
        BudgieApp.go("today");
      });
      const tag = easy ? "Easy read: " : "";
      const rows = await p.evaluate(() => [...document.querySelectorAll(".n-pay")].map(x => x.innerText.replace(/\n/g, " ")));
      const back = rows.find(x => /\+£15\.00/.test(x)) || "";
      ok(tag + "the refund is on Latest payments, with a plus, where it went and 'Money back'", /Shoe shop/.test(back) && /Fun/.test(back) && /Money back/.test(back), rows);
      ok(tag + "the purchase is still there as money out", rows.some(x => /Shoe shop £40\.00/.test(x)), rows);
      const fun = await p.evaluate(() => { const a = [...document.querySelectorAll(".n-ar")].find(x => /Fun/.test(x.innerText)); return a ? a.innerText.replace(/\n/g, " ") : ""; });
      if (!easy) ok("Fun counts it: £25.00 spent", /£25\.00 of/.test(fun), fun);
      await p.click(".n-pay[data-v=t-ref-back]"); await p.waitForTimeout(300);
      const sheet = await p.evaluate(() => document.querySelector("#sheets").innerText);
      ok(tag + "tapping it says it's money back, to Main, and where it can go", /£15\.00 back today, to Main account/.test(sheet) && /Counted in/.test(sheet) && /Fun/.test(sheet), sheet);
      ok(tag + "buttons fit", await p.evaluate(() => [...document.querySelectorAll("#main .btn, #sheets .btn")].every(b => b.scrollWidth <= b.clientWidth)));
      ok(tag + "no errors", errors.length === 0, errors);
      await p.waitForTimeout(1200); await ctx.close();
    }
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
