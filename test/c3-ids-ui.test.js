// No id is on the page twice (combine 3): More's "Can I afford it?" sheet opened over Home had the same ids as Home's
// own card (nAffordAmt, nAffordB, nAffordAns: round 3 sweep 4). The sheet's boxes have their own now, and each still
// answers its own question. Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const dups = p => p.evaluate(() => { const seen = {}, out = []; document.querySelectorAll("[id]").forEach(e => { if (seen[e.id]) out.push(e.id); seen[e.id] = true; }); return out; });
const act = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); x.remove(); }, [a, v]);
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-30T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("today"); }); await p.waitForTimeout(300);
    // Home's card answered first, so its area choice is there too
    await p.fill("#main #nAffordAmt", "5"); await p.click("#main [data-a=nAfford]"); await p.waitForTimeout(200);
    const homeAns = await p.locator("#main #nAffordAns").innerText();
    ok("Home answers", /Yes|No/.test(homeAns), homeAns);
    ok("Home alone: no id twice", (await dups(p)).length === 0, await dups(p));
    await act(p, "nAffordOpen"); await p.waitForTimeout(300);
    ok("More's sheet over Home: no id twice", (await dups(p)).length === 0, await dups(p));
    ok("the sheet's amount box has the focus", await p.evaluate(() => document.activeElement && document.activeElement.id === "nAffordAmt-m"));
    await p.fill("#sheets #nAffordAmt-m", "99999"); await p.click("#sheets [data-a=nAfford]"); await p.waitForTimeout(200);
    ok("the sheet answers in the sheet", /No/.test(await p.locator("#sheets #nAffordAns-m").innerText()), await p.locator("#sheets").innerText());
    ok("and Home's answer is still its own", (await p.locator("#main #nAffordAns").innerText()) === homeAns);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
