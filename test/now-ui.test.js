// Budgie 2 in a real browser against the fake backend (test/server.js). Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json"), path = require("path"), fs = require("fs");
const out = process.env.SHOTS; if (out) fs.mkdirSync(out, {recursive: true});
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
const tap = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v !== undefined) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); }, [a, v]);
const text = (p) => p.evaluate(() => document.querySelector("#main").innerText);
// every visible button's text fits on its line, and nothing sticks out of the screen
const fit = (p) => p.evaluate(() => [...document.querySelectorAll("#main button, #nav button, #sheets button")].filter(b => b.offsetParent && b.innerText.trim()).map(b => {
  const r = b.getBoundingClientRect(); return {t: b.innerText.trim(), over: b.scrollWidth > b.clientWidth + 1, off: r.right > innerWidth + 1};
}).filter(x => x.over || x.off));

(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [320, 384, 412]) {
      const ctx = await browser.newContext({viewport: {width, height: 854}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
      await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      const nav = await p.evaluate(() => [...document.querySelectorAll("#nav button")].map(b => b.innerText.trim()));
      ok(width + ": the tabs are Home, Pots, the partner, Plan and More", JSON.stringify(nav) === JSON.stringify(["Home", "Pots", "Sophie", "Plan", "More"]), nav);
      const home = await text(p);
      ok(width + ": Home opens with where you stand", await p.locator(".n-status h2").count() === 1 && /moves? to make|All set|short before payday|Waiting for your pay/.test(home), home.slice(0, 200));
      ok(width + ": every pot is listed with what it has and needs", await p.locator(".n-row").count() >= 3 && /Needs £/.test(home), home.slice(0, 400));
      ok(width + ": Home keeps to where you stand, the moves, what's left to spend and the pots", /Left to spend/.test(home) && /Can I afford something\?/.test(home) && !/The next seven days/.test(home) && !/Recent/.test(home), home);
      ok(width + ": Home is short: no more than about three screens", await p.evaluate(() => document.querySelector("#main").scrollHeight) < 854 * 3.2, await p.evaluate(() => document.querySelector("#main").scrollHeight));
      ok(width + ": buttons fit on Home", (await fit(p)).length === 0, await fit(p));
      if (out && width === 384) await p.screenshot({path: path.join(out, "now-home.png"), fullPage: true});
      // payday and spare sit side by side
      const tags = await p.evaluate(() => [...document.querySelectorAll(".n-status .n-tags > *")].map(x => x.getBoundingClientRect().top));
      ok(width + ": payday and spare sit side by side", tags.length >= 1 && tags.every(t => Math.abs(t - tags[0]) < 2), tags);
      // Main is judged on what it has once the moves are made
      const mainTag = await p.evaluate(() => { const r = [...document.querySelectorAll(".n-row")].filter(x => /Main/.test(x.querySelector(".k").innerText))[0]; return r ? r.querySelector(".t").innerText : null; });
      ok(width + ": Main's tag says enough, short or after the moves", mainTag !== null && /^(enough|enough after the moves|£[\d,.]+ short|)$/.test(mainTag), mainTag);
      // can I afford it: a sheet from Left to spend; which budget is a picker, not a wrapping row of buttons
      await p.locator("[data-a=nAffordOpen]").click(); await p.waitForTimeout(100);
      ok(width + ": buttons fit in the afford sheet", (await fit(p)).length === 0, await fit(p));
      ok(width + ": the budgets to check against are a picker", await p.locator("select#nAffordB").count() === 1 && await p.locator(".n-afford ~ .n-chips").count() === 0);
      const firstB = await p.evaluate(() => document.querySelector("#nAffordB").options[0].value);
      await p.selectOption("#nAffordB", firstB);
      ok(width + ": picking a budget keeps it", await p.evaluate(() => document.querySelector("#nAffordB").value) === firstB && await p.evaluate(() => BudgieApp.S.ui.afford.budget) === firstB);
      const funB = await p.evaluate(() => [...document.querySelector("#nAffordB").options].filter(o => /fun/i.test(o.text))[0].value);
      await p.selectOption("#nAffordB", funB);
      await p.fill("#nAffordAmt", "5"); await tap(p, "nAfford");
      ok(width + ": £5 of fun is a yes", /^Yes/.test(await p.locator(".n-answer b").innerText()), await p.locator(".n-answer").innerText().catch(() => ""));
      await p.fill("#nAffordAmt", "99999"); await tap(p, "nAfford");
      ok(width + ": £99,999 isn't", /savings/i.test(await p.locator(".n-answer b").innerText()), await p.locator(".n-answer").innerText().catch(() => ""));
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      // the spare money, worked out
      await p.locator("[data-a=nSpare]").click();
      ok(width + ": spare money shows how it's worked out", /spare is worked out/.test(await p.locator("#sheets").innerText()) && await p.locator("#sheets .n-ledger tr.tot").count() === 1);
      ok(width + ": buttons fit in the spare sheet", (await fit(p)).length === 0, await fit(p));
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      // a pot opens on the Pots tab
      await p.locator(".n-row").nth(1).click(); await p.waitForTimeout(150);
      const pots = await text(p);
      ok(width + ": a pot opens Pots", /Day to day/.test(pots) && await p.locator(".n-pot").count() >= 3, pots.slice(0, 200));
      ok(width + ": buttons fit on Pots", (await fit(p)).length === 0, await fit(p));
      if (out && width === 384) await p.screenshot({path: path.join(out, "now-pots.png"), fullPage: true});
      // the moves: no bank reads this made-up household, so they're saved and the pots follow
      await tap(p, "tab", "today"); await p.waitForTimeout(100);
      if (await p.locator("[data-a=nMovesDone]").count()) {
        await tap(p, "nWhy"); ok(width + ": Why? explains each move", /Why these moves/.test(await p.locator("#sheets").innerText())); await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
        await p.locator("[data-a=nMovesDone]").click(); await p.waitForTimeout(200);
        ok(width + ": once the moves are made, every pot has what it needs", /All set/.test(await p.locator(".n-status h2").innerText()), await p.locator(".n-status").innerText());
      } else ok(width + ": no moves to make", /All set/.test(await p.locator(".n-status h2").innerText()));
      // plan
      await tap(p, "tab", "plan"); await p.waitForTimeout(100);
      const plan = await text(p);
      ok(width + ": Plan shows the next payday, goals and bills coming", /Next payday/.test(plan) && /Goals/.test(plan) && /The next two weeks/.test(plan), plan.slice(0, 300));
      ok(width + ": buttons fit on Plan", (await fit(p)).length === 0, await fit(p));
      // the weekly check-in
      await tap(p, "go", "checkin"); await p.waitForTimeout(100);
      ok(width + ": the check-in has its three steps", await p.locator(".n-steps li").count() === 3);
      ok(width + ": buttons fit in the check-in", (await fit(p)).length === 0, await fit(p));
      await p.locator("[data-a=nCheckinDone]").click(); await p.waitForTimeout(150);
      const weeks = await p.evaluate(() => window.Budgie.setting(BudgieApp.db(), "ethan", "checkin.weeks", ""));
      ok(width + ": checking in is remembered for the week", /2026-50/.test(weeks), weeks);
      // More keeps everything else
      await tap(p, "tab", "more"); await p.waitForTimeout(100);
      const more = await text(p);
      ok(width + ": More has Money, Add a payment and the old layout", /Money/.test(more) && /Add a payment/.test(more) && /Use the old layout/.test(more), more.slice(0, 300));
      ok(width + ": buttons fit on More", (await fit(p)).length === 0, await fit(p));
      ok(width + ": More is in groups, each a card with a gap above it", await p.evaluate(() => [...document.querySelectorAll(".n-group")].every(g => { const h = g.querySelector("h2").getBoundingClientRect(), c = g.querySelector(".card").getBoundingClientRect(); return c.top - h.bottom >= 4; }) && document.querySelectorAll(".n-group").length >= 5));
      const gaps = await p.evaluate(() => { const cs = [...document.querySelectorAll("#main .card")]; return cs.slice(1).map((c, i) => c.getBoundingClientRect().top - cs[i].getBoundingClientRect().bottom); });
      ok(width + ": no two blocks on More touch", gaps.every(g => g >= 8), gaps);
      await tap(p, "go", "themes"); await p.waitForTimeout(100);
      ok(width + ": Look and colours has 16 colours, any colour, and 14 themes", await p.locator(".swatches button").count() === 16 && await p.locator("input[type=color]").count() === 1 && await p.locator(".tcard").count() === 14);
      ok(width + ": buttons fit on Look and colours", (await fit(p)).length === 0, await fit(p));
      await p.evaluate(() => { const i = document.querySelector("input[type=color]"); i.value = "#d84315"; i.dispatchEvent(new Event("change", {bubbles: true})); }); await p.waitForTimeout(100);
      ok(width + ": a colour picked by hand is kept and used", await p.evaluate(() => BudgieApp.S.prefs.colour) === "#D84315" && await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim()) !== "#2F4FD8");
      await p.locator(".tcard[data-v=pine]").click(); await p.waitForTimeout(100);
      ok(width + ": a theme can be picked", await p.evaluate(() => BudgieApp.S.prefs.special) === "pine" && await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bg").trim()) === "#0E1712");
      await p.evaluate(() => { BudgieApp.S.prefs.special = ""; BudgieApp.S.prefs.colour = ""; BudgieThemes.apply({}); });
      ok(width + ": no errors", errors.length === 0, errors);
      await ctx.close();
    }
    // Sophie, easy read: full dates, and her Spaces
    {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => { const a = BudgieThemes.apply; BudgieThemes.apply = t => a(Object.assign({}, t, {easy: true})); BudgieApp.render(); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); });
      const home = await text(p);
      ok("Sophie: easy read writes the payday out in full", /Thursday 24 December/.test(home), home.slice(0, 300));
      ok("Sophie: her tab is Spaces", (await p.evaluate(() => [...document.querySelectorAll("#nav button")].map(b => b.innerText.trim())))[1] === "Spaces");
      ok("Sophie: buttons fit", (await fit(p)).length === 0, await fit(p));
      if (out) await p.screenshot({path: path.join(out, "now-sophie.png"), fullPage: true});
      // the old layout is one switch away, and back
      await p.evaluate(() => { localStorage.setItem("budgie.classic", "true"); }); await p.reload(); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      const nav = await p.evaluate(() => [...document.querySelectorAll("#nav button")].map(b => b.innerText.trim()));
      ok("the old layout: Today and Money are tabs again", nav[0] === "Today" && nav[1] === "Money", nav);
      await tap(p, "tab", "more"); await p.waitForTimeout(100);
      ok("and More offers the new Budgie back", /Use the new Budgie/.test(await text(p)));
      ok("Sophie: no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log(fails ? fails + " failed, " + passes + " passed" : "All " + passes + " Budgie 2 UI checks passed");
  process.exit(fails ? 1 : 0);
})();
