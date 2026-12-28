// Round 5 sweep 2: Sophie's phone in Easy read, 360px. Made-up household only.
// - A date in the week ahead is written in full ("Friday 1 January"), never a bare "Friday" (the check-in's week ahead,
//   the IOU card); without Easy read the short "Friday" stays.
// - The year ahead in Easy read gives each month one figure (what's left over), not a line of five.
// - The partner tab's IOU card never says "You pay Ethan £200.00 on" a day that's gone by: the line above it says what
//   was due, the card says what's next.
// - With big text, a row of tabs (Payments' Budget, Activity, Spaces and All, Money out, Money in) is on one line or one
//   under another, never two and one.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const open = async (who, day, easy, size) => {
      const ctx = await browser.newContext({viewport: {width: 360, height: 740}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date(day + "T12:00:00Z"));
      await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(([on, size]) => { if (size) { BudgieApp.S.prefs.size = size; BudgieApp.S.prefs._local = true; } const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = on; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); }, [easy, size]);
      await p.waitForTimeout(300);
      return {ctx, p, errors};
    };
    const text = async (p, scr) => { await p.evaluate(s => BudgieApp.go(s), scr); await p.waitForTimeout(250); return p.locator("#main").innerText(); };
    // Wednesday 30 December: the bills share goes on Friday 1 January
    let S = await open("sophie", "2026-12-30", true), t = await text(S.p, "checkin");
    ok("Easy read check-in: the week ahead says Friday 1 January, not just Friday", /Bills share to Ethan\nFriday 1 January( 2027)?\n/.test(t), t.slice(t.indexOf("The week ahead"), t.indexOf("The week ahead") + 80));
    // the partner tab's IOU card (the £200 due on Monday 28 December isn't marked as paid)
    t = await text(S.p, "partner");
    const between = t.slice(t.indexOf("Between you two"));
    ok("the line above says what was due", /£200\.00 was due Monday 28 December/.test(between), between.slice(0, 200));
    ok("the card never says 'You pay Ethan … on' a day that's gone", !/You pay Ethan £[\d.,]+ on Monday 28 December/.test(between), between.slice(0, 300));
    ok("the card says the next one", /You pay Ethan £200\.00 on Thursday 28 January/.test(between), between.slice(0, 300));
    ok("no errors", S.errors.length === 0, S.errors); await S.ctx.close();
    // the year ahead in Easy read: one figure a month, not five on a line
    S = await open("sophie", "2026-12-30", true); t = await text(S.p, "ahead");
    ok("Easy read year ahead: no line of five figures under each month", /Pay month by pay month/.test(t) && !/bills £[\d,.]+, budgets £/.test(t), t.slice(t.indexOf("Pay month by pay month"), t.indexOf("Pay month by pay month") + 200));
    ok("…each month still has its left-over figure", (t.match(/\n£[\d,]+\.\d\d\n/g) || []).length >= 12, t.slice(t.indexOf("Pay month by pay month"), t.indexOf("Pay month by pay month") + 200));
    await S.ctx.close();
    // without Easy read, the week's short day name stays
    S = await open("sophie", "2026-12-30", false); t = await text(S.p, "checkin");
    ok("without Easy read the check-in still says Friday", /Bills share to Ethan\nFriday\n/.test(t), t.slice(t.indexOf("The week ahead"), t.indexOf("The week ahead") + 80));
    t = await text(S.p, "ahead");
    ok("without Easy read the year ahead keeps its breakdown", /bills £[\d,.]+ · budgets £/.test(t), t.slice(t.indexOf("Pay month by pay month"), t.indexOf("Pay month by pay month") + 200));
    await S.ctx.close();
    // big text: Larger in Budgie, and the phone's own text a third bigger
    for (const k of [1, 1.3, 2]) {
      S = await open("sophie", "2026-12-30", true, "larger");
      await S.p.evaluate(() => BudgieApp.go("payments")); await S.p.waitForTimeout(250);
      const rows = await S.p.evaluate((k) => { const all = [...document.querySelectorAll("body, body *")]; const fs = all.map(e => parseFloat(getComputedStyle(e).fontSize)); all.forEach((e, i) => e.style.setProperty("font-size", (fs[i] * k) + "px", "important"));
        return [...document.querySelectorAll(".c-tabs, .c-activity-switch")].map(g => { const tops = {}; [...g.querySelectorAll("button")].forEach(b => { const y = Math.round(b.getBoundingClientRect().top); tops[y] = (tops[y] || 0) + 1; }); return {counts: Object.values(tops), cut: [...g.querySelectorAll("button")].some(b => b.scrollWidth > b.clientWidth + 1)}; }); }, k);
      ok("text ×" + k + ": each row of tabs is on one line or one under another (never two and one)", rows.length >= 2 && rows.every(r => r.counts.length === 1 || r.counts.every(c => c === 1)), rows);
      ok("text ×" + k + ": no tab cuts its word off", rows.every(r => !r.cut), rows);
      await S.ctx.close();
    }
  } finally { await browser.close(); }
  console.log("r5s2-easy-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
