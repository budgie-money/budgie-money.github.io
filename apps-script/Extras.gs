/* Budgie extras: the Sunday money email, a weekly backup of the sheet, and a round-up of each tax year.
   Sits beside Code.gs and Engine.gs (or after them in the one-file Budgie.gs) and uses their helpers.

   Switch it on (once): run installExtras and allow the two new permissions Google asks for
   (send email as you, and Google Drive for the backup). It never removes any other trigger.
     - sendSundayEmails  Sundays, 6 to 7pm      to everyone who turned on the Sunday email in the app
     - backupNow         Sundays, 3 to 4am      a copy of this sheet's tabs (values only) in the folder in Script
                                                Property BACKUP_FOLDER_ID
     - yearReviewCheck   every day, 9 to 10am   on or just after 6 April, sends last tax year's round-up once
   Try them first: previewSundayEmail("ethan"), previewYearReview("ethan") (both only write to the log), backupNow.

   Privacy: a backup is the whole sheet, so it is only made into a folder nobody else can open.
   Each email is worked out from exactly the rows that person's phone gets (sync_ with canSee_), so the
   partner's private payments, pay and budgets never reach it unless the partner shares them. Emails never hold
   keys, connect links or the web app address. */

var EXTRAS_APP_LINK = typeof APP_URL !== "undefined" && APP_URL ? APP_URL : "https://budgie-money.github.io/";
var EXTRAS_KEEP_BACKUPS = 8;
var EXTRAS_BACKUP_NAME = "Budgie data backup ";
var EXTRAS_REVIEW_DAYS = 30;   // how long after 6 April the round-up can still go out (if the trigger missed a day)
var EXTRAS_TRIGGERS_ = [
  {fn: "sendSundayEmails", what: "the Sunday money email, Sundays between 6 and 7pm", make: function (b) { return b.onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(18); }},
  {fn: "backupNow", what: "a backup of the sheet, Sundays between 3 and 4am", make: function (b) { return b.onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(3); }},
  {fn: "yearReviewCheck", what: "the tax-year round-up check, every day between 9 and 10am", make: function (b) { return b.everyDays(1).atHour(9); }},
  {fn: "sendPotReminders", what: "an email when there are new moves to make, every day between 8 and 9am", make: function (b) { return b.everyDays(1).atHour(8); }}
];

// ---------- setup ----------
/** Run once: adds the three triggers if they aren't there yet. Other triggers are left alone. */
// Google lets you approve a script's permissions one by one, so Mail or Drive can be listed but never approved.
// This asks for them (the editor then shows Google's approval screen) before anything relies on them.
var EXTRAS_SCOPES_ = ["https://www.googleapis.com/auth/script.send_mail", "https://www.googleapis.com/auth/drive"];
function extrasScopesMissing_() {
  try {
    var info = ScriptApp.getAuthorizationInfo(ScriptApp.AuthMode.FULL, EXTRAS_SCOPES_);
    return info.getAuthorizationStatus() === ScriptApp.AuthorizationStatus.REQUIRED ? (info.getAuthorizedScopes ? EXTRAS_SCOPES_.filter(function (x) { return info.getAuthorizedScopes().indexOf(x) < 0; }) : EXTRAS_SCOPES_) : [];
  } catch (e) { return []; }
}
function installExtras() {
  if (extrasScopesMissing_().length && ScriptApp.requireScopes) {
    // stops here with Google's approval screen; tick every box, then run installExtras again
    ScriptApp.requireScopes(ScriptApp.AuthMode.FULL, EXTRAS_SCOPES_);
  }
  var missing = extrasScopesMissing_();
  if (missing.length) Logger.log("Not approved yet: " + missing.join(", ") + ". Run installExtras again and tick every box on Google's screen, or the email and backup can't run.");
  var have = {};
  ScriptApp.getProjectTriggers().forEach(function (t) { have[t.getHandlerFunction()] = true; });
  EXTRAS_TRIGGERS_.forEach(function (x) {
    if (have[x.fn]) { Logger.log("Already set: " + x.what + "."); return; }
    x.make(ScriptApp.newTrigger(x.fn).timeBased()).inTimezone(tz_()).create();
    Logger.log("Added: " + x.what + ".");
  });
  // (so one deleted by hand later is made again, and one there twice is made one: healTriggers_ in Code.gs)
  if (typeof wantTriggers_ === "function") wantTriggers_(EXTRAS_TRIGGERS_.map(function (x) { return x.fn; }));
  var on = exRecipients_().map(function (r) { return r.name; });
  Logger.log(on.length ? "Sunday email is on for: " + on.join(", ") + "." : "Nobody has the Sunday email on yet. Each of you can turn it on in the app.");
  if (!PropertiesService.getScriptProperties().getProperty("BACKUP_FOLDER_ID")) Logger.log("Backups: add Script Property BACKUP_FOLDER_ID (the folder's id from its Drive link) so the weekly backup has somewhere to go.");
}

