// Round 5 sweep 2: the partner tab, read on Sophie's phone (Easy read).
// - Its saving figure is the one Ethan's own Plan gives: "Saving next payday", on that payday (before, "Saving this pay
//   month" was a figure none of Ethan's screens showed).
// - It says how old Ethan's figures are when nothing new has come from his phone (or bank) since an earlier day:
//   "Figures from Monday 4 January." Once his phone syncs again, the line goes.
// Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const idle = p => p.waitForFunction(() => !BudgieApp.S.syncing && !(BudgieApp.S.data.queue || []).length, null, {timeout: 15000}).catch(() => {});
const origin = new URL(links.ethan).origin;
(async () => {
  const browser = await chromium.launch();
  try {
    const open = async (who, day, easy) => {
      await fetch(origin + "/clock?d=" + day);
      const ctx = await browser.newContext({viewport: {width: 360, height: 740}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date(day + "T12:00:00Z"));
      await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate((on) => { const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = on; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); }, easy);
      await idle(p);
      return {ctx, p, errors};
    };
    const tab = async (p) => { await p.evaluate(() => BudgieApp.sync(false)); await idle(p); await p.evaluate(() => BudgieApp.go("partner")); await p.waitForTimeout(300); return p.locator("#main").innerText(); };
    // Ethan's phone syncs on Monday 4 January, then not again
    const E = await open("ethan", "2027-01-04", false);
    await E.p.evaluate(() => BudgieApp.go("plan")); await E.p.waitForTimeout(300);
    const plan = await E.p.locator("#main").innerText();
    const saving = (plan.match(/\nSaving\t(£[\d,.]+)/) || [])[1], nextPay = (plan.match(/Next payday\n+(\w+ \d+ \w+)/) || [])[1];
    await E.ctx.close();
    // three days later Sophie opens hers
    const S = await open("sophie", "2027-01-07", true);
    let t = await tab(S.p);
    ok("Ethan's tab says the figures are from Monday 4 January, when his phone last sent anything", /Figures from Monday 4 January\./.test(t), t.slice(0, 200));
    ok("no 'Saving this pay month' (a figure none of Ethan's screens shows)", !/Saving this pay month/.test(t));
    const row = (t.match(/Saving next payday\n([^\n]+)\n(£[\d,.]+)/) || []);
    ok("'Saving next payday' is the saving on Ethan's own Plan, to the penny", saving && row[2] === saving, {plan: saving, tab: row[2]});
    ok("…on the payday his Plan names", nextPay && row[1] && row[1].indexOf(nextPay) === 0, {plan: nextPay, tab: row[1]});
    // Ethan's phone syncs that day: the line goes
    const E2 = await open("ethan", "2027-01-07", false); await E2.ctx.close();
    t = await tab(S.p);
    ok("once Ethan's phone has synced today, no 'Figures from'", !/Figures from/.test(t), t.slice(0, 200));
    // and Ethan's tab for Sophie, the other way round: her phone synced today, so nothing said
    const E3 = await open("ethan", "2027-01-07", false), te = await tab(E3.p);
    ok("Ethan's Sophie tab: her phone synced today, so no 'Figures from'", !/Figures from/.test(te), te.slice(0, 200));
    ok("no errors", S.errors.length + E3.errors.length === 0, S.errors.concat(E3.errors));
    await E3.ctx.close(); await S.ctx.close();
  } finally { await fetch(origin + "/clock?d=").catch(() => {}); await browser.close(); }
  console.log("r5s2-partner-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
