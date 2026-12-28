// Run with: node test/r5s4.test.js
// Round 5, sweep 4: a made-up year lived through the screens. Each part is one fix found on the way, and fails without it.
// Made-up household only (the test fixture's Ethan and Sophie); every amount is invented.
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js"), B = require("../engine.js");
const vm = require("vm"), fs = require("fs"), path = require("path");
B.byBalance(true);
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 700) : ""); };
// the sheet's code (Code.gs and Extras.gs) over a set of rows
const sheet = fx => {
  const env = makeEnv(), c = env.ctx;
  c.setup();
  Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
  c.CACHE_ = {}; c.setup();
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../apps-script/Extras.gs"), "utf8"), c, {filename: "Extras.gs"});
  return c;
};
const email = (fx, p, day) => { const c = sheet(fx); c.CACHE_ = {}; return c.exSundayModel_(c.exViewOf_(p, day), p, day, false); };

// 1. The Sunday email's "Every bill is covered once you make the moves" only when there's a move Home asks for. A tidy
// one (fuel paid from Main, which can go back from the Car pot when you like) isn't asked for on Home, and isn't in the
// email's own Things to do, so "once you make the moves" sat above "Nothing for you to do".
{
  const fx = fixture();
  fx.valuations = [{id: "v1", account: "e-main", date: "2026-12-23", amount: 3000}, {id: "v2", account: "e-bills", date: "2026-12-23", amount: 0}, {id: "v3", account: "e-food", date: "2026-12-23", amount: 0},
    {id: "v4", account: "e-car", date: "2026-12-23", amount: 0}, {id: "v5", account: "e-emergency", date: "2026-12-23", amount: 500}];
  // payday's moves, ticked
  const pay = "2026-12-24", pc0 = B.potCheck(B.load(fx, pay), "ethan", pay);
  pc0.moves.forEach((m, i) => fx.moves.push({id: "m" + i, date: pay, person: "ethan", from: m.from, to: m.to, amount: m.amount, key: "check:" + pay + ":" + m.from + ":" + m.to}));
  // then fuel, paid from Main
  fx.transactions.push({id: "fuel1", date: "2026-12-26", person: "ethan", amount: 30, budget: "e-fuel", account: "e-main", note: "Fuel"});
  const day = "2026-12-27", pc = B.potCheck(B.load(fx, day), "ethan", day);
  ok("tidy: the made-up day has only a tidy move", pc.moves.length === 1 && pc.moves[0].tidy && !(pc.short > 0.004), pc.moves);
  const m = email(fx, "ethan", day), todo = m.sections.find(s => s.title === "Things to do");
  ok("tidy: the email asks for no move", !todo.rows.some(r => /^Move /.test(r.label)), todo.rows);
  ok("tidy: the email doesn't say 'once you make the moves'", /Every bill is covered\.$/.test(m.hero.note) && !/once you make the moves/.test(m.hero.note), m.hero.note);
  // (a move Home does ask for still says it)
  const fx2 = fixture(); fx2.valuations = fx.valuations;
  const m2 = email(fx2, "ethan", pay);
  ok("tidy: payday's moves still say it", /Every bill is covered once you make the moves\./.test(m2.hero.note), m2.hero.note);
}

console.log(passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