// ---------- shared helpers ----------
function exTodayIso_() { return Utilities.formatDate(new Date(), tz_(), "yyyy-MM-dd"); }
function exOn_(v) { return v === true || /^(true|yes|on|1)$/i.test(String(v === undefined || v === null ? "" : v).trim()); }
function exEsc_(s) { return String(s === undefined || s === null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
function exMoney_(n) { return Budgie.money(n); }
function exName_(s) { return String(s || "").replace(/ \(what's left\)/, ""); }
function exPlural_(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }
var EX_MONTHS_ = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function exMonthName_(ym) { return EX_MONTHS_[+ym.slice(5, 7) - 1] + " " + ym.slice(0, 4); }
function exYearShift_(iso, n) { return (+iso.slice(0, 4) + n) + iso.slice(4); }
function exTaxYearStart_(iso) { var s = iso.slice(0, 4) + "-04-06"; return iso >= s ? s : exYearShift_(s, -1); }
function exTaxYearLabel_(tys) { var y = +tys.slice(0, 4); return y + "/" + String(y + 1).slice(-2); }

// who gets the emails: settings rows email.sunday = true and email.to = an address, for a person in the people tab.
// Only each person's own rows count (never a row for everyone), so nobody's money goes to someone else's address.
function exRecipients_() {
  // (no built-in keys: a row typed in for a "person" called __proto__ is nobody's, and can't stand in for anyone's)
  var set = Object.create(null);
  readTable_("settings").rows.forEach(function (r) {
    if (exOn_(r.deleted) || !r.person || !/^(email\.|easy$)/.test(String(r.key))) return;
    (set[r.person] = set[r.person] || Object.create(null))[String(r.key)] = r.value;
  });
  var out = [];
  readTable_("people").rows.forEach(function (p) {
    if (exOn_(p.deleted) || !p.id) return;
    var s = set[p.id] || Object.create(null), to = String(s["email.to"] || "").trim();
    if (!exOn_(s["email.sunday"])) return;
    if (!/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(to)) { Logger.log((p.name || p.id) + " turned the Sunday email on but the email address doesn't look right, so nothing was sent."); return; }
    out.push({id: p.id, name: p.name || p.id, to: to, colour: p.colour, easy: exOn_(s.easy)});
  });
  return out;
}

// what this person's phone would have: the same rows a full sync sends them, worked out by the engine
function exViewOf_(p, today, snap) {
  var res = sync_(p, "", true, snap || snapshot_());
  return Budgie.load(res.rows, today);
}
function exColour_(c, p) { return /^#[0-9a-f]{6}$/i.test(String(c || "")) ? c : (p === "sophie" ? "#2F7D6D" : "#2E5E8C"); }
function exPerson_(p) {
  var row = readTable_("people").rows.filter(function (x) { return x.id === p; })[0]; if (!row) throw new Error("No person called " + p + " in the people tab.");
  // (a preview reads as the person's own email would: in Easy read if they use it)
  var easy = readTable_("settings").rows.some(function (r) { return r.person === p && String(r.key) === "easy" && !exOn_(r.deleted) && exOn_(r.value); });
  return {id: row.id, name: row.name || row.id, colour: row.colour, easy: easy};
}
// what the person calls a pot ("pot", or "Space" at Starling), and the tab that lists them
function exPotWord_(db, p, plural) { var w = String((Budgie.person(db, p) || {}).potWord || "pot"); return plural ? w + "s" : w; }

// what one person spent on a budget between two dates (their share of split payments, and their partner's
// split payments under a budget of the same name, as the engine counts them)
function exSpent_(db, p, b, from, to) {
  var t = 0;
  db.transactions.forEach(function (x) {
    if (x.date < from || x.date > to) return;
    var same = Budgie.sameBudget(db, b, x);
    if (same) t += Budgie.myShare(db, p, x);
  });
  return Budgie.round(t);
}

// ---------- email layout (one model, drawn as HTML and as plain text) ----------
// m: {subject, preheader, hello, intro, hero: {label, value, note}, sections: [{title, rows: [{label, sub, value, bad}], note}], why}
function exHtml_(m, colour) {
  var font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  var h = '<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + exEsc_(m.subject) + "</title></head>" +
    '<body style="margin:0;padding:0;background:#F2F4F7;-webkit-text-size-adjust:100%">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0">' + exEsc_(m.preheader || "") + "</div>" +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F2F4F7"><tr><td align="center" style="padding:16px 10px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#FFFFFF;border-radius:16px;font-family:' + font + ';color:#1F2933">' +
    '<tr><td style="padding:22px 22px 6px"><div style="font-size:13px;font-weight:700;letter-spacing:.04em;color:' + colour + '">BUDGIE</div>' +
    '<div style="font-size:22px;font-weight:800;margin-top:6px">' + exEsc_(m.hello) + "</div>" +
    (m.intro ? '<div style="font-size:15px;color:#566273;margin-top:4px">' + exEsc_(m.intro) + "</div>" : "") + "</td></tr>";
  if (m.hero) h += '<tr><td style="padding:12px 22px"><div style="background:' + colour + ';color:#FFFFFF;border-radius:14px;padding:16px 18px">' +
    '<div style="font-size:14px;opacity:.9">' + exEsc_(m.hero.label) + '</div><div style="font-size:34px;font-weight:800;line-height:1.2;margin-top:2px">' + exEsc_(m.hero.value) + "</div>" +
    (m.hero.note ? '<div style="font-size:14px;opacity:.9;margin-top:4px">' + exEsc_(m.hero.note) + "</div>" : "") + "</div></td></tr>";
  m.sections.forEach(function (s) {
    h += '<tr><td style="padding:14px 22px 2px"><div style="font-size:17px;font-weight:800;margin-bottom:4px">' + exEsc_(s.title) + "</div>";
    if (s.rows && s.rows.length) {
      h += '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:15px">';
      s.rows.forEach(function (r) {
        h += '<tr><td style="padding:8px 0;border-top:1px solid #E6EAF0;vertical-align:top"><div style="font-weight:600">' + exEsc_(r.label) + "</div>" +
          (r.sub ? '<div style="font-size:13px;color:#566273;margin-top:2px">' + exEsc_(r.sub) + "</div>" : "") + "</td>" +
          '<td align="right" style="padding:8px 0 8px 12px;border-top:1px solid #E6EAF0;vertical-align:top;white-space:nowrap;font-weight:700;color:' + (r.bad ? "#B42318" : "#1F2933") + '">' + exEsc_(r.value || "") + "</td></tr>";
      });
      h += "</table>";
    }
    if (s.note) h += '<div style="font-size:14px;color:#566273;margin-top:4px">' + exEsc_(s.note) + "</div>";
    h += "</td></tr>";
  });
  h += '<tr><td style="padding:20px 22px 8px"><a href="' + exEsc_(EXTRAS_APP_LINK) + '" style="display:inline-block;background:' + colour + ';color:#FFFFFF;text-decoration:none;font-weight:700;font-size:16px;padding:12px 20px;border-radius:10px">Open Budgie</a></td></tr>' +
    '<tr><td style="padding:8px 22px 22px;font-size:13px;color:#566273">' + exEsc_(m.why) + "</td></tr>" +
    "</table></td></tr></table></body></html>";
  return h;
}
function exText_(m) {
  var out = [m.hello, m.intro || ""];
  if (m.hero) out.push("", m.hero.label + ": " + m.hero.value + (m.hero.note ? "\n" + m.hero.note : ""));
  m.sections.forEach(function (s) {
    out.push("", s.title.toUpperCase());
    (s.rows || []).forEach(function (r) { out.push("- " + r.label + (r.value ? ": " + r.value : "") + (r.sub ? " (" + r.sub + ")" : "")); });
    if (s.note) out.push(s.note);
  });
  out.push("", "Open Budgie: " + EXTRAS_APP_LINK, "", m.why);
  return out.join("\n");
}
// Easy read: every date in full, whichever part of Budgie wrote it ("Rent on Tue 15 Dec", from the pot check, reads
// "Rent on Tuesday 15 December"), as the app shows it. Only date-shaped words change.
var EX_FULL_DAY_ = {Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday"};
var EX_FULL_MONTH_ = {Jan: "January", Feb: "February", Mar: "March", Apr: "April", Jun: "June", Jul: "July", Aug: "August", Sep: "September", Sept: "September", Oct: "October", Nov: "November", Dec: "December"};
var EX_EASY_DATE_ = /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)(?= \d)|(\d )(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\b|\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)(?= \d{4}\b)/g;
function exEasy_(v) {
  if (typeof v === "string") return v.replace(EX_EASY_DATE_, function (all, dd, pre, mm, my) { return dd ? EX_FULL_DAY_[dd] : mm ? pre + EX_FULL_MONTH_[mm] : EX_FULL_MONTH_[my]; });
  if (Array.isArray(v)) return v.map(exEasy_);
  if (v && typeof v === "object") { var o = {}; Object.keys(v).forEach(function (k) { o[k] = exEasy_(v[k]); }); return o; }
  return v;
}
function exSend_(r, m) {
  if (r.easy) m = exEasy_(m);
  var colour = exColour_(r.colour, r.id);
  MailApp.sendEmail({to: r.to, subject: m.subject, htmlBody: exHtml_(m, colour), body: exText_(m), name: "Budgie"});
}

// ---------- 1. the Sunday money email ----------
// easy: the person reads Budgie in Easy read, so dates are written out in full (Sunday 28 December, no short months)
function exDate_(d, easy) {
  if (!easy) return Budgie.nice(d);
  var x = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)));
  var days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return days[x.getUTCDay()] + " " + x.getUTCDate() + " " + months[x.getUTCMonth()] + (d.slice(0, 4) !== exTodayIso_().slice(0, 4) ? " " + d.slice(0, 4) : "");
}
function exSundayModel_(db, p, today, easy) {
  var me = Budgie.person(db, p), t = Budgie.today(db, p, today), weekFrom = Budgie.addDays(today, -6), sections = [], nd = function (d) { return exDate_(d, easy); };
  var daysTo = Budgie.diff(today, t.nextPay);
  var payLine = daysTo <= 0 ? "Payday is today" : daysTo === 1 ? "Payday is tomorrow" : "Payday is in " + daysTo + " days, " + nd(t.nextPay);
  if (t.nextPayAmount) payLine += " (" + exMoney_(t.nextPayAmount) + ")";
  // budgets: this week, and what's left until payday
  // (a "whatever is left" budget with nothing in it and nothing spent says nothing, so it's left out)
  var pc = null; try { pc = Budgie.potCheck(db, p, today); } catch (e) {}
  var covered = pc && !pc.waiting && !(pc.short > 0.004), leftOf = function (x) { return covered && x.planLeft !== undefined ? x.planLeft : x.left; }, spendLeft = 0;
  t.tiles.forEach(function (x) { if (/^(daily|weekly|oneoff|remainder)$/.test(x.mode || "daily") && !/unplanned/i.test(String(x.name))) spendLeft += Math.max(0, leftOf(x)); });
  spendLeft = Budgie.round(spendLeft);
  // (an area spending fast, by the engine's one rule, as Home's headline and its amber row say: the one heading furthest
  // over, with how much from now keeps it on track; a weekly area says it a week, as Home does)
  // (short because your partner owes you, for a split shop you paid or an IOU paid back over: said, as Home says it)
  var backLine = "";
  if (pc && !pc.waiting && pc.short > 0.004) { try { var qid = Budgie.partnerOf(db, p), back = qid ? Budgie.owedBack(db, p, today) : 0, qn = qid ? Budgie.person(db, qid).name || "" : ""; if (qn && back > 0.004) backLine = " " + qn + " owes you " + exMoney_(back) + ". When " + qn + " pays it back, that covers " + (back >= pc.short - 0.004 ? "it." : exMoney_(back) + " of it."); } catch (e) { backLine = ""; } }
  var fastLine = "", daysLeft = Math.max(1, Budgie.diff(today, t.nextPay));
  try {
    var fastT = null; (Budgie.fastAreas ? Budgie.fastAreas(db, p, today) : []).some(function (f) { var x = t.tiles.filter(function (y) { return y.id === f.id; })[0]; if (x && leftOf(x) > 0.004) { fastT = x; return true; } return false; });
    if (fastT) { var wk = fastT.mode === "weekly" && daysLeft > 7; fastLine = exName_(fastT.name) + " is going a bit fast. About " + exMoney_(Math.max(0, leftOf(fastT)) / daysLeft * (wk ? 7 : 1)) + (wk ? " a week" : " a day") + " from now keeps it on track."; }
  } catch (e) { fastLine = ""; }
  var rows = t.tiles.filter(function (x) { return x.amount > 0.004 || x.spent > 0.004; }).map(function (x) {
    var b = db.byId[x.id] || {id: x.id, name: x.name, person: p}, week = exSpent_(db, p, b, weekFrom, today), lf = leftOf(x);
    // (Easy read: two short sentences, and fewer numbers: what's left is the figure beside it)
    var sub = easy ? (week > 0.004 ? exMoney_(week) + " spent this week." : "Nothing spent this week.") + " " + exMoney_(x.spent) + " spent since payday."
      : (week > 0.004 ? exMoney_(week) + " spent this week" : "Nothing spent this week") + " · " + exMoney_(x.spent) + " of " + exMoney_(x.amount) + " since payday";
    // (gone over and covered, by Unplanned say: said as Home says it, so "£0.00 left" isn't all there is to it)
    if (x.covered > 0.004) { var cvn = exName_((db.byId[x.coveredBy] || {}).name || "Unplanned"); sub += easy ? " It went " + exMoney_(x.covered) + " over, and " + cvn + " covered it." : " · " + exMoney_(x.covered) + " over, " + cvn + " covered it"; }
    return {label: exName_(x.name), sub: sub, value: lf < -0.004 ? exMoney_(-lf) + " over" : exMoney_(lf) + " left", bad: lf < -0.004};
  });
  sections.push({title: "Your budgets", rows: rows, note: rows.length ? "What's left is until payday on " + nd(t.nextPay) + "." : "No budgets set up yet."});
  // the next 7 days
  var coming = Budgie.coming(db, p, today, 7);
  sections.push({title: "Coming up this week", rows: coming.map(function (c) { return {label: c.table === "loans" && db.byId[c.item] && db.byId[c.item].name ? c.name + " for " + db.byId[c.item].name : c.name, sub: nd(c.date) + (c.account ? (easy ? (c.sign > 0 ? ", into " : ", from ") : " · ") + c.account : ""), value: (c.sign > 0 ? "+" : "") + exMoney_(c.amount)}; }),
    note: coming.length ? "" : "No bills or paydays in the next 7 days."});
  // to do, counted as it's listed: each move and repayment below (from the pot check, as Home has them), and payments
  // Budgie couldn't place at all as one more thing (its guesses already count, so they're nothing to do). The old To do
  // list isn't counted: its moves aren't the pot check's, so "5 things" sat above 6 moves
  var mine = exTodoItems_(db, p, today), have = {};
  var unplaced = db.transactions.filter(function (x) { return x.person === p && exOn_(x.review) && !exOn_(x.deleted) && !x.budget && !x.billId && !x.partOf && +x.amount > 0; }).length;
  // (an account at your bank with money in it that isn't matched in Budgie, as Home's Needs you has it: its money and
  // the moves in and out of it are counted nowhere until it's matched. Your own bank only)
  var loose = []; try { loose = typeof bankLoose_ === "function" ? bankLoose_(p, db.settings) : []; } catch (e) { loose = []; }
  // (and everything else Home's Needs you lists, from the engine's one list, so the email and Home say the same things:
  // a bill that was due and hasn't gone, an ISA's value to update, the sheet to put right, an IOU paid back over)
  var sheetN = 0; try { sheetN = typeof sheetIssues_ === "function" ? sheetIssues_(p).length : 0; } catch (e) { sheetN = 0; }
  var needs = []; try { needs = Budgie.needsYou(db, p, today, {money: exMoney_, day: nd, unplaced: unplaced, loose: loose, sheet: sheetN, banked: exBanked_(pc), pc: pc}).filter(function (x) { return x.kind !== "unplaced"; }); } catch (e) { needs = []; }
  var nLoose = needs.filter(function (x) { return x.kind === "loose"; }).length, nOther = needs.length - nLoose;
  var n = mine.length + (unplaced ? 1 : 0) + needs.length;
  mine.forEach(function (x) { have[x.sendKey] = true; });
  sections.push({title: "Things to do", rows: mine.map(function (x) { return {label: x.what, sub: x.why || "", value: x.hold && x.due ? "by " + nd(x.due) : "", bad: x.type === "warn"}; })
      .concat(needs.map(function (x) { return x.kind === "loose" ? {label: x.short, sub: easy ? "Its money is not counted yet." : "Its money isn't counted anywhere yet", value: exMoney_(x.amount)} : {label: x.short, sub: "", value: x.short !== x.text ? exMoney_(x.amount) : ""}; })),
    // (with the bank reading the main account, the moves are done when the bank shows them, as Home says: nothing to tick)
    note: n ? [mine.length || unplaced ? exThingsNote_(mine, exBanked_(pc), undefined, unplaced) : "", nLoose ? (nLoose === 1 ? "Tap Match beside it on Home." : "Tap Match beside each one on Home.") : "",
      nOther ? (nLoose ? "The others are" : nOther === 1 ? "It's" : "They're") + " under Needs you on Home." : ""].filter(Boolean).join(" ") : "Nothing for you to do."});
  // money that will need moving in the week ahead (a pot's money moved across before a bill, say), on the day To do asks
  var ahead = [];
  for (var dd = 1; dd <= 7; dd++) {
    var day = Budgie.addDays(today, dd);
    try { exTodoItems_(db, p, day).forEach(function (x) { if (x.type === "move" && (x.hold || x.payday) && !have[x.sendKey]) { have[x.sendKey] = true; ahead.push({label: x.what, sub: (x.hold && x.due ? "Due by " + nd(x.due) + ". " : "") + (x.why || ""), value: nd(day)}); } }); } catch (e) {}
  }
  if (ahead.length) sections.push({title: "Moves coming up this week", rows: ahead, note: "Budgie shows each one on Home on the day, and emails you then too."});
  // LISA
  db.accounts.filter(function (a) { return a.owner === p && /lisa/.test(String(a.kind)); }).forEach(function (a) {
    var L = Budgie.lisa(db, a.id, today), bonus = L.expectedBonusTotal !== undefined ? L.expectedBonusTotal : L.bonusThisYear;
    sections.push({title: a.name || "Lifetime ISA", rows: [
      {label: "Worth about", value: exMoney_(L.balance)},
      {label: "Paid in this tax year", sub: easy ? "You can still pay in " + exMoney_(L.allowanceLeft) + " this tax year." : exMoney_(L.allowanceLeft) + " of your £4,000 allowance left", value: exMoney_(L.paidThisYear)},
      {label: L.expectedBonusTotal !== undefined ? "Government bonus to come" : "Government bonus on that", value: exMoney_(bonus)}
    ]});
  });
  // goals, and how far they moved this week
  // how far each goal moved since last Sunday (only once Budgie was running then, or it would all look new)
  var before = {}, weekAgo = Budgie.addDays(today, -7);
  if (weekAgo >= Budgie.startOf(db, p)) Budgie.goals(db, p, weekAgo).forEach(function (g) { before[g.id] = g.saved; });
  var goals = Budgie.goals(db, p, today);
  if (goals.length) sections.push({title: "Goals", rows: goals.map(function (g) {
    var moved = Budgie.round(g.saved - (before[g.id] !== undefined ? before[g.id] : g.saved));
    if (easy) return {label: g.name, sub: exMoney_(g.saved) + " saved of " + exMoney_(g.target) + "." + (moved > 0.5 ? " Up " + exMoney_(moved) + " this week." : moved < -0.5 ? " Down " + exMoney_(-moved) + " this week." : ""), value: g.pct + "%"};
    return {label: g.name, sub: exMoney_(g.saved) + " of " + exMoney_(g.target) + (moved > 0.5 ? " · up " + exMoney_(moved) + " this week" : moved < -0.5 ? " · down " + exMoney_(-moved) + " this week" : ""), value: g.pct + "%"};
  })});
  return {
    subject: "Your week in money: " + exMoney_(spendLeft) + " left to spend until payday",
    preheader: payLine + ". " + (n ? exPlural_(n, "thing") + " to do." : "Nothing to do."),
    hello: "Hi " + me.name + ",", intro: easy ? "Here is your money on " + exDate_(today, true) + "." : "Here's how your money's looking this " + Budgie.nice(today).replace(/^Sun /, "Sunday, ") + ".",
    // (only a move Home asks for counts: a tidy one, money spent from Main that can go back from its pot when you like,
    // isn't in Things to do or on Home, so "once you make the moves" would sit above nothing to move)
    hero: {label: "Left to spend until payday", value: exMoney_(spendLeft), note: payLine + (covered ? ". Every bill is covered" + (pc.moves && pc.moves.some(function (m) { return !m.tidy; }) ? " once you make the moves" : "") + "." : pc && pc.short > 0.004 ? ". " + exMoney_(pc.short) + " short before payday." + backLine : ".") + (fastLine ? " " + fastLine : "")},
    sections: sections,
    why: "You get this every Sunday because you turned on the Sunday email in Budgie. You can turn it off there in Settings."
  };
}
// sends to everyone who has it on; returns who it went to. A person who already had today's isn't sent it again.
// (the sheet's layout needs putting right, a heading renamed by hand say: the figures would be wrong, so no email goes)
function exLayoutStop_(what) { var l = typeof sheetLayout_ === "function" ? sheetLayout_() : []; if (l.length) Logger.log("No " + what + " sent: your Google Sheet needs putting right first. " + l.map(function (x) { return x.text; }).join(" ")); return l.length > 0; }
function exSendSunday_(today) {
  CACHE_ = {};
  if (exLayoutStop_("Sunday email")) return [];
  var list = exRecipients_(), props = PropertiesService.getScriptProperties(), sent = [];
  if (!list.length) { Logger.log("Nobody has the Sunday email turned on, so nothing was sent."); return sent; }
  var snap = snapshot_();
  list.forEach(function (r) {
    if (props.getProperty("SUNDAY_SENT_" + r.id) === today) { Logger.log(r.name + " already had today's Sunday email."); return; }
    try {
      exSend_(r, exSundayModel_(exViewOf_(r.id, today, snap), r.id, today, r.easy));
      props.setProperty("SUNDAY_SENT_" + r.id, today); sent.push(r.id);
      Logger.log("Sunday email sent to " + r.name + ".");
    } catch (e) { Logger.log("Couldn't send " + r.name + "'s Sunday email: " + (e && e.message || e)); }
  });
  return sent;
}
/** The Sunday money email. Runs on Sundays once installExtras has been run. */
function sendSundayEmails() { return exSendSunday_(exTodayIso_()); }
/** Writes the Sunday email for one person to the log, without sending it. Opt-in isn't needed. */
function previewSundayEmail(personId, date) {
  CACHE_ = {};
  var r = exPerson_(personId || "ethan"), today = date || exTodayIso_(), m = exSundayModel_(exViewOf_(r.id, today), r.id, today, r.easy), html = exHtml_(m, exColour_(r.colour, r.id));
  Logger.log("Subject: " + m.subject); Logger.log(exText_(m)); Logger.log(html);
  return {subject: m.subject, html: html, text: exText_(m)};
}

// ---------- 1b. a heads-up when there are new moves to make ----------
// Every morning, anything new in To do since the last email: a move to make (pay day, money put back after something
// was paid from the wrong pot, a pot that needs filling or its money moved across before a bill), money to pay your
// partner, or a warning that something will be short. Each is sent once (again only if its amount changes). For anyone
// with an email address in Budgie, unless they turned these off (email.pots = off).
function exPotRecipients_() {
  var set = Object.create(null);
  readTable_("settings").rows.forEach(function (r) {
    if (exOn_(r.deleted) || !r.person || !/^(email\.|easy$)/.test(String(r.key))) return;
    (set[r.person] = set[r.person] || Object.create(null))[String(r.key)] = r.value;
  });
  var out = [];
  readTable_("people").rows.forEach(function (p) {
    if (exOn_(p.deleted) || !p.id) return;
    var s = set[p.id] || Object.create(null), to = String(s["email.to"] || "").trim(), off = String(s["email.pots"] || "").trim().toLowerCase();
    if (/^(off|false|no|0)$/.test(off) || !/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(to)) return;
    out.push({id: p.id, name: p.name || p.id, to: to, colour: p.colour, easy: exOn_(s.easy)});
  });
  return out;
}
// what in To do is something for this person to do (a move waiting for the pay to land isn't yet, and money your
// partner owes you is theirs to do), each with a key that stays the same from day to day
function exTodoItems_(db, p, today) {
  // money to pay back or settle up still comes from To do; the moves come from the pot check (what each pot has against
  // what it needs), the same as the app's Home, so the email and the app never disagree
  var items = Budgie.todo(db, p, today).filter(function (x) {
    if (!(x.amount > 0.004)) return false;
    if (x.type === "loan") return x.borrower === p;
    if (x.type === "settle") return x.from === p;
    return false;
  }).map(function (x) {
    var y = Object.assign({}, x, {sendKey: x.type === "settle" ? "split" : String(x.key)}, x.type === "settle" ? {owedTo: (Budgie.person(db, x.to) || {}).name || ""} : {});
    // (as Home says them: an IOU paid back pennies over is given back with Done on Home, never "ticked"; and no dots
    // between the parts of a line)
    if (x.type === "loan" && /^loanreturn:/.test(String(x.key))) { var ln = db.byId[x.loan] || {}, who = (Budgie.person(db, x.lender) || {}).name || "your partner";
      y.what = "Give " + Budgie.money(x.amount) + " back to " + who; y.why = (ln.name || "The IOU") + " was paid back " + Budgie.money(x.amount) + " over. Tap Done beside it on Home once you've given it back."; }
    else if (x.type === "loan") y.why = String(x.why || "").replace(" \u00b7 due today", ", due today");
    return y;
  });
  if (Budgie.potCheck) {
    var pc = Budgie.potCheck(db, p, today);
    if (!pc.waiting) {
      // (not a tidy one: Home doesn't ask for it either, nothing is short without it)
      pc.moves.forEach(function (m) {
        if (m.tidy) return;
        var k = "pc:" + m.from + ":" + m.to, to = pc.accounts.filter(function (r) { return r.id === m.to; })[0];
        // (money for bills due in the next few days: by the first of them)
        var due = to && to.holder ? to.needs.filter(function (n) { return n.kind === "bill" && n.date; }).map(function (n) { return n.date; }).sort()[0] || "" : "";
        items.push({type: "move", key: k, sendKey: k, amount: m.amount, from: m.from, to: m.to, hold: !!due, due: due, toName: due ? Budgie.accName(db, m.to) : "",
          what: "Move " + Budgie.money(m.amount) + " from " + Budgie.accName(db, m.from) + " to " + Budgie.accName(db, m.to),
          why: (m.why || []).map(function (w) { return w.what; }).filter(function (w, i, a) { return a.indexOf(w) === i; }).join(". ")});
      });
      if (pc.short) items.push({type: "warn", key: "pc:short", sendKey: "pc:short", amount: pc.short, what: "You're " + Budgie.money(pc.short) + " short before payday", why: "Even after the moves there isn't enough to cover everything. Open " + exPotWord_(db, p, true).replace(/^./, function (c) { return c.toUpperCase(); }) + " in Budgie to see where."});
    }
  }
  return items;
}
// the bank reads this person's main account, so a move is done when the bank shows it (nothing to tick in Budgie)
function exBankedFor_(db, p, today) { var pc = null; try { pc = Budgie.potCheck ? Budgie.potCheck(db, p, today) : null; } catch (e) {} return pc ? exBanked_(pc) : undefined; }
// (the same rule as Home: the bank has read the main account in the last few days)
function exBanked_(pc) { return !!pc && !pc.waiting && Budgie.bankSees(pc); }
// (a short, steady name for a key in Script Properties: some keys are long)
function exKeyHash_(k) { var h = 5381; k = String(k); for (var i = 0; i < k.length; i++) h = ((h * 33) ^ k.charCodeAt(i)) >>> 0; return h.toString(36) + "_" + k.length; }
// what to do about the things listed, as Home has them: moves are ticked with Home's button ("I've done it" for one)
// unless the bank reads the main account; a repayment is on Home; what you owe your partner for split payments and
// shared bills isn't on Home, it's in Money owed, under More. moves: how many moves Home lists (some may not be new).
function exThingsNote_(items, banked, moves, unplaced, reminder) {
  var nMoves = items.filter(function (x) { return x.type === "move"; }).length, owed = items.filter(function (x) { return x.type === "settle"; })[0];
  var onHome = items.length - (owed ? 1 : 0), shown = moves !== undefined ? moves : nMoves, out = "";
  var add = function (t) { out += (out ? " " : "") + t; };
  if (unplaced) add(unplaced === 1 ? "There's a payment Budgie couldn't place. It's on Home." : "There are " + unplaced + " payments Budgie couldn't place. They're on Home.");
  if (nMoves) {
    var btn = "\u201c" + (shown === 1 ? "I've done it" : "I've done these") + "\u201d";
    if (reminder) add(banked ? "Make the moves in your bank. Budgie sees them at its next read, so there's nothing to tick." : shown === 1 ? "Make the move in your bank, then tap " + btn + " on Home." : "Make the moves in your bank, then tap " + btn + " on Home.");
    else add(banked ? "Open Budgie to see these on Home. Budgie sees each one in your bank when it's done, so there's nothing to tick." : onHome === 1 ? "Open Budgie to see this on Home, and tap " + btn + " once it's done." : "Open Budgie to see these on Home, and tap " + btn + " once " + (shown === 1 ? "the move is" : "they're") + " done.");
  } else if (onHome) add("Open Budgie to see " + (onHome === 1 ? "it" : "these") + " on Home.");
  if (owed) add("What you owe " + (owed.owedTo || "your partner") + " is in Money owed. Find it under More.");
  return out;
}
// onHome: how many moves Home lists (its button says "I've done it" for one), when only some of them are new
function exTodoModel_(r, items, banked, onHome) {
  var hold = items.filter(function (x) { return x.hold && x.due; }).sort(function (a, b) { return a.due < b.due ? -1 : 1; })[0];
  var subject = items.length === 1 ? "Budgie: " + items[0].what + (items[0].hold && items[0].due ? " by " + exDate_(items[0].due, r.easy) : "")
    : hold ? "Budgie: " + items.length + " things to do, starting with " + hold.toName + " by " + exDate_(hold.due, r.easy) : "Budgie: " + items.length + " new things to do";
  return {
    subject: subject,
    preheader: items[0].why || items[0].what,
    hello: "Hi " + r.name + ",",
    intro: items.length === 1 ? "There's something new for you to do." : "There are " + items.length + " new things for you to do.",
    sections: [{title: "Things to do", rows: items.map(function (x) { return {label: x.what, value: x.hold && x.due ? "by " + exDate_(x.due, r.easy) : "", sub: x.why || "", bad: x.type === "warn"}; }),
      // (as Home and the Sunday email say it: without a bank reading the accounts, the moves are ticked in Budgie)
      note: exThingsNote_(items, banked, onHome, 0, true)}],
    why: "You get this when Budgie has something new for you to do. Turn these off in Budgie's settings, under Emails."
  };
}
function exSendPots_(today) {
  CACHE_ = {};
  if (exLayoutStop_("move reminder")) return [];
  var list = exPotRecipients_(), props = PropertiesService.getScriptProperties(), sent = [];
  if (!list.length) return sent;
  var snap = snapshot_();
  var all = props.getProperties();
  list.forEach(function (r) {
    try {
      var view = exViewOf_(r.id, today, snap), items = exTodoItems_(view, r.id, today);
      // something no longer in To do (done, or no longer needed) is forgotten, so when it's asked for again, next month's
      // move to the bills pot for the same amount say, it's new again and sent (each key is a move between two accounts,
      // with no date in it)
      var now = {}; items.forEach(function (x) { now["TODO_SENT_" + r.id + "_" + exKeyHash_(x.sendKey)] = true; if (x.hold) now["POT_SENT_" + r.id + "_" + x.key] = true; });
      // (only this person's: the rest of the name is a key's hash, or an older heads-up's To do key)
      var mine = function (k) { var t = "TODO_SENT_" + r.id + "_", o = "POT_SENT_" + r.id + "_"; return (k.indexOf(t) === 0 && /^[0-9a-z]+_\d+$/.test(k.slice(t.length))) || (k.indexOf(o) === 0 && /^[a-z]+:/.test(k.slice(o.length))); };
      Object.keys(all).forEach(function (k) { if (mine(k) && !now[k]) { props.deleteProperty(k); delete all[k]; } });
      // (a pot heads-up sent before To do emails came in counts as sent)
      var fresh = items.filter(function (x) { return props.getProperty("TODO_SENT_" + r.id + "_" + exKeyHash_(x.sendKey)) !== String(x.amount) && !(x.hold && props.getProperty("POT_SENT_" + r.id + "_" + x.key) === String(x.amount)); });
      if (!fresh.length) return;
      exSend_(r, exTodoModel_(r, fresh, exBankedFor_(view, r.id, today), items.filter(function (x) { return x.type === "move"; }).length));
      fresh.forEach(function (x) { props.setProperty("TODO_SENT_" + r.id + "_" + exKeyHash_(x.sendKey), String(x.amount)); });
      sent.push(r.id); Logger.log("To do email sent to " + r.name + ".");
    } catch (e) { Logger.log("Couldn't send " + r.name + "'s To do email: " + (e && e.message || e)); }
  });
  return sent;
}
/** Writes the To do email for one person to the log, without sending it or marking anything sent. */
function previewTodoEmail(personId, date) {
  CACHE_ = {};
  var r = exPerson_(personId || "ethan"), today = date || exTodayIso_(), view = exViewOf_(r.id, today), items = exTodoItems_(view, r.id, today);
  if (!items.length) { Logger.log("Nothing in " + r.name + "'s To do."); return null; }
  var m = exTodoModel_(r, items, exBankedFor_(view, r.id, today)); Logger.log("Subject: " + m.subject); Logger.log(exText_(m));
  return {subject: m.subject, html: exHtml_(m, exColour_(r.colour, r.id)), text: exText_(m)};
}
/** The To do email: anything new in To do, every morning. Runs daily once installExtras has been run. */
function sendPotReminders() { return exSendPots_(exTodayIso_()); }

// ---------- 2. weekly backup ----------
// who else can open a folder: "" if nobody, else a short description (anyone with the link, or their addresses)
// The folder's owner and the account this script runs as don't count: often they're the same person's two Google
// accounts (a folder in one, shared with the other so the backup can be written there).
function exSharedWith_(f) {
  var mine = {}, out = [];
  try { if (f.getOwner && f.getOwner()) mine[String(f.getOwner().getEmail() || "").toLowerCase()] = true; } catch (e) {}
  try { mine[String(Session.getEffectiveUser().getEmail() || "").toLowerCase()] = true; } catch (e) {}
  try { if (f.getSharingAccess && typeof DriveApp.Access !== "undefined" && f.getSharingAccess() !== DriveApp.Access.PRIVATE) out.push("anyone with the link"); } catch (e) {}
  ["getEditors", "getViewers"].forEach(function (m) {
    try { (f[m] ? f[m]() : []).forEach(function (u) { var e = String(u && u.getEmail ? u.getEmail() : u || "").toLowerCase(); if (e && !mine[e] && out.indexOf(e) < 0) out.push(e); }); } catch (e) {}
  });
  return out.join(", ");
}
// a copy of every tab's values, taken under the script lock (one coherent moment: no phone or bank write half in it), made
// into a new standalone spreadsheet called name in folder. Returns its file.
function exCopyTo_(name, folder) {
  // Capture one coherent data state under the same lock as bank imports and phone
  // writes. Release it before creating Drive files or applying retention.
  var lock=LockService.getScriptLock(), snapshot, sourceZone;
  lock.waitLock(25000);
  try { var source=ss_();sourceZone=source.getSpreadsheetTimeZone()||"Europe/London";snapshot=source.getSheets().map(function(sh){return {name:sh.getName(),values:sh.getDataRange().getValues()};}); }
  finally { lock.releaseLock(); }
  var dest = SpreadsheetApp.create(name), blank = dest.getSheets()[0];
  dest.setSpreadsheetTimeZone(sourceZone);
  if (blank) blank.setName("_budgie_blank_" + Date.now());
  snapshot.forEach(function (sh, i) {
    var vals = sh.values, to = dest.insertSheet(sh.name, i);
    // values only, and text that would read as a formula stays text
    if (vals.length && vals[0].length) to.getRange(1, 1, vals.length, vals[0].length).setValues(vals.map(function (r) { return r.map(function (v) { return typeof cell_ === "function" ? cell_(v) : v; }); }));
  });
  if (blank && dest.getSheets().length > 1) dest.deleteSheet(blank);
  var copy = DriveApp.getFileById(dest.getId());
  copy.moveTo(folder);
  return copy;
}
/** Copies every tab's values into a new spreadsheet in the backup folder and keeps the newest 8 backups there.
    It's a new standalone spreadsheet, not a copy of this file, so the script and its properties (the keys) never go
    with it. Other files are never touched. */
function backupNow() {
  var backupProps=PropertiesService.getScriptProperties();
  backupProps.setProperty("BACKUP_LAST_ATTEMPT",String(Date.now()));
  var failed=function(reason){backupProps.setProperty("BACKUP_LAST_ERROR",reason);return null;};
  var id = backupProps.getProperty("BACKUP_FOLDER_ID"), folder;
  if (!id) { Logger.log("No backup made: add Script Property BACKUP_FOLDER_ID (Project Settings > Script Properties) with the backup folder's id."); return failed("Backup folder is not configured"); }
  try { folder = DriveApp.getFolderById(String(id).trim()); folder.getName(); }
  catch (e) { Logger.log("No backup made: can't open the backup folder " + id + ". Check it's shared with this account as an editor. (" + (e && e.message || e) + ")"); return failed("Backup folder could not be opened"); }
  // a backup is the whole sheet, both of your money in full, so it only goes in a folder nobody else can open
  var shared = exSharedWith_(folder);
  if (shared) { Logger.log("No backup made: the backup folder is shared (" + shared + "). A backup holds everything in the sheet, both of yours, so use a folder only you can open (or stop sharing this one)."); return failed("Backup folder has shared access; use a private folder"); }
  var name = EXTRAS_BACKUP_NAME + exTodayIso_(), copy;
  try {
    copy = exCopyTo_(name, folder);
  }
  catch (e) { Logger.log("No backup made: copying the sheet failed. (" + (e && e.message || e) + ")"); return failed("Copying the data failed"); }
  // only our own backups: a Google Sheet named "Budgie data backup YYYY-MM-DD", newest first
  var mine = [], it = folder.getFiles(), re = /^Budgie data backup \d{4}-\d{2}-\d{2}$/;
  while (it.hasNext()) {
    var f = it.next();
    if (!re.test(f.getName()) || f.getMimeType() !== "application/vnd.google-apps.spreadsheet") continue;
    mine.push({f: f, name: f.getName(), at: +f.getDateCreated() || 0, isNew: f.getId() === copy.getId()});
  }
  mine.sort(function (a, b) { return a.isNew !== b.isNew ? (a.isNew ? -1 : 1) : a.name !== b.name ? (a.name < b.name ? 1 : -1) : b.at - a.at; });
  var gone = 0;
  mine.slice(EXTRAS_KEEP_BACKUPS).forEach(function (x) { try { x.f.setTrashed(true); gone++; } catch (e) { Logger.log("Couldn't remove old backup " + x.name + ": " + (e && e.message || e)); } });
  Logger.log("Backup made: " + name + "." + (gone ? " Moved " + exPlural_(gone, "older backup") + " to the bin." : "") + " Keeping the newest " + EXTRAS_KEEP_BACKUPS + ".");
  PropertiesService.getScriptProperties().setProperty("BACKUP_LAST_OK", String(Date.now()));
  backupProps.setProperty("BACKUP_LAST_ERROR", "");
  return name;
}

// Putting a weekly backup back (run it from the editor: restoreBackup("Budgie data backup 2026-12-20"); with no name it
// lists the backups in the folder and changes nothing). It's for when the sheet itself went wrong (rows or a tab deleted,
// a bad paste) and Version history can't help.
//   1. A copy of the sheet as it is now is kept first, "Budgie data before restore <date and time>", in the backup folder
//      (never put in the bin with the weekly ones), so the restore can be undone the same way and nothing typed since
//      the backup is gone for good.
//   2. Each of Budgie's tabs in the backup goes back as it was then: its headings (your own columns too) and its rows.
//      A heading Budgie has added since is put back at the end, blank. A tab Budgie has added since is left as it is.
//      Everything is written under the lock, so no phone or bank read lands half way through.
//   3. Every row is dated now, so a phone's change made offline before the restore only writes what it changed; every
//      phone fetches everything once on its next sync (and drops what the backup doesn't have); and the bank feed reads
//      its last 89 days again, which brings back the bank's payments since the backup (guessed into budgets again).
// What it can't bring back: payments typed in by hand, and your filing of bank payments, since the backup. They're in
// the "before restore" copy. A bank payment from more than 89 days ago that came in after the backup can't be read again.
function restoreBackup(name) {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty("BACKUP_FOLDER_ID"), folder, q = function (x) { return "\u201c" + x + "\u201d"; };
  if (!id) { Logger.log("Nothing restored: there's no backup folder (Script Property BACKUP_FOLDER_ID)."); return null; }
  try { folder = DriveApp.getFolderById(String(id).trim()); folder.getName(); } catch (e) { Logger.log("Nothing restored: can't open the backup folder."); return null; }
  if (exSharedWith_(folder)) { Logger.log("Nothing restored: the backup folder is shared, and a copy of the sheet as it is now would go there first. Use a folder only you can open."); return null; }
  var all = [], it = folder.getFiles();
  while (it.hasNext()) { var f = it.next(); if (/^Budgie data (backup \d{4}-\d{2}-\d{2}|before restore .+)$/.test(f.getName()) && f.getMimeType() === "application/vnd.google-apps.spreadsheet" && !(f.isTrashed && f.isTrashed())) all.push(f); }
  // (newest first; two made the same day, one by hand, are told apart by when they were made)
  all.sort(function (a, b) { return a.getName() !== b.getName() ? (a.getName() < b.getName() ? 1 : -1) : (+b.getDateCreated() || 0) - (+a.getDateCreated() || 0); });
  var file = all.filter(function (f) { return f.getName() === String(name || ""); })[0];
  if (!file) { Logger.log((name ? "Nothing restored: there's no backup called " + q(name) + ". " : "Nothing restored: say which backup, e.g. restoreBackup(" + q(all.length ? all[0].getName() : EXTRAS_BACKUP_NAME + "2026-12-20") + "). ") + (all.length ? "In the folder: " + all.map(function (f) { return f.getName(); }).join(", ") + "." : "The folder has no backups yet.")); return null; }
  var tabs = {}; SpreadsheetApp.openById(file.getId()).getSheets().forEach(function (sh) { tabs[sh.getName()] = sh.getDataRange().getValues(); });
  // (a backup missing a column Budgie can't do without, an id or an amount, isn't put back: it would lose money)
  var bad = [];
  Object.keys(SCHEMA).forEach(function (t) { var v = tabs[t]; if (!v || t === "meta") return; var head = (v[0] || []).map(String); (SHEET_CORE_[t] || []).forEach(function (c) { if (head.indexOf(c) < 0) bad.push("the " + t + " tab has no " + q(c) + " heading"); }); });
  if (!tabs.transactions || !tabs.accounts || !tabs.people) bad.push("it has no " + ["transactions", "accounts", "people"].filter(function (t) { return !tabs[t]; }).join(" or ") + " tab");
  if (bad.length) { Logger.log("Nothing restored: " + q(name) + " can't be put back as it is, because " + bad.join(", and ") + "."); return null; }
  var stamp = Utilities.formatDate(new Date(), tz_(), "yyyy-MM-dd HHmm"), kept = "Budgie data before restore " + stamp;
  try { exCopyTo_(kept, folder); } catch (e) { Logger.log("Nothing restored: the copy of the sheet as it is now couldn't be made first. (" + (e && e.message || e) + ")"); return null; }
  var lock = LockService.getScriptLock(), now = Date.now(), counts = {}, skipped = [];
  lock.waitLock(25000);
  try {
    var ss = ss_();
    Object.keys(SCHEMA).forEach(function (t) {
      if (t === "meta") return;
      var v = tabs[t]; if (!v) { skipped.push(t); return; }
      var head = (v[0] || []).map(function (h) { return String(h === undefined || h === null ? "" : h); }), cols = SCHEMA[t].concat(COMMON);
      cols.forEach(function (c) { if (head.indexOf(c) < 0) head.push(c); });
      var ui = head.indexOf("updated"), ii = head.indexOf("id");
      var rows = v.slice(1).filter(function (r) { return r.some(function (x) { return x !== "" && x !== null && x !== undefined; }); }).map(function (r) {
        var line = head.map(function (h, i) { var x = r[i]; return x === undefined || x === null ? "" : typeof x === "string" ? cell_(x) : x; });
        if (ii >= 0 && line[ii] !== "") line[ui] = now;
        return line;
      });
      var sh = ss.getSheetByName(t) || ss.insertSheet(t);
      sh.clear();
      sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight("bold").setBackground("#E3ECF5"); sh.setFrozenRows(1);
      if (rows.length) sh.getRange(2, 1, rows.length, head.length).setValues(rows);
      counts[t] = rows.length;
    });
    SpreadsheetApp.flush();
    // every phone fetches everything once, and drops what isn't in the sheet now
    props.setProperty("HIDDEN_ROWS_DROPPED", String(now)); props.deleteProperty("ROW_COUNTS");
    // the bank feed reads its last 89 days again, and saves what it reads even if it read the same an hour ago
    var people = []; try { people = readTable_("people").rows.map(function (r) { return String(r.id); }); } catch (e) {}
    CACHE_ = {};
    if (typeof bankStatus_ === "function") people.forEach(function (p) { var st = bankStatus_(p); if (!st || !st.provider) return; st.wideNext = true; delete st.applied; bankSaveStatus_(p, st); });
  } finally { lock.releaseLock(); }
  var made = String(name).replace(/^Budgie data backup /, ""), total = Object.keys(counts).reduce(function (n, t) { return n + counts[t]; }, 0);
  Logger.log("Restored " + q(name) + ": " + total + " rows across " + Object.keys(counts).length + " tabs. The sheet as it was just before is kept as " + q(kept) + " in the backup folder. " +
    "Each phone fetches everything again on its next sync. The bank feed reads your last 89 days again on its next read, which brings back the bank's payments since " + made + ". " +
    "Anything typed in by hand since then, and how you filed bank payments since then, is in " + q(kept) + "." + (skipped.length ? " Left as they are (Budgie added them after this backup): " + skipped.join(", ") + "." : ""));
  return {restored: String(name), kept: kept, rows: counts, skipped: skipped};
}

// ---------- 3. tax-year round-up ----------
// pick the first field that's there, so this works with whatever names Budgie.yearReview uses
function exPick_(o, names) { if (!o || typeof o !== "object") return undefined; for (var i = 0; i < names.length; i++) if (o[names[i]] !== undefined && o[names[i]] !== null && o[names[i]] !== "") return o[names[i]]; return undefined; }
function exNum_(v) { if (v && typeof v === "object") v = exPick_(v, ["amount", "total", "value", "spent"]); return v === undefined || v === "" || isNaN(+v) ? undefined : +v; }

// worked out here from the engine; used for anything Budgie.yearReview doesn't give (or when it isn't there yet)
function exReviewBase_(db, p, tys, today) {
  var endEx = exYearShift_(tys, 1), end = Budgie.addDays(endEx, -1), from = tys > Budgie.startOf(db, p) ? tys : Budgie.startOf(db, p);
  var last = today && today <= end ? today : end, out = {from: from, to: last};
  var moneyIn = 0;
  db.income.forEach(function (i) { if (i.person === p) Budgie.occurrences(db, i, from, Budgie.addDays(last, 1)).forEach(function (o) { moneyIn += +o.amount || 0; }); });
  out.moneyIn = Budgie.round(moneyIn);
  var saved = 0;
  if (from <= last) Budgie.periods(db, p, from, Budgie.addDays(last, 1)).forEach(function (per) {
    if (per.start < from || per.start > last) return;
    // saved as the Money tab and Budgie.yearReview count it: money put by for a yearly bill is bills money, and a top-up
    // of the pot that covers going over is saving
    Budgie.planFor(db, p, per).lines.forEach(function (l) { if ((l.kind === "save" && !l.setAside) || l.kind === "topup") saved += +l.amount || 0; });
  });
  out.saved = Budgie.round(saved);
  // spending by budget, by month and by day (their share)
  var byBudget = {}, byMonth = {}, byDay = {};
  db.transactions.forEach(function (x) {
    if (x.date < from || x.date > last) return;
    var s = Budgie.myShare(db, p, x); if (!(s > 0.004)) return;
    var b = db.byId[x.budget], name = exName_(b && b.name ? b.name : "Other");
    byBudget[name] = (byBudget[name] || 0) + s; byMonth[x.date.slice(0, 7)] = (byMonth[x.date.slice(0, 7)] || 0) + s; byDay[x.date] = true;
  });
  out.topBudgets = Object.keys(byBudget).map(function (k) { return {name: k, spent: Budgie.round(byBudget[k])}; }).sort(function (a, b) { return b.spent - a.spent; }).slice(0, 3);
  var bm = Object.keys(byMonth).sort(function (a, b) { return byMonth[b] - byMonth[a]; })[0];
  out.biggestMonth = bm ? {month: bm, spent: Budgie.round(byMonth[bm])} : null;
  var days = from <= last ? Budgie.diff(from, last) + 1 : 0;
  out.noSpendDays = Math.max(0, days - Object.keys(byDay).length); out.days = days;
  out.lisa = db.accounts.filter(function (a) { return a.owner === p && /lisa/.test(String(a.kind)); }).map(function (a) {
    var L = Budgie.lisa(db, a.id, last); return {name: a.name, paid: L.paidThisYear, bonus: L.expectedBonusTotal !== undefined ? L.bonusThisYear + L.expectedBonusTotal : L.bonusThisYear};
  });
  // goals from the start of the year (or the day Budgie started, with that day's balances) to its end
  var start = {}; Budgie.goals(db, p, from > tys ? from : Budgie.addDays(tys, -1)).forEach(function (g) { start[g.id] = g.saved; });
  out.goals = Budgie.goals(db, p, last).map(function (g) { var s0 = start[g.id] !== undefined ? start[g.id] : 0; return {name: g.name, from: s0, to: g.saved, moved: Budgie.round(g.saved - s0), target: g.target, pct: g.pct}; });
  return out;
}
function exReviewData_(db, p, tys, today) {
  var base = exReviewBase_(db, p, tys, today), yr = null;
  if (typeof Budgie.yearReview === "function") { try { yr = Budgie.yearReview(db, p, tys); } catch (e) { Logger.log("Budgie.yearReview failed, using the basic round-up: " + (e && e.message || e)); } }
  if (!yr) return base;
  var r = {from: base.from, to: base.to, days: base.days};
  var v = exNum_(exPick_(yr, ["moneyIn", "in", "income", "totalIn"])); r.moneyIn = v !== undefined ? v : base.moneyIn;
  v = exNum_(exPick_(yr, ["saved", "save", "savings", "totalSaved"])); r.saved = v !== undefined ? v : base.saved;
  v = exNum_(exPick_(yr, ["savedPct", "savePct", "pctSaved", "savingRate", "saveRate", "savedPercent"])); if (v !== undefined) r.savedPct = v;
  // the engine's spending by budget ("spent") nets off refunds
  var tb = exPick_(yr, ["topBudgets", "top", "budgets", "categories", "spent"]);
  r.topBudgets = Array.isArray(tb) && tb.length ? tb.slice(0, 3).map(function (b) { return {name: exName_(exPick_(b, ["name", "budget", "label"]) || ""), spent: exNum_(exPick_(b, ["spent", "amount", "total"])) || 0}; }) : base.topBudgets;
  var bm = exPick_(yr, ["biggestMonth", "topMonth", "bigMonth"]);
  r.biggestMonth = bm && typeof bm === "object" ? {month: String(exPick_(bm, ["month", "key", "ym", "start"]) || ""), label: exPick_(bm, ["name", "label"]), spent: exNum_(exPick_(bm, ["spent", "amount", "total"])) || 0} : base.biggestMonth;
  var ns = exPick_(yr, ["noSpendDays", "noSpend", "zeroDays"]); r.noSpendDays = Array.isArray(ns) ? ns.length : exNum_(ns) !== undefined ? exNum_(ns) : base.noSpendDays;
  var ls = exPick_(yr, ["lisa"]);
  if (!base.lisa.length) r.lisa = [];   // no Lifetime ISA, nothing to say about one
  else if (ls && typeof ls === "object") { var arr = Array.isArray(ls) ? ls : [ls]; r.lisa = arr.map(function (x, i) { var bb = base.lisa[i] || {}; var paid = exNum_(exPick_(x, ["paidIn", "paid", "paidThisYear", "in"])), bonus = exNum_(exPick_(x, ["bonus", "expectedBonus", "bonusThisYear"])); return {name: exPick_(x, ["name"]) || bb.name || "Lifetime ISA", paid: paid !== undefined ? paid : bb.paid || 0, bonus: bonus !== undefined ? bonus : bb.bonus || 0}; }); }
  else r.lisa = base.lisa;
  var gs = exPick_(yr, ["goals", "goalsMoved"]);
  r.goals = Array.isArray(gs) ? gs.map(function (g) { var to = exNum_(exPick_(g, ["to", "end", "saved", "now"])), fr = exNum_(exPick_(g, ["from", "start", "before"])), mv = exNum_(exPick_(g, ["moved", "change", "delta", "added"])); if (mv === undefined && to !== undefined && fr !== undefined) mv = Budgie.round(to - fr); return {name: exPick_(g, ["name"]) || "", from: fr, to: to, moved: mv || 0, target: exNum_(exPick_(g, ["target"])), pct: exNum_(exPick_(g, ["pct"]))}; }) : base.goals;
  return r;
}
function exReviewModel_(db, p, tys, today, soFar, easy) {
  var me = Budgie.person(db, p), d = exReviewData_(db, p, tys, today), sections = [];
  // ("2026/27" is shorthand: Easy read says which April to which April)
  var label = easy ? "tax year, April " + tys.slice(0, 4) + " to April " + (+tys.slice(0, 4) + 1) + "," : exTaxYearLabel_(tys), nd = function (x) { return exDate_(x, easy); };
  var pct = d.savedPct !== undefined ? Math.round(d.savedPct) : d.moneyIn > 0 ? Math.round(d.saved / d.moneyIn * 100) : 0;
  if (d.topBudgets.length) sections.push({title: "Where most of it went", rows: d.topBudgets.map(function (b) { return {label: b.name, value: exMoney_(b.spent)}; })});
  (d.lisa || []).forEach(function (l) { sections.push({title: l.name || "Lifetime ISA", rows: [{label: "You paid in", value: exMoney_(l.paid)}, {label: "Government bonus", value: exMoney_(l.bonus)}], note: l.paid > 0.004 ? "That's " + exMoney_(Budgie.round(l.paid + l.bonus)) + " towards your first home." : ""}); });
  if (d.goals.length) sections.push({title: "Goals", rows: d.goals.map(function (g) { return {label: g.name, sub: g.to !== undefined ? "Now " + exMoney_(g.to) + (g.target ? " of " + exMoney_(g.target) : "") : "", value: g.moved > 0.004 ? "up " + exMoney_(g.moved) : g.moved < -0.004 ? "down " + exMoney_(-g.moved) : "no change"}; })});
  var more = [];
  if (d.biggestMonth && d.biggestMonth.spent > 0) more.push({label: "Biggest month", sub: "Your busiest month for spending", value: (/^\d{4}-\d{2}/.test(d.biggestMonth.month) ? exMonthName_(d.biggestMonth.month) : d.biggestMonth.label || d.biggestMonth.month) + ", " + exMoney_(d.biggestMonth.spent)});
  more.push({label: "No-spend days", sub: "Days you didn't spend anything", value: String(d.noSpendDays)});
  sections.push({title: "And also", rows: more});
  var title = "Your " + label + " in money" + (soFar ? " so far" : "");
  return {
    subject: title, preheader: exMoney_(d.moneyIn) + " came in and you saved " + exMoney_(d.saved) + ".",
    hello: "Hi " + me.name + ",",
    intro: soFar ? "Here's your tax year so far, from " + nd(d.from) + "." : "The tax year ended on 5 April. Here's how your " + label.replace(/,$/, "") + " went" + (d.from > tys ? ", from when you started Budgie on " + nd(d.from) : "") + ".",
    hero: {label: "Money in", value: exMoney_(d.moneyIn), note: "You saved " + exMoney_(d.saved) + (d.moneyIn > 0 ? ", " + pct + "% of what came in" : "")},
    sections: sections,
    why: "You get this once a year, and the Sunday email every week, because you turned on the Sunday email in Budgie. You can turn it off there in Settings."
  };
}
// on or just after 6 April: last tax year's round-up, once per person per tax year
function exYearReviewCheck_(today) {
  var tys = exTaxYearStart_(today), sent = [];
  if (Budgie.diff(tys, today) >= EXTRAS_REVIEW_DAYS) return sent;
  var done = exTaxYearStart_(Budgie.addDays(tys, -1)), year = done.slice(0, 4);
  CACHE_ = {};
  if (exLayoutStop_("tax-year round-up")) return sent;
  var list = exRecipients_(), props = PropertiesService.getScriptProperties(), snap = null;
  list.forEach(function (r) {
    var k = "YEAR_REVIEW_" + r.id; if (+(props.getProperty(k) || 0) >= +year) return;
    try {
      snap = snap || snapshot_();
      var db = exViewOf_(r.id, today, snap);
      // a tax year that ended before this person started using Budgie has nothing to show
      if (Budgie.startOf(db, r.id) >= tys) { props.setProperty(k, year); return; }
      exSend_(r, exReviewModel_(db, r.id, done, today, false, r.easy));
      props.setProperty(k, year); sent.push(r.id);
      Logger.log(exTaxYearLabel_(done) + " round-up sent to " + r.name + ".");
    } catch (e) { Logger.log("Couldn't send " + r.name + "'s round-up: " + (e && e.message || e)); }
  });
  return sent;
}
/** Daily: sends the tax-year round-up on or just after 6 April (once per person per tax year). */
function yearReviewCheck() { return exYearReviewCheck_(exTodayIso_()); }
/** Writes the tax-year round-up for one person to the log, without sending it. It shows the last tax year,
    or this tax year so far if Budgie wasn't running last year. */
function previewYearReview(personId, date) {
  CACHE_ = {};
  var r = exPerson_(personId || "ethan"), today = date || exTodayIso_(), db = exViewOf_(r.id, today);
  var tys = exTaxYearStart_(Budgie.addDays(exTaxYearStart_(today), -1)), soFar = false;
  if (Budgie.startOf(db, r.id) >= exYearShift_(tys, 1)) { tys = exTaxYearStart_(today); soFar = true; }
  var m = exReviewModel_(db, r.id, tys, today, soFar, r.easy), html = exHtml_(m, exColour_(r.colour, r.id));
  Logger.log("Subject: " + m.subject); Logger.log(exText_(m)); Logger.log(html);
  return {subject: m.subject, html: html, text: exText_(m)};
}
