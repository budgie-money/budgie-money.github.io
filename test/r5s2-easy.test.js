// Run with: node test/r5s2-easy.test.js
// Round 5 sweep 2: Sophie's Easy read, in the engine and the Sunday email (the fake Apps Script). Made-up household only.
const B = require("../engine.js"), makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js"), vm = require("vm"), fs = require("fs"), path = require("path");
B.byBalance(true);
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 600) : ""); };
const env = makeEnv(), c = env.ctx;
vm.runInContext(fs.readFileSync(path.join(__dirname, "../apps-script/BankFeeds.gs"), "utf8"), c, {filename: "BankFeeds.gs"});
vm.runInContext(fs.readFileSync(path.join(__dirname, "../apps-script/Extras.gs"), "utf8"), c, {filename: "Extras.gs"});
c.setup();
const fx = fixture();
fx.settings.push({person: "sophie", key: "easy", value: "true"});
Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
c.CACHE_ = {}; c.setup();
const email = (who, day, easy) => { const m = c.exSundayModel_(c.exViewOf_(who, day), who, day, easy); return easy ? c.exEasy_(m) : m; };

// 1. An IOU repayment that's due and not in is said once: Home's IOU card (and the email's Things to do) say it, so Needs
//    you doesn't say it again
{
  const day = "2027-01-03", db = B.load(fixture(), day);
  const late = B.needsYou(db, "sophie", day, {}).filter(x => x.kind === "late");
  ok("Needs you has no line for the Sofa repayment (Home's IOU card says it isn't marked as paid)", !late.some(x => x.item === "sofa"), late);
  const m = email("sophie", day, true), todo = m.sections.find(s => s.title === "Things to do"), rows = todo ? todo.rows : [];
  const iou = rows.filter(r => /Pay Ethan|Pay Ethan back/.test(r.label));
  ok("the email lists the repayment once", iou.length === 1, rows.map(r => r.label));
  ok("…with no brackets inside its own brackets: 'Sofa. It was due Monday 28 December.'", iou[0] && iou[0].sub === "Sofa. It was due Monday 28 December.", iou[0]);
  ok("…and the count of things to do counts it once", / 2 things to do\.$/.test(m.preheader), m.preheader);
}
console.log(fails ? "r5s2-easy: " + passes + " passed, " + fails + " failed" : "r5s2-easy: All " + passes + " passed");
process.exit(fails ? 1 : 0);
