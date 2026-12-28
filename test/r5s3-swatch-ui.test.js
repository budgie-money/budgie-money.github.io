// The colour swatches on Look and colours each have an edge you can see, in every look: the Charcoal and Black swatches
// vanished into a dark look's card. Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 400) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 740}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    const looks = await p.evaluate(() => [{}, {mode: "dark"}].concat(Object.keys(BudgieThemes.SPECIAL).map(k => ({special: k}))));
    for (const look of looks) {
      await p.evaluate(t => { Object.assign(BudgieApp.S.prefs, {mode: "light", colour: "", special: ""}, t); BudgieApp.go("themes"); }, look); await p.waitForTimeout(60);
      const r = await p.evaluate(() => {
        const parse = s => { let m = s.match(/rgba?\(([^)]+)\)/); if (m) return m[1].split(/[ ,/]+/).filter(Boolean).slice(0, 3).map(Number); m = s.match(/color\(srgb ([^)]+)\)/); return m ? m[1].split(/[ /]+/).filter(Boolean).slice(0, 3).map(v => v * 255) : null; };
        const lum = c => c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
        const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        const card = parse(getComputedStyle(document.querySelector(".swatches").closest(".card")).backgroundColor);
        return [...document.querySelectorAll(".swatches button")].filter(b => b.getAttribute("aria-pressed") !== "true").map(b => [b.getAttribute("aria-label"), +ratio(parse(getComputedStyle(b).boxShadow), card).toFixed(2)]).filter(x => x[1] < 2);
      });
      ok(JSON.stringify(look) + ": every swatch's edge shows against the card (2:1 or more)", r.length === 0, r);
    }
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log("r5s3-swatch-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
