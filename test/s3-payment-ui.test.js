// A payment's More options only offer what fits it: money out can be a payment plan or a bill payment (no Refund that
// can only say no, no One-off that is Details again); money in can be one-off or a refund. Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
const tap = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v !== undefined) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); }, [a, v]);
const opts = p => p.evaluate(() => [...document.querySelectorAll("#sheets button")].filter(b => b.offsetParent).map(b => b.innerText.trim()));
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 320, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
    await p.evaluate(() => { BudgieApp.put("transactions", {id: "t-s3-out", date: "2026-12-09", person: "ethan", amount: 42.1, note: "Corner shop", budget: "e-food-b", account: "e-food", source: "app"}); BudgieApp.put("transactions", {id: "t-s3-in", date: "2026-12-09", person: "ethan", amount: -12, note: "Money back", account: "e-main", source: "app"}); });
    await p.waitForTimeout(150);
    await tap(p, "payedit1", "t-s3-out"); await p.waitForTimeout(100);
    const out = await opts(p);
    ok("money out: a payment plan or a bill payment, and details", out.includes("Payment plan") && out.includes("Bill payment") && out.includes("Details and budget"), out);
    ok("money out: no Refund (only money in can be one) and no One-off (that's Details again)", !out.includes("Refund") && !out.includes("One-off"), out);
    const rows = await p.evaluate(() => { const b = [...document.querySelectorAll("#sheets .c-choice-grid button")]; return b.map(x => Math.round(x.getBoundingClientRect().top)); });
    ok("money out: the two choices sit on one row", rows.length === 2 && rows[0] === rows[1], rows);
    await p.evaluate(() => document.querySelector("#sheets").innerHTML = "");
    await tap(p, "payedit1", "t-s3-in"); await p.waitForTimeout(100);
    const inn = await opts(p);
    ok("money in: one-off or a refund, and details", inn.includes("One-off") && inn.includes("Refund") && inn.includes("Details and budget"), inn);
    ok("money in: no payment plan or bill payment (they can only say no)", !inn.includes("Payment plan") && !inn.includes("Bill payment"), inn);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
