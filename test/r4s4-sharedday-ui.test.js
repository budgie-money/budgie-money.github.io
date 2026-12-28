// Two phones, the Shared bills card on the partner tab: on the day a share is paid (no bank, so it counts as paid on
// its day, as Between you two counts it) the next one named is the one still to come, not today's; and a share that
// no regular payment covers (the flat bills came in higher) says it's paid when you next settle up. Made-up household.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const idle = p => p.waitForFunction(() => !BudgieApp.S.syncing && !(BudgieApp.S.data.queue || []).length, null, {timeout: 15000}).catch(() => {});
const card = async (p) => { await p.evaluate(() => BudgieApp.go("partner")); await p.waitForTimeout(250); return p.evaluate(() => { const h = [...document.querySelectorAll("#main h2")].find(x => x.textContent === "Shared bills"); return h ? h.closest(".card").innerText : ""; }); };
(async () => {
  const browser = await chromium.launch();
  try {
    const open = async (who, day, easy) => {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date(day + "T12:00:00Z"));
      await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate((on) => { const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = on; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); }, easy);
      return {ctx, p, errors};
    };
    // 1 February: the £140 bills share is paid today; the £500 rent share is on 13 February
    let E = await open("ethan", "2027-02-01", false), S = await open("sophie", "2027-02-01", true);
    let ce = await card(E.p), cs = await card(S.p);
    ok("Ethan, on the share's day: paid £140, the rest next on 13 February", /Sophie has paid £140\.00\. £500\.00 is still to come, next on Sat 13 Feb\./.test(ce), ce.slice(0, 260));
    ok("Sophie, on the share's day: the same, in full words", /You’ve paid £140\.00\. £500\.00 is still to pay, next on Saturday 13 February\./.test(cs), cs.slice(0, 260));
    ok("neither names today as the next one", !/next on Mon(day)? 1 Feb/.test(ce + cs), [ce.slice(0, 200), cs.slice(0, 200)]);
    await E.ctx.close(); await S.ctx.close();
    // January's flat bills came to £450 (Ethan logs the real amount): Sophie's third is £150, her regular share £140
    E = await open("ethan", "2027-01-02", false);
    await E.p.evaluate(() => { BudgieApp.S.ui.add = {mode: "bill"}; BudgieApp.go("add"); }); await E.p.waitForTimeout(200);
    await E.p.click('[data-a="addpick"][data-v="bill:e-flat"]'); await E.p.waitForTimeout(150); await E.p.fill("#addAmt", "450"); await E.p.click('[data-a="addsave"]'); await E.p.waitForTimeout(300); await idle(E.p); await E.ctx.close();
    E = await open("ethan", "2027-01-31", false); S = await open("sophie", "2027-01-31", true);
    ce = await card(E.p); cs = await card(S.p);
    ok("Ethan, end of January: £10 still to come, when you next settle up", /Sophie has paid £640\.00\. £10\.00 is still to come, when you next settle up\./.test(ce), ce.slice(0, 260));
    ok("Sophie, end of January: £10 still to pay, when you next settle up", /You’ve paid £640\.00\. £10\.00 is still to pay, when you next settle up\./.test(cs), cs.slice(0, 260));
    ok("no errors", E.errors.length + S.errors.length === 0, E.errors.concat(S.errors));
    await E.ctx.close(); await S.ctx.close();
    // and on 1 February it's what Sophie owes on shared bills, on both phones
    E = await open("ethan", "2027-02-01", false); S = await open("sophie", "2027-02-01", true);
    const be = await E.p.evaluate(() => Budgie.between(BudgieApp.db(), "ethan", "2027-02-01")), bs = await S.p.evaluate(() => Budgie.between(BudgieApp.db(), "sophie", "2027-02-01"));
    ok("1 February: the £10 is owed, the same on both phones", be.owedToMe === 10 && bs.iOwe === 10, [be.owedToMe, bs.iOwe]);
    await E.ctx.close(); await S.ctx.close();
  } finally { await browser.close(); }
  console.log("r4s4-sharedday-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
