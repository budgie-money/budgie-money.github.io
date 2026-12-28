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
    // the moves sheet is the list itself, and a pot the moves fill isn't shown as short
    {
      const ctx = await browser.newContext({viewport: {width: 390, height: 854}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
      await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      ok("on track: the top line doesn't repeat the left-to-spend figure", !/left to spend until payday/.test(await p.locator(".n-status p").innerText()), await p.locator(".n-status p").innerText());
      await tap(p, "nMoves"); await p.waitForTimeout(100);
      ok("the moves sheet has no card inside it", await p.locator("#sheets .card").count() === 0 && await p.locator("#sheets [data-a=nWhy]").count() === 1);
      ok("the moves sheet's buttons sit on one row", await p.evaluate(() => { const b = [...document.querySelectorAll("#sheets .two button")]; return b.length === 2 && Math.abs(b[0].getBoundingClientRect().top - b[1].getBoundingClientRect().top) < 2; }));
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      await tap(p, "tab", "pots"); await p.waitForTimeout(100);
      const pots = await text(p);
      ok("Pots: a pot the moves fill says so, calmly", /to come from the moves/.test(pots) && !/short of what it needs/.test(pots), pots.slice(0, 500));
      ok("moves sheet and pots: no errors", errors.length === 0, errors);
      await ctx.close();
    }
    // Payday, with the bank reading the accounts: the same moves as Home, worked out from what the pots have now
    {
      const ctx = await browser.newContext({viewport: {width: 320, height: 854}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
      await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      const load = (bank) => p.evaluate((bank) => {
        const a = BudgieApp, day = "2026-12-10", t = JSON.parse(JSON.stringify(a.S.data.tables)), now = Budgie.balances(Budgie.load(t, day), day);
        t.settings = (t.settings || []).concat([{person: "ethan", key: "payday.netFrom", value: "2026-10-29"}]);
        // the bank read every account today (a made-up move of the pay into a pot, by hand, at a different amount, already in it)
        if (bank) t.valuations = (t.valuations || []).concat(t.accounts.filter(x => x.owner === "ethan").map(x => ({id: "bk-ex-" + x.id, account: x.id, date: day, amount: now[x.id] || 0, updated: 1})));
        Object.assign(a.db(), Budgie.load(t, day)); a.go("payday");
        const pc = Budgie.potCheck(a.db(), "ethan", day);
        return {moves: pc.moves.length, waiting: pc.waiting, text: document.querySelector("#main").innerText, rows: document.querySelectorAll("#main .n-moves li").length};
      }, bank);
      const withBank = await load(true);
      ok("Payday with a bank: the pay and Home's moves, nothing to tick", !withBank.waiting && /Your pay/.test(withBank.text) && withBank.rows === withBank.moves && !/POTS AND CONTRIBUTIONS|Record transfer|needs .* more to fund/i.test(withBank.text), withBank);
      ok("Payday with a bank: buttons fit", (await fit(p)).length === 0, await fit(p));
      const noBank = await load(false);
      // (bank or no bank, Payday's moves are Home's: the old step list, with its own figures, is only in the old layout)
      ok("Payday without a bank: Home's moves too, not the step list", /Your pay/.test(noBank.text) && noBank.rows === noBank.moves && !/POTS AND CONTRIBUTIONS|Record transfer|Fund your/i.test(noBank.text), noBank.text.slice(0, 300));
      ok("Payday: no errors", errors.length === 0, errors);
      await ctx.close();
    }
    for (const width of [320, 384, 412]) {
      const ctx = await browser.newContext({viewport: {width, height: 854}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
      await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      const nav = await p.evaluate(() => [...document.querySelectorAll("#nav button")].map(b => b.innerText.trim()));
      ok(width + ": the tabs are Home, Pots, the partner, Plan and More", JSON.stringify(nav) === JSON.stringify(["Home", "Pots", "Sophie", "Plan", "More"]), nav);
      const home = await text(p);
      ok(width + ": Home opens with whether you're OK", await p.locator(".n-status h2").count() === 1 && /on track|over|A bit fast|OK/.test(await p.locator(".n-status h2").innerText()), home.slice(0, 200));
      ok(width + ": each spending area shows what's left, with a bar", await p.locator(".n-ar").count() >= 3 && await p.locator(".n-ar .bar i").count() >= 3, home.slice(0, 400));
      ok(width + ": Home keeps to what's left, can I afford it, payments and the moves in one line", /Left to spend/.test(home) && /Can I afford it\?/.test(home) && (width !== 320 || /moves? to make in your bank/.test(home)) && !/Spare/.test(home) && !/Things to check|payments? to check|Check them/i.test(home), home);
      ok(width + ": what Sophie owes is on Home, with what's left", /Sophie pays you back/.test(home) && /left of £/.test(home), home.slice(-400));
      ok(width + ": Home is short: no more than about three screens", await p.evaluate(() => document.querySelector("#main").scrollHeight) < 854 * 3.2, await p.evaluate(() => document.querySelector("#main").scrollHeight));
      ok(width + ": buttons fit on Home", (await fit(p)).length === 0, await fit(p));
      if (out && width === 384) await p.screenshot({path: path.join(out, "now-home.png"), fullPage: true});
      const tags = await p.evaluate(() => [...document.querySelectorAll(".n-status .n-tags > *")].map(x => x.getBoundingClientRect().top));
      ok(width + ": payday and left to spend sit side by side", tags.length === 2 && tags.every(t => Math.abs(t - tags[0]) < 2), tags);
      // can I afford it: right on Home, against every area
      await p.fill("#nAffordAmt", "5"); await tap(p, "nAfford");
      ok(width + ": £5 is a yes, from an area", /^Yes/.test(await p.locator(".n-answer b").innerText()) && /From /.test(await p.locator(".n-answer").innerText()), await p.locator(".n-answer").innerText().catch(() => ""));
      await p.fill("#nAffordAmt", "450"); await tap(p, "nAfford");
      ok(width + ": more than any one area has is split across two", /split across two/.test(await p.locator(".n-answer b").innerText()), await p.locator(".n-answer").innerText().catch(() => ""));
      {
        const ans = await p.locator(".n-answer").innerText(), m = ans.match(/£([\d,.]+) from (.+?) and £([\d,.]+) from (.+?)\./), left2 = await p.evaluate(n => { const r = [...document.querySelectorAll(".n-ar")].find(x => x.querySelector(".k").innerText.trim() === n); return r ? r.querySelector(".v").innerText : ""; }, m ? m[4] : "");
        const second = m ? +left2.replace(/[£,]/g, "") : 0, took = m ? +m[3].replace(/,/g, "") : 0;
        ok(width + ": split across two only says both are empty when they both are", !!m && (/Both would be empty/.test(ans) ? Math.abs(second - took) < 0.01 : /would have £[\d,.]+ left/.test(ans) && second > took), [ans, left2]);
      }
      // (past what the areas have, what's spare in Main comes before savings)
      const haveSpare = await p.evaluate(() => ({have: [...document.querySelectorAll(".n-ar .v")].reduce((t, v) => t + +v.innerText.replace(/[£,]/g, ""), 0), spare: Budgie.potCheck(BudgieApp.db(), "ethan", "2026-12-10").spare}));
      await p.fill("#nAffordAmt", String(Math.round(haveSpare.have + Math.min(10, haveSpare.spare / 2)))); await tap(p, "nAfford");
      ok(width + ": a bit more than the areas have comes from what's spare in Main", haveSpare.spare > 1 && /using spare money/.test(await p.locator(".n-answer b").innerText()), [haveSpare, await p.locator(".n-answer").innerText().catch(() => "")]);
      await p.fill("#nAffordAmt", String(Math.round(haveSpare.have + haveSpare.spare + 50))); await tap(p, "nAfford");
      ok(width + ": more than the areas and spare have is only with savings, from what savings has free", /savings/i.test(await p.locator(".n-answer b").innerText()) && /free after the moves/.test(await p.locator(".n-answer").innerText()), await p.locator(".n-answer").innerText().catch(() => ""));
      await p.fill("#nAffordAmt", "99999"); await tap(p, "nAfford");
      ok(width + ": £99,999 isn't, even with savings", /Not before payday/.test(await p.locator(".n-answer b").innerText()), await p.locator(".n-answer").innerText().catch(() => ""));
      ok(width + ": buttons fit after an answer", (await fit(p)).length === 0, await fit(p));
      // an area opens its chart: spent so far against an even pace and the most there is
      await tap(p, "nArea", await p.evaluate(() => document.querySelector(".n-ar").dataset.v)); await p.waitForTimeout(100);
      ok(width + ": an area shows its chart", await p.locator("#sheets svg.n-chart path.act").count() === 1 && await p.locator("#sheets svg.n-chart .cap").count() === 1);
      ok(width + ": buttons fit in an area", (await fit(p)).length === 0, await fit(p));
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      // a payment can be moved in one tap, and the shop is remembered
      const tx = await p.evaluate(() => { const A = BudgieApp, d = A.db(), b = d.budgets.filter(x => x.person === "ethan" && /food/i.test(x.name))[0]; A.put("transactions", {id: "t-ui-" + innerWidth, date: "2026-12-10", person: "ethan", amount: 12.5, note: "Corner Shop", budget: b.id, account: "e-main", review: true}); return b.id; });
      await p.waitForTimeout(100);
      ok(width + ": the latest payments show where each went", /Corner Shop/.test(await text(p)) && /Latest payments/.test(await text(p)));
      await tap(p, "nPay", "t-ui-" + width); await p.waitForTimeout(100);
      ok(width + ": a payment offers every area", await p.locator("#sheets .n-pick").count() >= 3);
      ok(width + ": buttons fit in a payment", (await fit(p)).length === 0, await fit(p));
      const fun = await p.evaluate(() => [...document.querySelectorAll("#sheets .n-pick")].filter(b => /Fun/.test(b.innerText))[0].dataset.v);
      const ruleBefore = await p.evaluate(() => window.Budgie.setting(BudgieApp.db(), "ethan", "bank.rule.corner shop", ""));
      await tap(p, "nPick", fun); await p.waitForTimeout(150);
      ok(width + ": moving a payment offers Undo", await p.locator("#toast [data-a=undo]").count() === 1);
      await p.locator("#toast [data-a=undo]").click(); await p.waitForTimeout(150);
      const back = await p.evaluate(() => { const d = BudgieApp.db(), x = d.transactions.filter(t => t.id === "t-ui-" + innerWidth)[0]; return {b: x.budget, r: x.review, rule: window.Budgie.setting(d, "ethan", "bank.rule.corner shop", "")}; });
      ok(width + ": Undo puts the payment and the shop back as they were", back.b === tx && (back.r === true || back.r === "true") && back.rule === ruleBefore, {back, tx, ruleBefore});
      await tap(p, "nPay", "t-ui-" + width); await p.waitForTimeout(100);
      await tap(p, "nPick", fun); await p.waitForTimeout(150);
      const moved = await p.evaluate(() => { const d = BudgieApp.db(), x = d.transactions.filter(t => t.id === "t-ui-" + innerWidth)[0]; return {b: x.budget, r: x.review, rule: window.Budgie.setting(d, "ethan", "bank.rule.corner shop", "")}; });
      ok(width + ": moving it files it and remembers the shop", moved.b === fun.split("|")[1] && (moved.r === false || moved.r === "false") && moved.rule === fun.split("|")[1], moved);
      await p.evaluate(() => { const d = BudgieApp.db(); const x = d.transactions.filter(t => t.id === "t-ui-" + innerWidth)[0]; BudgieApp.put("transactions", Object.assign({}, x, {deleted: true}), true); });
      // the moves: one line on Home, the list in a sheet (the first width makes them; the made-up household keeps them)
      const hasMoves = await p.locator(".n-jobs").count() > 0;
      if (hasMoves) {
        await tap(p, "nMoves"); await p.waitForTimeout(100);
        ok(width + ": the moves open in a sheet", await p.locator("#sheets [data-a=nMovesDone]").count() === 1, await p.locator("#sheets").innerText());
        ok(width + ": buttons fit in the moves", (await fit(p)).length === 0, await fit(p));
        await tap(p, "nWhy"); ok(width + ": Why? explains each move", /Why these moves/.test(await p.locator("#sheets").innerText())); await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      }
      // the pots, and the spare money, on the Pots tab
      await tap(p, "tab", "pots"); await p.waitForTimeout(150);
      const pots = await text(p);
      ok(width + ": Pots lists every pot", /Day to day/.test(pots) && await p.locator(".n-pot").count() >= 3, pots.slice(0, 200));
      ok(width + ": buttons fit on Pots", (await fit(p)).length === 0, await fit(p));
      if (out && width === 384) await p.screenshot({path: path.join(out, "now-pots.png"), fullPage: true});
      await p.locator("[data-a=nSpare]").first().click();
      ok(width + ": spare money shows how it's worked out", /spare is worked out/.test(await p.locator("#sheets").innerText()) && await p.locator("#sheets .n-ledger tr.tot").count() === 1);
      ok(width + ": buttons fit in the spare sheet", (await fit(p)).length === 0, await fit(p));
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      await tap(p, "tab", "today"); await p.waitForTimeout(100);
      if (hasMoves) { await tap(p, "nMoves"); await p.waitForTimeout(100); await p.locator("#sheets [data-a=nMovesDone]").click(); await p.waitForTimeout(200); }
      ok(width + ": once the moves are made, the line goes", await p.locator(".n-jobs").count() === 0 && await p.locator("#sheets [data-a=nMovesDone]").count() === 0, await text(p));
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
      ok(width + ": Look and colours has 32 named colours and any colour", await p.locator(".swatches button").count() === 32 && await p.locator("input[type=color]").count() === 1 && await p.evaluate(() => [...document.querySelectorAll(".swatches button")].every(b => /^[A-Z][a-z]+( [a-z]+)?$/.test(b.getAttribute("aria-label")))));
      ok(width + ": swatches are all the same size and in full rows", await p.evaluate(() => { const r = [...document.querySelectorAll(".swatches button")].map(b => b.getBoundingClientRect()), tops = {}; r.forEach(x => tops[Math.round(x.top)] = (tops[Math.round(x.top)] || 0) + 1); const c = Object.values(tops); return r.every(x => Math.abs(x.width - r[0].width) < 1) && c.every(n => n === c[0]); }));
      ok(width + ": themes come in three groups", await p.locator(".tgroups button").count() === 3);
      let themeCount = 0;
      for (const g of ["light", "dark", "bold"]) {
        await tap(p, "tgroup", g); await p.waitForTimeout(80);
        themeCount += await p.locator(".tcard").count();
        ok(width + ": buttons fit on Look and colours (" + g + ")", (await fit(p)).length === 0, await fit(p));
        if (out && width === 384) await p.screenshot({path: path.join(out, "now-themes-" + g + ".png"), fullPage: true});
      }
      ok(width + ": 30 themes in all", themeCount === 30, themeCount);
      await p.evaluate(() => { const i = document.querySelector("input[type=color]"); i.value = "#d84315"; i.dispatchEvent(new Event("change", {bubbles: true})); }); await p.waitForTimeout(100);
      ok(width + ": a colour picked by hand is kept and used", await p.evaluate(() => BudgieApp.S.prefs.colour) === "#D84315" && await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim()) !== "#2F4FD8");
      await tap(p, "tgroup", "dark"); await p.waitForTimeout(80);
      await p.locator(".tcard[data-v=pine]").click(); await p.waitForTimeout(100);
      ok(width + ": a theme can be picked", await p.evaluate(() => BudgieApp.S.prefs.special) === "pine" && await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bg").trim()) === "#0E1712");
      await p.evaluate(() => { BudgieApp.S.prefs.special = ""; BudgieApp.S.prefs.colour = ""; BudgieApp.S.ui.tgroup = ""; BudgieThemes.apply({}); });
      ok(width + ": no errors", errors.length === 0, errors);
      await ctx.close();
    }
    // Sophie: her bank calls them Spaces, so Budgie does too, on every screen she uses
    {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      // (a little in savings, so the moves cover payday and Home says every Space has what it needs)
      await p.evaluate(() => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.put("valuations", {id: "words-sav", account: "s-savings", date: "2026-12-27", amount: 500}); });
      const pots = /\bpots?\b/i;
      for (const v of ["today", "pots", "checkin", "more", "payday"]) {
        await p.evaluate(v => BudgieApp.go(v), v); await p.waitForTimeout(120);
        const t = await p.evaluate(() => document.querySelector("#top").innerText + "\n" + document.querySelector("#main").innerText);
        ok("Sophie's words: no pots on " + v, !pots.test(t), (t.match(/.{0,40}\bpots?\b.{0,20}/i) || [""])[0]);
      }
      await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(100);
      ok("Sophie's words: the moves line says Space, as her bank writes it", /every Space has what it needs/.test(await text(p)), (await text(p)).slice(-300));
      await p.evaluate(() => BudgieApp.go("more")); await p.waitForTimeout(100);
      ok("Sophie's words: More sorts her pay into Spaces", /Sort your pay into Spaces/.test(await text(p)));
      await p.evaluate(() => BudgieApp.go("payday")); await p.waitForTimeout(100);
      ok("Sophie's words: Payday's moves fill her Spaces", /Space has what it needs|Main to Rent & bills/.test(await text(p)) && !/\bpots?\b/i.test(await text(p)), (await text(p)).slice(0, 600));
      await p.evaluate(() => { const v = BudgieApp.db().valuations.filter(x => x.id === "words-sav")[0]; if (v) BudgieApp.put("valuations", Object.assign({}, v, {deleted: true}), true); }); await p.waitForTimeout(300);
      ok("Sophie's words: no errors", errors.length === 0, errors);
      await ctx.close();
    }
    // Sophie's IOUs on Home: what each is for, what's left, the next and last payments, and the last one she made
    {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => {
        const A = BudgieApp; document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click());
        A.put("loans", {id: "iou-ui", lender: "ethan", borrower: "sophie", name: "Phone and flat things", amount: 900, date: "2026-11-20", repay: 75, repayFrom: "2026-11-28", repayDay: "28"});
        A.put("loanItems", {id: "iou-ui-a", loan: "iou-ui", name: "Phone", share: 540, date: "2026-11-20"});
        A.put("loanItems", {id: "iou-ui-b", loan: "iou-ui", name: "Chest of drawers", share: 210, date: "2026-11-21"});
        A.put("loanItems", {id: "iou-ui-c", loan: "iou-ui", name: "Bookcase", share: 150, date: "2026-11-21"});
        A.put("settlements", {id: "iou-ui-p1", date: "2026-11-28", from: "sophie", to: "ethan", amount: 75, loan: "iou-ui", key: "loan:iou-ui:2026-11-28"});
        A.go("today");
      });
      await p.waitForTimeout(200);
      const cards = await p.evaluate(() => [...document.querySelectorAll(".n-iou")].map(c => c.innerText));
      ok("Sophie's IOUs: one card each", cards.length === 2, cards);
      ok("Sophie's IOUs: one with no items still says what it's for, from its name", /It's for: Sofa\./.test(cards[0] || ""), cards[0]);
      ok("Sophie's IOUs: the phone and the furniture, in plain words", /It's for your phone \(£540\.00\) and the furniture \(£360\.00\)\./.test(cards[1] || "") && !/other bits/.test(cards.join(" ")), cards[1]);
      ok("Sophie's IOUs: what's left, the next payment and when the last one is", /£825\.00\s*left of £900\.00/.test(cards[1] || "") && /Due today/.test(cards[1] || "") && /Next: £75\.00\. /.test(cards[1] || "") && !/Next: £75\.00 today/.test(cards[1] || "") && /The last is on Thu(rsday)? 28 Oct(ober)? 2027\./.test(cards[1] || ""), cards[1]);
      ok("Sophie's IOUs: the last payment she made", /Last paid: £75\.00 on Sat(urday)? 28 Nov(ember)?\./.test(cards[1] || "") && !/Last paid/.test(cards[0] || ""), cards);
      ok("Sophie's IOUs: buttons fit", (await fit(p)).length === 0, await fit(p));
      await p.evaluate(() => BudgieApp.go("plan")); await p.waitForTimeout(150);
      const plan = await text(p);
      ok("Plan: each repayment is listed once, saying what it's for", (plan.match(/Pay Ethan back: Sofa/g) || []).length === 2 && /Pay Ethan back: Phone and flat things\n/.test(plan) && !/You pay back/.test(plan), plan.slice(plan.indexOf("The next two weeks"), plan.indexOf("The next two weeks") + 300));
      await p.evaluate(() => BudgieApp.go("checkin")); await p.waitForTimeout(100);
      ok("the check-in: each repayment says what it's for", /Pay Ethan back: Sofa\s*Today\s*£200\.00/.test(await text(p)), await text(p));
      ok("Sophie's IOUs: no errors", errors.length === 0, errors);
      await ctx.close();
    }
    // Sophie's Home in Easy read: plain words, no idioms, and a week's food money that's used says when more comes
    {
      const ctx = await browser.newContext({viewport: {width: 320, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => { const a = BudgieThemes.apply; BudgieThemes.apply = t => a(Object.assign({}, t, {easy: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.put("valuations", {id: "home-sav", account: "s-savings", date: "2026-12-27", amount: 500}); BudgieApp.go("today"); });
      await p.waitForTimeout(150);
      ok("Sophie's Home: every bill until payday", /Every bill until payday is covered/.test(await text(p)), (await text(p)).slice(0, 200));
      await p.evaluate(() => { BudgieApp.put("transactions", {id: "sx-food-ui", date: "2026-12-26", person: "sophie", amount: 70, note: "Big shop", budget: "s-food", account: "s-main", source: "bank"}); BudgieApp.go("today"); });
      await p.waitForTimeout(200);
      const home = await text(p);
      ok("Sophie's Home: a used week says so, and when more comes, in full", /£0\.00 left this week\. More on Thursday 31 December/.test(home), home.slice(0, 700));
      ok("Sophie's Home: no idioms or shorthand", !/comes over with|went on covering|Next week's from|This week's used|to payday is/.test(home), home);
      await tap(p, "nArea", "s-food"); await p.waitForTimeout(150);
      const sheet = await p.locator("#sheets").innerText();
      ok("Sophie's Home: an area's chart key is plain", /Spent so far/.test(sheet) && /Spending evenly/.test(sheet) && /The budget/.test(sheet) && !/most there is|Even pace/.test(sheet), sheet);
      ok("Sophie's Home: buttons fit at 320", (await fit(p)).length === 0, await fit(p));
      await p.evaluate(() => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("pots"); }); await p.waitForTimeout(120);
      ok("Sophie's Spaces: what each has and needs, in plain words", /What each Space has, and what it needs until payday on Thursday 28 January 2027/.test(await text(p)), (await text(p)).slice(0, 300));
      await p.evaluate(() => { const d = BudgieApp.db(); const v = d.valuations.filter(x => x.id === "home-sav")[0]; if (v) BudgieApp.put("valuations", Object.assign({}, v, {deleted: true}), true); const t = d.transactions.filter(x => x.id === "sx-food-ui")[0]; if (t) BudgieApp.put("transactions", Object.assign({}, t, {deleted: true}), true); }); await p.waitForTimeout(300);
      ok("Sophie's Home: no errors", errors.length === 0, errors);
      await ctx.close();
    }
    // Sophie's Ethan tab, and her Money tab: plain words, no idioms or jargon, one word for the pay month
    {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => { const a = BudgieThemes.apply; BudgieThemes.apply = t => a(Object.assign({}, t, {easy: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("partner"); });
      await p.waitForTimeout(150);
      const tab = await text(p), jargon = /all square|in loans|category allowance|daily allowance|Planned contributions|Cash-limited|isn't there|pay period/i;
      ok("Sophie's Ethan tab: no idioms or jargon", !jargon.test(tab), (tab.match(new RegExp(".{0,40}(" + jargon.source + ").{0,20}", "i")) || [""])[0]);
      ok("Sophie's Ethan tab: what she owes, in plain words", /You owe Ethan £[\d,]+\.\d\d to pay back/.test(tab) && /Nothing owed on shared bills and payments/.test(tab), tab.slice(tab.indexOf("Between"), tab.indexOf("Between") + 200));
      ok("Sophie's Ethan tab: his figures say what they are", /Left to spend\s*Until payday[^\n]*\s*£[\d,.]+/.test(tab) && !/Built up to spend/.test(tab) && /Saving this pay month/.test(tab) && /Left is what each budget has left, not the bank balance/.test(tab), tab.slice(0, 500));
      await p.evaluate(() => BudgieApp.go("money")); await p.waitForTimeout(150);
      const money = await text(p);
      ok("Sophie's Money tab: plain words", !jargon.test(money), money.slice(0, 600));
      // (on the day her repayment to Ethan is due, Home and the Money tab agree on what Fun has left)
      const funMoney = await p.evaluate(() => { const r = [...document.querySelectorAll(".c-budget-row")].filter(x => /Fun/.test(x.innerText))[0]; return r ? r.querySelectorAll(".c-amount")[1].innerText.split("\n")[0] : ""; });
      await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(150);
      const funHome = await p.evaluate(() => { const r = [...document.querySelectorAll(".n-ar")].filter(x => /Fun/.test(x.querySelector(".k").innerText))[0]; return r ? r.querySelector(".v").innerText : ""; });
      ok("Sophie's Home and Money tab agree on Fun on the day a repayment is due", funMoney && funMoney === funHome, {funMoney, funHome});
      ok("Sophie's Ethan and Money tabs: no errors", errors.length === 0, errors);
      await ctx.close();
    }
    // Easy read's layout, for Sophie: Lexend, no small print under 14px, secondary text at 7:1 in her likely looks, nothing sticking out at 320
    for (const look of [{mode: "light"}, {mode: "dark"}, {special: "mint"}, {special: "pine"}, {special: "dragon"}, {special: "nebula"}]) {
      const ctx = await browser.newContext({viewport: {width: 320, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      const name = look.special || "green " + look.mode;
      await p.evaluate(look => { const S = BudgieApp.S; S.prefs.mode = look.mode || "light"; S.prefs.special = look.special || ""; S.prefs._local = true; const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = true; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("today"); }, look);
      await p.waitForTimeout(200);
      const st = await p.evaluate(() => { const r = getComputedStyle(document.documentElement), v = k => r.getPropertyValue("--" + k).trim();
        const small = [...document.querySelectorAll("#main *")].filter(e => e.offsetParent && [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13.9).map(e => e.className + ": " + e.innerText.slice(0, 20));
        const fact = document.querySelector(".n-fact .nw"), box = fact && fact.closest(".n-fact"), pad = box ? parseFloat(getComputedStyle(box).paddingRight) : 0;
        return {font: getComputedStyle(document.body).fontFamily, muted: BudgieThemes.ratio(v("muted"), v("card")), mutedBg: BudgieThemes.ratio(v("muted"), v("bg")), small, factOut: fact ? fact.getBoundingClientRect().right - (box.getBoundingClientRect().right - pad) : 0}; });
      ok("Easy read (" + name + "): Lexend", /Lexend/.test(st.font), st.font);
      ok("Easy read (" + name + "): secondary text is 7:1 or clearer", st.muted >= 6.95 && st.mutedBg >= 6.95, st);
      ok("Easy read (" + name + "): no small print on Home", st.small.length === 0, st.small);
      ok("Easy read (" + name + "): payday's date stays inside its box at 320", st.factOut <= 1, st.factOut);
      ok("Easy read (" + name + "): buttons fit at 320", (await fit(p)).length === 0, await fit(p));
      if (!look.special && look.mode === "light") {
        await p.evaluate(() => BudgieApp.go("settings")); await p.waitForTimeout(120);
        ok("Easy read: Settings headings aren't in capitals", await p.evaluate(() => [...document.querySelectorAll(".secthead")].every(h => getComputedStyle(h).textTransform === "none")));
      }
      ok("Easy read (" + name + "): no errors", errors.length === 0, errors);
      await ctx.close();
    }
    // Sophie's More and Settings: every line in plain words, no shorthand, and nothing that leads to a way she can't take
    {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      const jargon = /\bLISA\b|\bIOUs?\b|Buffer|Flagged|workings|Matching|Trends and nudges/;
      for (const v of ["more", "settings"]) {
        await p.evaluate(v => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go(v); }, v); await p.waitForTimeout(120);
        const t = await text(p);
        ok("Sophie's " + v + ": plain words", !jargon.test(t), (t.match(new RegExp(".{0,30}(" + jargon.source + ").{0,30}")) || [""])[0]);
      }
      await p.evaluate(() => BudgieApp.go("more")); await p.waitForTimeout(100);
      ok("Sophie's More: the Lifetime ISA and money owed, by their names", /Lifetime ISA/.test(await text(p)) && /Money owed/.test(await text(p)));
      await p.evaluate(() => BudgieApp.go("settings")); await p.waitForTimeout(100);
      ok("Sophie's Settings: no questions about moves to look at, so it isn't listed", !/Questions about moves/.test(await text(p)));
      ok("Sophie's More and Settings: no errors", errors.length === 0, errors);
      await ctx.close();
    }
    // Sophie's Insights and Year ahead in Easy read: months in full under the bars, and the tax year in words
    {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => { const a = BudgieThemes.apply; BudgieThemes.apply = t => a(Object.assign({}, t, {easy: true})); BudgieApp.render(); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); });
      const short = /\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\b|\b\d{4}\/\d{2}\b/;
      for (const v of ["insights", "ahead"]) {
        await p.evaluate(v => BudgieApp.go(v), v); await p.waitForTimeout(150);
        const t = await p.evaluate(() => document.querySelector("#main").innerText);
        ok("Sophie's " + v + ": no short months or 2026/27 in Easy read", !short.test(t), (t.match(new RegExp(".{0,40}(" + short.source + ").{0,20}")) || [""])[0]);
        ok("Sophie's " + v + ": buttons fit", (await fit(p)).length === 0, await fit(p));
      }
      await p.evaluate(() => BudgieApp.go("insights")); await p.waitForTimeout(120);
      ok("Sophie's Insights: no idioms", !/earn their place/.test(await text(p)));
      await p.evaluate(() => BudgieApp.go("ahead")); await p.waitForTimeout(120);
      ok("Sophie's Year ahead: says where the months start and end", /From December 2026 to December 2027/.test(await text(p)), (await text(p)).slice(0, 300));
      ok("Sophie's Insights and Year ahead: no errors", errors.length === 0, errors);
      await ctx.close();
    }
    // Short before payday: Home only says it comes out of savings when savings really has it
    {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.put("valuations", {id: "short-ui-main", account: "s-main", date: "2026-12-27", amount: 1500}); BudgieApp.go("today"); });
      await p.waitForTimeout(200);
      const hero = await p.locator(".n-status").innerText();
      ok("short, with nothing in savings: Home says so, not that it comes out of savings", /short before payday/.test(hero) && /There's nothing in Savings Space to cover it\./.test(hero) && !/comes out of savings/.test(hero), hero);
      await p.evaluate(() => { BudgieApp.put("valuations", {id: "short-ui-sav", account: "s-savings", date: "2026-12-27", amount: 20000}); BudgieApp.put("transactions", {id: "short-ui-tx", date: "2026-12-27", person: "sophie", amount: 600, note: "Big food order", budget: "s-food", account: "s-main"}); BudgieApp.go("today"); });
      await p.waitForTimeout(200);
      const hero2 = await p.locator(".n-status").innerText();
      ok("over, with enough in savings: if not, it comes out of Savings Space", /Food is £[\d,.]+ over/.test(hero2) && /If not, it comes out of Savings Space\./.test(hero2), hero2);
      await p.evaluate(() => { const d = BudgieApp.db(); ["short-ui-main", "short-ui-sav"].forEach(id => { const v = d.valuations.filter(x => x.id === id)[0]; if (v) BudgieApp.put("valuations", Object.assign({}, v, {deleted: true}), true); }); const t = d.transactions.filter(x => x.id === "short-ui-tx")[0]; if (t) BudgieApp.put("transactions", Object.assign({}, t, {deleted: true}), true); });
      await p.waitForTimeout(300);
      ok("short before payday: no errors", errors.length === 0, errors);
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
      ok("Sophie: easy read writes the payday out in full", /Thursday\s+24 December/.test(home), home.slice(0, 300));
      ok("Sophie: her tab is Spaces", (await p.evaluate(() => [...document.querySelectorAll("#nav button")].map(b => b.innerText.trim())))[1] === "Spaces");
      ok("Sophie: buttons fit", (await fit(p)).length === 0, await fit(p));
      ok("Sophie: her whatever-is-left spending (Fun) is one of her areas", (await p.evaluate(() => [...document.querySelectorAll(".n-ar .k")].map(x => x.innerText))).some(n => /Fun/.test(n)), await p.evaluate(() => [...document.querySelectorAll(".n-ar .k")].map(x => x.innerText)));
      // every date, on every screen and sheet, in full
      const shortDate = /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d|\d (Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b|\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}/;
      for (const v of ["today", "pots", "partner", "plan", "payments", "bills", "goals"]) {
        await p.evaluate(v => BudgieApp.go(v), v); await p.waitForTimeout(120);
        const t = await p.evaluate(() => document.querySelector("#top").innerText + "\n" + document.querySelector("#main").innerText);
        ok("Sophie: easy read has no short dates on " + v, !shortDate.test(t), (t.match(new RegExp(".{0,30}(" + shortDate.source + ").{0,10}")) || [""])[0]);
      }
      await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(100);
      await tap(p, "nArea", await p.evaluate(() => document.querySelector(".n-ar").dataset.v)); await p.waitForTimeout(150);
      ok("Sophie: easy read has no short dates in an area's chart", !shortDate.test(await p.locator("#sheets").innerText()), await p.locator("#sheets").innerText());
      ok("Sophie: buttons fit in an area", (await fit(p)).length === 0, await fit(p));
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      ok("Sophie: with no Unplanned budget, Home offers one", await p.locator("[data-a=nAddUn]").count() === 1);
      await tap(p, "nAddUn"); await p.waitForTimeout(150);
      ok("Sophie: the offer opens a new budget called Unplanned that builds up", await p.evaluate(() => { const n = document.querySelector('#sheets [data-f=name], #main [data-f=name]'), c = document.querySelector('#sheets select[data-f=carry], #main select[data-f=carry]'); return !!n && n.value === "Unplanned" && !!c && c.value === "6"; }), await p.evaluate(() => (document.querySelector("#sheets") || {}).innerText + "|" + document.querySelector("#main").innerText.slice(0, 300)));
      await p.evaluate(() => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("today"); }); await p.waitForTimeout(100);
      ok("Sophie: what she owes Ethan is on her Home, in full words", /Paying Ethan back/.test(home) && /Monday 28 December/.test(home), home.slice(-500));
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
    // an IOU a month behind says so, even after earlier payments were made on time
    {
      const ctx = await browser.newContext({viewport: {width: 390, height: 854}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage();
      await p.clock.setFixedTime(new Date("2027-02-05T12:00:00Z"));
      await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      const iou = () => p.evaluate(() => { const c = [...document.querySelectorAll(".n-iou")].find(x => /pays you back/.test(x.innerText)); return c ? c.innerText : ""; });
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      ok("IOU: with nothing paid by 5 February, two payments are behind", /£400(\.00)? behind/.test(await iou()), await iou());
      const r = await p.evaluate(async () => { const S = BudgieApp.S, x = await fetch(S.cfg.u, {method: "POST", body: JSON.stringify({key: S.cfg.k, ops: [{op: "put", table: "settlements", row: {id: "st-iou-dec", date: "2026-12-28", from: "sophie", to: "ethan", amount: 200, loan: "sofa", key: "loan:sofa:2026-12-28", deleted: false}}]})}); return x.json(); });
      await p.evaluate(() => BudgieApp.sync(true)); await p.waitForFunction(() => !BudgieApp.S.syncing); await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(100);
      ok("IOU: December paid, January missed: one payment behind, not on track", r.ok && /£200(\.00)? behind/.test(await iou()) && !/On track/.test(await iou()), [r.ok, await iou()]);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log(fails ? fails + " failed, " + passes + " passed" : "All " + passes + " Budgie 2 UI checks passed");
  process.exit(fails ? 1 : 0);
})();
