// Every screen Sophie can open, in Easy read at 320: no dots between bits of a line, no short dates, no shorthand or
// jargon (To do, period, LISA, loan to value, £200k, the like, coming soon...), her own word for Spaces on the Money
// tab, and a pay month named by its dates, never by the next month's name. Buttons fit and nothing is wider than the
// screen. Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const fit = (p) => p.evaluate(() => [...document.querySelectorAll("#main button, #nav button, #sheets button")].filter(b => b.offsetParent && b.innerText.trim()).map(b => {
  const r = b.getBoundingClientRect(); return {t: b.innerText.trim(), over: b.scrollWidth > b.clientWidth + 1, off: r.right > innerWidth + 1};
}).filter(x => x.over || x.off));
const easy = (p, on) => p.evaluate(on => { const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = on; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); }, on);
const SCREENS = ["today", "pots", "partner", "plan", "more", "money", "payments", "bills", "goals", "checkin", "settings", "sharing", "emailset", "spare", "reconcile", "health",
  "insights", "ahead", "house", "lisa", "networth", "purchase", "cooldown", "debts", "gifts", "rules", "payday"];
const shortDate = /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d|\d (Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b|\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}/;
const jargon = /\bTo do\b|coming soon|grabs you|Show the app off|and the like|Current-account|can-spend-today|against plan|pay period|this period|Forecast &|\bLISAs?\b|loan to value|£\d+k\b|Configure|discrepanc|checkpoint/;

(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 320, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
    await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await easy(p, true);
    for (const v of SCREENS) {
      await p.evaluate(v => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go(v); }, v); await p.waitForTimeout(150);
      const t = await p.evaluate(() => document.querySelector("#top").innerText + "\n" + document.querySelector("#main").innerText);
      ok(v + ": no dots between bits of a line", !/ · /.test(t), (t.match(/.{0,40} · .{0,20}/) || [""])[0]);
      ok(v + ": no short dates", !shortDate.test(t), (t.match(new RegExp(".{0,30}(" + shortDate.source + ").{0,10}")) || [""])[0]);
      ok(v + ": no shorthand or jargon", !jargon.test(t), (t.match(new RegExp(".{0,40}(" + jargon.source + ").{0,20}")) || [""])[0]);
      ok(v + ": buttons fit at 320", (await fit(p)).length === 0, await fit(p));
      ok(v + ": no wider than the screen", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    }
    await p.evaluate(() => BudgieApp.go("money")); await p.waitForTimeout(150);
    const money = await p.locator("#main").innerText();
    ok("Money: her word, Spaces, not Pots", (await p.evaluate(() => [...document.querySelectorAll("#main [data-a=cTab]")].map(b => b.innerText.trim()))).includes("Spaces") && !/\bPots\b/.test(money), money.slice(0, 300));
    ok("Money: the pay month is named by its dates, not January in December", !/January 2027/.test(money) && /Pay month\s*Thursday 24 December\s*to Wednesday 27 January/.test(money), money.slice(0, 300));
    await p.evaluate(() => BudgieApp.go("payments")); await p.waitForTimeout(150);
    ok("Payments: titled by when the pay month starts", /Pay month from Thursday 24 December/.test(await p.locator("#top").innerText()), await p.locator("#top").innerText());
    await p.evaluate(() => BudgieApp.go("house")); await p.waitForTimeout(150);
    ok("House: prices in full", /£200,000/.test(await p.locator("#main").innerText()));
    // Easy read off: the usual names
    await easy(p, false); await p.evaluate(() => BudgieApp.go("money")); await p.waitForTimeout(150);
    ok("Easy read off: Money keeps the pay month's name", /Jan(uary)? 2027/.test(await p.locator("#main").innerText()), (await p.locator("#main").innerText()).slice(0, 300));
    ok("Easy read off: still Spaces for her", (await p.evaluate(() => [...document.querySelectorAll("#main [data-a=cTab]")].map(b => b.innerText.trim()))).includes("Spaces"));
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log("r2s4-words-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
