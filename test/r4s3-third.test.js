// Run with: node test/r4s3-third.test.js
// A third person on the people tab (a lodger, say, or someone added to try Budgie), with no partner named: they're
// nobody's partner, and a payment split "half each" is half for the one who paid and half for their partner, never a
// third each. Two people with no partner named are still each other's. Made-up household only.
const B = require("../engine.js"), fixture = require("./fixture.js");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 900) : ""); };
B.byBalance(true);
const withSam = () => { const t = fixture(); t.people.push({id: "sam", name: "Sam", bank: "Monzo", potWord: "pot"}); t.accounts.push({id: "m-main", owner: "sam", name: "Main account", kind: "main", order: 1}); t.splits = t.splits.filter(s => s.id !== "half"); return t; };
{
  const t = withSam(); t.transactions.push({id: "r4t-1", date: "2026-12-05", person: "ethan", amount: 30, budget: "e-food-b", account: "e-food", split: "half", note: "Shared shop"});
  const db = B.load(t, "2026-12-12");
  ok("Sam, with no partner named, is nobody's partner", B.partnerOf(db, "sam") === "", B.partnerOf(db, "sam"));
  ok("Ethan's partner is still Sophie", B.partnerOf(db, "ethan") === "sophie" && B.partnerOf(db, "sophie") === "ethan");
  ok("half each is £15 for Ethan", B.shareOf(db, "half", "ethan", 30, "ethan", "2026-12-05") === 15, B.shareOf(db, "half", "ethan", 30, "ethan", "2026-12-05"));
  ok("and £15 for Sophie", B.shareOf(db, "half", "sophie", 30, "ethan", "2026-12-05") === 15, B.shareOf(db, "half", "sophie", 30, "ethan", "2026-12-05"));
  ok("and nothing for Sam", B.shareOf(db, "half", "sam", 30, "ethan", "2026-12-05") === 0, B.shareOf(db, "half", "sam", 30, "ethan", "2026-12-05"));
  const t2 = fixture(); t2.splits = t2.splits.filter(s => s.id !== "half"); t2.transactions.push({id: "r4t-1", date: "2026-12-05", person: "ethan", amount: 30, budget: "e-food-b", account: "e-food", split: "half", note: "Shared shop"});
  const db2 = B.load(t2, "2026-12-12");
  ok("Sophie owes Ethan the same £15 with Sam on the people tab as without", Math.abs(B.owedAt(db, "ethan", "2026-12-12") - B.owedAt(db2, "ethan", "2026-12-12")) < 0.005, [B.owedAt(db, "ethan", "2026-12-12"), B.owedAt(db2, "ethan", "2026-12-12")]);
  const fun = B.today(db, "ethan", "2026-12-12").tiles.find(x => x.id === "e-food-b"), fun2 = B.today(db2, "ethan", "2026-12-12").tiles.find(x => x.id === "e-food-b");
  ok("and Ethan's Food counts his £15 either way", fun && fun2 && Math.abs(fun.spent - fun2.spent) < 0.005 && Math.abs(fun.spent - 15) < 0.005, [fun && fun.spent, fun2 && fun2.spent]);
  // Sam on his own: his "half" payment is all his
  ok("a payment Sam splits half each is all his (he has no partner)", B.shareOf(db, "half", "sam", 30, "sam", "2026-12-05") === 30);
}
{
  // two people with no partner named: each other's, as before
  const t = fixture(); t.people.forEach(p => { p.partner = ""; });
  const db = B.load(t, "2026-12-12");
  ok("two people with no partner named are each other's", B.partnerOf(db, "ethan") === "sophie" && B.partnerOf(db, "sophie") === "ethan");
}
console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
