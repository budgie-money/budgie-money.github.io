// Look and colours: the eight new looks are in the picker, each group fills its grid of two with no card left on its own,
// the high-contrast looks come last in their groups, and tapping a new look puts it on (and keeps it for the person).
// Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 400) : ""); };
const NEW = {bramble: "light", rosegold: "light", racing: "light", blueprint: "dark", graphite: "dark", citrus: "bold", peacock: "bold", riso: "bold"};
(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [360, 412, 800]) {
      const ctx = await browser.newContext({viewport: {width, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => BudgieApp.go("themes"));
      for (const g of ["light", "dark", "bold"]) {
        await p.click('[data-a="tgroup"][data-v="' + g + '"]'); await p.waitForTimeout(80);
        const r = await p.evaluate(() => { const cards = [...document.querySelectorAll(".tgrid .tcard")], rows = {}; cards.forEach(c => { const t = Math.round(c.getBoundingClientRect().top); rows[t] = (rows[t] || 0) + 1; });
          const w = cards.map(c => Math.round(c.getBoundingClientRect().width)); return {keys: cards.map(c => c.dataset.v), rows: Object.keys(rows).sort((a, b) => a - b).map(k => rows[k]), w: [Math.min(...w), Math.max(...w)]}; });
        ok(width + " " + g + ": every row of the grid has two cards", r.rows.every(n => n === 2), r.rows);
        ok(width + " " + g + ": every card is the same width", r.w[1] - r.w[0] <= 1, r.w);
        ok(width + " " + g + ": the new looks are here", Object.keys(NEW).filter(k => NEW[k] === g).every(k => r.keys.includes(k)), r.keys);
        if (g !== "bold") ok(width + " " + g + ": the high-contrast look comes last", /^contrast/.test(r.keys[r.keys.length - 1]), r.keys);
        const cut = await p.evaluate(() => [...document.querySelectorAll(".tgrid .tcard *")].filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 1).map(e => e.className + " " + e.textContent.slice(0, 20)));
        ok(width + " " + g + ": no words cut off on the cards", cut.length === 0, cut);
      }
      if (width === 360) for (const k of Object.keys(NEW)) {
        await p.evaluate(() => BudgieApp.go("themes")); await p.click('[data-a="tgroup"][data-v="' + NEW[k] + '"]'); await p.click('.tcard[data-v="' + k + '"]'); await p.waitForTimeout(80);
        const r = await p.evaluate(k => ({bg: getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(), want: BudgieThemes.SPECIAL[k].vars.bg, pressed: document.querySelector('.tcard[data-v="' + k + '"]').getAttribute("aria-pressed"), set: (BudgieApp.db().settings || []).filter(s => s.id === "ethan:theme.special")[0]}), k);
        ok(k + ": tapping it puts it on", r.bg.toUpperCase() === r.want.toUpperCase() && r.pressed === "true", r);
        ok(k + ": and it's kept for the person", r.set && r.set.value === k, r.set);
      }
      ok(width + ": no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log("r5s3-picker-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
