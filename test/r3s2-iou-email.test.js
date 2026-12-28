// Run with: node test/r3s2-iou-email.test.js
// The emails say an IOU's things as Home does: an IOU paid back pennies over is "Give £0.04 back to Sophie", done
// with Done on Home (it said "Tick only when the money has been returned", To do's old word); and a repayment due
// today is "Sofa, due today", with no dot between the parts (Easy read has none). Made-up household only.
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js"), vm = require("vm"), fs = require("fs"), path = require("path");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 900) : ""); };
const build = (mut) => {
  const env = makeEnv(), c = env.ctx; c.setup(); const fx = fixture(); if (mut) mut(fx);
  Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "apps-script", "Extras.gs"), "utf8"), c, {filename: "Extras.gs"});
  c.CACHE_ = {}; c.setup(); return c;
};
// the repayment due today, on Sophie's side
{
  const c = build(), day = "2026-12-28"; c.exTodayIso_ = () => day;
  const items = c.exTodoItems_(c.exViewOf_("sophie", day), "sophie", day), rep = items.find(x => x.type === "loan");
  ok("Sophie's repayment is a thing to do", rep && /^Pay Ethan £200\.00$/.test(rep.what), items.map(x => x.what));
  ok("its line has no dot between the parts", rep && rep.why === "Sofa, due today", rep && rep.why);
  const easy = c.exText_(c.exEasy_(c.exSundayModel_(c.exViewOf_("sophie", day), "sophie", day, true)));
  ok("Easy read Sunday email: no dots between parts anywhere", !/ \u00b7 /.test(easy), (easy.match(/.{0,40} \u00b7 .{0,20}/) || [""])[0]);
}
// paid back four pence over: Ethan gives it back
{
  const c = build(fx => { fx.loans[0].repayFrom = "2026-11-28"; fx.settlements.push({id: "p1", date: "2026-11-28", from: "sophie", to: "ethan", amount: 300, loan: "sofa"}, {id: "p2", date: "2026-12-20", from: "sophie", to: "ethan", amount: 300.04, loan: "sofa"}); });
  const day = "2026-12-27"; c.exTodayIso_ = () => day;
  const items = c.exTodoItems_(c.exViewOf_("ethan", day), "ethan", day), back = items.find(x => x.type === "loan");
  ok("Ethan has the pennies to give back, in Home's words", back && back.what === "Give £0.04 back to Sophie", items.map(x => x.what));
  ok("with Done on Home, never 'tick'", back && /Tap Done beside it on Home/.test(back.why) && !/tick/i.test(back.why) && /^Sofa was paid back £0\.04 over\./.test(back.why), back && back.why);
  const m = c.exSundayModel_(c.exViewOf_("ethan", day), "ethan", day, false), txt = c.exText_(m);
  ok("the Sunday email has it, and no 'tick' anywhere but 'nothing to tick'", /Give £0\.04 back to Sophie/.test(txt) && !/\btick(ed)?\b(?! in)/i.test(txt.replace(/nothing to tick/gi, "")), txt.slice(0, 1200));
  ok("Sophie isn't asked to do anything about it", !c.exTodoItems_(c.exViewOf_("sophie", day), "sophie", day).some(x => /0\.04/.test(x.what)));
}
console.log(fails ? "r3s2-iou-email: " + passes + " passed, " + fails + " failed" : "r3s2-iou-email: All " + passes + " passed");
process.exit(fails ? 1 : 0);
