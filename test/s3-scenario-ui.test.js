// Car scenarios: the car price doesn't start as a house goal's target, and the words fit any household (no one car's name).
// Made-up household only (test/server.js).
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
const tap = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v !== undefined) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); }, [a, v]);
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 320, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
    await tap(p, "go", "scenarios"); await p.waitForTimeout(200);
    const goal = await p.evaluate(() => { const s = document.querySelector("#flowScenarioGoal"); return s.options[s.selectedIndex].text; });
    ok("(the made-up household has only a house goal)", /House/.test(goal), goal);
    ok("the car price is empty, not the house goal's £60,000", (await p.inputValue("#flowScenarioPrice")) === "", await p.inputValue("#flowScenarioPrice"));
    ok("no one household's car is named", !/Panda/.test(await p.locator("#main").innerText()), await p.locator("#main").innerText());
    // with a car goal, its target is the price to start from
    await p.evaluate(() => BudgieApp.put("goals", {id: "g-s3-car", owners: "ethan", name: "Next car", target: 5000, kind: "car", accounts: "e-isa"}));
    await tap(p, "go", "scenarios"); await p.waitForTimeout(200);
    ok("a car goal is picked, and its target is the price", (await p.inputValue("#flowScenarioGoal")) === "g-s3-car" && (await p.inputValue("#flowScenarioPrice")) === "5000", [await p.inputValue("#flowScenarioGoal"), await p.inputValue("#flowScenarioPrice")]);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
