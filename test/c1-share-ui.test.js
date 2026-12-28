// A split payment shows your share, the amount the area counts, on Home's latest payments and in the area's own list,
// and your partner's split payments into the area are in that list too, so it adds up to what's spent.
// Made-up household only (test/server.js).
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
const tap = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v !== undefined) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); }, [a, v]);
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
    const fun = await p.evaluate(() => BudgieApp.db().budgets.filter(b => b.person === "ethan" && /fun/i.test(b.name))[0].id);
    // his £23.40 split half each, and a £10.00 one of his own
    await p.evaluate((fun) => { BudgieApp.put("transactions", {id: "tx-c1-split", person: "ethan", date: "2026-12-10", amount: 23.4, budget: fun, split: "half", note: "Cinema for two"}, true); BudgieApp.put("transactions", {id: "tx-c1-own", person: "ethan", date: "2026-12-09", amount: 10, budget: fun, note: "Comic"}, true); }, fun);
    await tap(p, "tab", "today"); await p.waitForTimeout(250);
    const row = await p.locator('#main .n-pay[data-v="tx-c1-split"]').innerText();
    ok("Home: the split payment shows your share, £11.70, and says it's your share of £23.40", /£11\.70/.test(row) && /Your share of £23\.40/.test(row) && !/^£23\.40$/m.test(row), row);
    const own = await p.locator('#main .n-pay[data-v="tx-c1-own"]').innerText();
    ok("Home: a payment of your own is just its amount", /£10\.00/.test(own) && !/share/i.test(own), own);
    await tap(p, "nArea", fun); await p.waitForTimeout(250);
    const sheet = await p.locator("#sheets").innerText();
    ok("the area's list: your share of the split one", /Cinema for two\s*£11\.70/.test(sheet) && /your share of £23\.40/.test(sheet), sheet.slice(0, 700));
    // the list adds up to what the area says is spent
    const sum = await p.evaluate(() => [...document.querySelectorAll("#sheets .n-pays .n-pay .v")].reduce((t, el) => t + parseFloat(el.innerText.replace(/[£,]/g, "")), 0));
    const spent = await p.evaluate((fun) => window.Budgie.budgetState(BudgieApp.db(), "ethan", window.Budgie.periodAt(BudgieApp.db(), "ethan", "2026-12-10"))[fun].spent, fun);
    ok("the area's list adds up to what's spent", Math.abs(sum - spent) < 0.005, {sum, spent});
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
