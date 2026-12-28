// Someone whose bank calls them Spaces reads "Space" (as her bank writes it) on Pots and in the weekly check-in, never "pot".
// Made-up household only (test/server.js).
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
const tap = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v !== undefined) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); }, [a, v]);
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
    await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
    ok("(the made-up Sophie's bank calls them Spaces)", /space/i.test(await p.evaluate(() => BudgieApp.db().people.filter(x => x.id === "sophie")[0].potWord)));
    await tap(p, "tab", "pots"); await p.waitForTimeout(150);
    const head = await p.locator("#main .n-quiet").first().innerText();
    ok("Pots says Space, not pot", /(What each Space has|Each Space against)/.test(head) && !/\bpot\b/i.test(head), head);
    // the check-in, once the moves are made
    await p.evaluate(() => { const pc = window.Budgie.potCheck(BudgieApp.db(), "sophie", "2026-12-10"); pc.moves.forEach((m, i) => BudgieApp.put("moves", {id: "mv-s3-" + i, date: "2026-12-10", person: "sophie", from: m.from, to: m.to, amount: m.amount, key: "check:2026-12-10:" + m.from + ":" + m.to})); });
    await tap(p, "go", "checkin"); await p.waitForTimeout(150);
    const ci = await p.locator("#main").innerText();
    ok("the check-in says every Space has what it needs", /Every Space has what it needs/.test(ci) && !/Every pot/.test(ci), ci);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
