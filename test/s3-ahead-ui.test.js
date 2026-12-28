// Year ahead: what's left over isn't counted twice (once as saving, once as left), and when it goes to a spending budget
// (fun money) it's called that, not "left to save", and isn't added to savings. Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
const tap = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v !== undefined) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); }, [a, v]);
const money = s => +String(s).replace(/[£,]/g, "");
(async () => {
  const browser = await chromium.launch();
  try {
    for (const who of ["ethan", "sophie"]) {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
      await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      await tap(p, "go", "ahead"); await p.waitForTimeout(250);
      const t = await p.locator("#main").innerText();
      // a full pay month (not this one, which has money already in it): in − bills − budgets − saving = what's left
      const m = t.match(/Thu 28 Jan 2027[^\n]*\nIn £([\d,.]+) · bills £([\d,.]+) · budgets £([\d,.]+) · saving £([\d,.]+)\n£([\d,.]+)/) || t.match(/Thursday 28 January 2027[^\n]*\nIn £([\d,.]+) · bills £([\d,.]+) · budgets £([\d,.]+) · saving £([\d,.]+)\n£([\d,.]+)/) || t.match(/\n(?:\w+ )?\d+ \w+ 2027\nIn £([\d,.]+) · bills £([\d,.]+) · budgets £([\d,.]+) · saving £([\d,.]+)\n£([\d,.]+)/);
      ok(who + ": a later pay month adds up (in, less bills, budgets and saving, is what's left)", m && Math.abs(money(m[1]) - money(m[2]) - money(m[3]) - money(m[4]) - money(m[5])) < 0.01, m ? m.slice(1) : t.slice(0, 900));
      if (who === "sophie") ok("sophie: what's left goes to Fun, so it's 'left over for Fun', not saved", /Left over for Fun/.test(t) && !/Left to save/.test(t) && !/in savings now/.test(t), t.slice(0, 300));
      else ok("ethan: what's left goes to his Cash ISA, so it's left to save", /Left to save/.test(t) && /in savings now/.test(t), t.slice(0, 300));
      ok(who + ": no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
