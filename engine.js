/* Budgie engine: works everything out from the rules in the Budgie data sheet.
   The same file runs in the phone app and in Apps Script, so they always agree.
   Dates are "YYYY-MM-DD" strings. Money is pounds (numbers). No side effects. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Budgie = factory();
})(this, function () {
  "use strict";
  var VERSION = "2.7.0";

  // ---------- dates ----------
  function D(s) { var p = String(s).split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function S(d) { return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function isIso(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")); }
  function addDays(s, n) { var d = D(s); d.setUTCDate(d.getUTCDate() + n); return S(d); }
  function ymd(y, m, d) { return S(new Date(Date.UTC(y, m, d))); }       // m is 0-based and may overflow
  function daysIn(y, m) { return new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); }
  function dow(s) { return D(s).getUTCDay(); }                              // 0 Sunday
  function diff(a, b) { return Math.round((D(b) - D(a)) / 86400000); }      // b - a in days
  function minS(a, b) { return a < b ? a : b; }
  function maxS(a, b) { return a > b ? a : b; }
  var MON = {jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11};
  var WD = {sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6};
  function parseDate(x) {
    if (x === null || x === undefined || x === "") return "";
    if (x instanceof Date) return S(new Date(Date.UTC(x.getFullYear(), x.getMonth(), x.getDate())));
    var s = String(x).trim();
    // a day that isn't in its month (31/02/2027, or 2027-02-30 typed into the sheet) isn't a date
    var ok = function (y, mo, d) { return mo >= 0 && mo < 12 && d >= 1 && d <= daysIn(y, mo) ? ymd(y, mo, d) : ""; };
    if (isIso(s)) return ok(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
    var m = s.match(/^(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})$/); if (m) return ok(+m[3], +m[2] - 1, +m[1]);
    m = s.match(/^(?:[a-z]+,?\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*\.?\s+(\d{4})$/i); if (m && MON[m[2].toLowerCase()] !== undefined) return ok(+m[3], MON[m[2].toLowerCase()], +m[1]);
    return "";
  }

  // ---------- UK (England and Wales) bank holidays ----------
  var bhCache = {};
  function easter(y) {
    var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
      g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
      l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
    return ymd(y, mo - 1, da);
  }
  function nthWeekday(y, m, wd, n) { // n = 1..5, or -1 for last
    if (n > 0) { var first = ymd(y, m, 1), off = (wd - dow(first) + 7) % 7; var d = 1 + off + (n - 1) * 7; return d <= daysIn(y, m) ? ymd(y, m, d) : ""; }
    var last = ymd(y, m, daysIn(y, m)); return addDays(last, -((dow(last) - wd + 7) % 7));
  }
  function bankHolidays(y) {
    if (bhCache[y]) return bhCache[y];
    var set = {}, add = function (s) { set[s] = true; };
    var ny = ymd(y, 0, 1); add(dow(ny) === 6 ? addDays(ny, 2) : dow(ny) === 0 ? addDays(ny, 1) : ny);
    var e = easter(y); add(addDays(e, -2)); add(addDays(e, 1));
    add(nthWeekday(y, 4, 1, 1)); add(nthWeekday(y, 4, 1, -1)); add(nthWeekday(y, 7, 1, -1));
    var xm = ymd(y, 11, 25), bx = ymd(y, 11, 26), wx = dow(xm);
    if (wx === 6) { add(ymd(y, 11, 27)); add(ymd(y, 11, 28)); }
    else if (wx === 0) { add(bx); add(ymd(y, 11, 27)); }
    else if (wx === 5) { add(xm); add(ymd(y, 11, 28)); }
    else { add(xm); add(bx); }
    bhCache[y] = set; return set;
  }
  function isWorkingDay(s) { var w = dow(s); return w !== 0 && w !== 6 && !bankHolidays(+s.slice(0, 4))[s]; }
  function shiftDay(s, how) {
    how = String(how || "").toLowerCase();
    if (!how || isWorkingDay(s)) return s;
    var step = /prev|before|earlier/.test(how) ? -1 : /next|after|later/.test(how) ? 1 : 0;
    if (!step) return s;
    var d = s; while (!isWorkingDay(d)) d = addDays(d, step); return d;
  }

  // ---------- schedules ----------
  // "15", "last", "last working day", "last friday", "1st monday", "first working day"
  function dayInMonth(y, m, on, fallbackDay) {
    var t = String(on === undefined || on === null || on === "" ? fallbackDay : on).toLowerCase().trim();
    var n = parseInt(t, 10), dim = daysIn(y, m);
    if (/^\d+(st|nd|rd|th)?$/.test(t)) return ymd(y, m, Math.min(n, dim));
    if (t === "last" || t === "last day") return ymd(y, m, dim);
    if (/last working/.test(t)) { var d = ymd(y, m, dim); while (!isWorkingDay(d)) d = addDays(d, -1); return d; }
    if (/first working/.test(t)) { var f = ymd(y, m, 1); while (!isWorkingDay(f)) f = addDays(f, 1); return f; }
    var mm = t.match(/^(last|first|1st|second|2nd|third|3rd|fourth|4th)\s+([a-z]{3})/);
    if (mm && WD[mm[2]] !== undefined) {
      var k = {last: -1, first: 1, "1st": 1, second: 2, "2nd": 2, third: 3, "3rd": 3, fourth: 4, "4th": 4}[mm[1]];
      return nthWeekday(y, m, WD[mm[2]], k);
    }
    return ymd(y, m, Math.min(isNaN(n) ? 1 : n, dim));
  }
  // raw dates an item is scheduled on, in [from, to)
  // withDay: [[date, the day it was scheduled for before a weekend or bank holiday moved it], ...]
  function scheduleDates(it, from, to, withDay) {
    var out = [], unit = String(it.unit || "month").toLowerCase(), every = Math.max(1, +it.every || 1);
    var start = it.start || from, end = it.end || "";
    var stop = end ? minS(addDays(end, 1), to) : to;
    var push = function (d) { if (d && d >= from && d < stop && d >= start && out.indexOf(d) < 0) out.push(d); };
    if (unit === "once") push(start);
    else if (unit === "dates") String(it.dates || "").split(/[,;\n]+/).map(parseDate).filter(Boolean).forEach(push);
    else if (unit === "day" || unit === "days") { var k0 = Math.max(0, Math.floor(diff(start, from) / every)); for (var d = addDays(start, k0 * every); d < stop; d = addDays(d, every)) push(d); }
    else if (unit === "week" || unit === "weeks") {
      var step = 7 * every, k = Math.max(0, Math.floor(diff(start, from) / step));
      for (var w = addDays(start, k * step); w < stop; w = addDays(w, step)) push(w);
    } else if (unit === "year" || unit === "years") {
      var sy = +start.slice(0, 4), smo = +start.slice(5, 7) - 1;
      for (var y = Math.max(sy, +from.slice(0, 4) - 1); y <= +to.slice(0, 4); y++) if ((y - sy) % every === 0) push(dayInMonth(y, smo, it.on, +start.slice(8, 10)));
    } else { // month
      var y0 = +start.slice(0, 4), m0 = +start.slice(5, 7) - 1, fy = +from.slice(0, 4), fm = +from.slice(5, 7) - 1;
      var idx = Math.max(0, (fy - y0) * 12 + (fm - m0) - 1), limit = (+to.slice(0, 4) - y0) * 12 + (+to.slice(5, 7) - 1 - m0) + 1;
      idx = idx - (idx % every);
      for (; idx <= limit; idx += every) { var yy = y0 + Math.floor((m0 + idx) / 12), mo = (m0 + idx) % 12; push(dayInMonth(yy, mo, it.on, +start.slice(8, 10))); }
    }
    // two dates that shift onto the same working day are still two payments
    if (withDay) return out.sort().map(function (d) { return [shiftDay(d, it.shift), d]; }).sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1; });
    return out.sort().map(function (d) { return shiftDay(d, it.shift); }).sort();
  }
  // the amount an item has on a date, using dated changes from the amounts table
  function amountAt(db, it, date) {
    var best = null;
    (db.byItem.amounts[it.id] || []).forEach(function (a) { if (a.start && a.start <= date && (!best || a.start >= best.start)) best = a; });
    var base = best ? best.amount : (+it.amount || 0), anchor = best ? best.start : it.start;
    return /^(day|days)$/.test(it.unit) && +it.dailyIncrease > 0 && isIso(anchor) ? round(base + Math.max(0, diff(anchor, date)) * it.dailyIncrease) : base;
  }
  // occurrences with exceptions applied: [{key, item, orig, date, amount, changed}]
  function occurrences(db, it, from, to) { return it.id ? memo(db, "occ|" + it.id + "|" + from + "|" + to, function () { return occ0(db, it, from, to); }) : occ0(db, it, from, to); }
  // (all: the ones skipped too, marked skipped, for the Payments out list)
  function occurrencesAll(db, it, from, to) { return it.id ? memo(db, "occa|" + it.id + "|" + from + "|" + to, function () { return occ0(db, it, from, to, true); }) : occ0(db, it, from, to, true); }
  // Assign observed saving moves one for one, even when two rules share an amount and destination.
  function savingMove(db, item, occurrence) {
    var from = item.account || mainOf(db, item.person), to = item.toAccount, date = occurrence.date, amount = occurrence.amount;
    var matches = memo(db, "savingmove|" + item.person + "|" + date + "|" + from + "|" + to + "|" + amount, function () {
      var candidates = [];
      db.bills.forEach(function (b) {
        if (b.person !== item.person || (b.account || mainOf(db, b.person)) !== from || b.toAccount !== to) return;
        scheduleDates(b, addDays(date, -45), addDays(date, 46), true).forEach(function (pair) {
          var day = pair[0], value = amountAt(db, b, day), skipped = false;
          (db.byItem.exceptions[b.id] || []).forEach(function (x) { if (x.date !== pair[0]) return; if (x.action === "skip") skipped = true; if (x.action === "move" && x.newDate) day = x.newDate; if ((x.action === "amount" || x.action === "actual") && x.amount !== "") value = +x.amount; });
          if (!skipped && day === date && Math.abs(value - amount) < 0.005) candidates.push(b.id + "@" + pair[0]);
        });
      });
      candidates.sort();
      var moves = db.moves.filter(function (m) { return !m.dup && m.person === item.person && m.from === from && m.to === to && m.date === date && Math.abs((+m.amount || 0) - amount) < 0.005; }).sort(function (a, b) { return String(a.id).localeCompare(String(b.id)); }), assigned = dict();
      candidates.forEach(function (key, i) { if (moves[i]) assigned[key] = moves[i]; });
      return assigned;
    });
    return matches[item.id + "@" + occurrence.orig] || null;
  }
  function occ0(db, it, from, to, all) {
    var pairs = scheduleDates(it, addDays(from, -45), addDays(to, 45), true), ex = db.byItem.exceptions[it.id] || [], out = [], seen = {};
    var pooled = !!(db.poolIds && db.poolIds[it.id]);
    pairs.forEach(function (pr) {
      var orig = pr[0], n = seen[orig] = (seen[orig] || 0) + 1;
      // (sched: the day it was scheduled for, before a weekend moved it: which bills month a pooled estimate is for)
      var o = {key: it.id + "@" + orig + (n > 1 ? "#" + n : ""), item: it, orig: orig, sched: pr[1], date: orig, amount: amountAt(db, it, orig), changed: false, skipped: false};
      // a pooled bill's estimate is what was planned: the bank feed's own amount or day for one date isn't the estimate,
      // as the real bills are its payments (a change you made to one month's estimate is)
      var asPlanned = pooled && pooledOn(db, it, pr[1]);
      ex.forEach(function (x) {
        if (x.date !== orig) return;
        var a = String(x.action || "").toLowerCase();
        if (asPlanned && /-bank(day)?-[^-]+$/.test(String(x.id)) && (a === "amount" || a === "actual" || a === "move")) return;
        if (a === "skip") { o.skipped = true; o.skipId = x.id; }
        if (a === "move" && x.newDate) { o.date = x.newDate; o.changed = true; }
        if ((a === "amount" || a === "actual") && x.amount !== "" && x.amount !== null && !isNaN(+x.amount)) { o.amount = +x.amount; o.changed = true; o.actual = true; }
        // paid: you said so ("paid"), or the bank feed saw it go out (it says so, or it had to change its amount or day)
        var bk = /-bank(paid|day)?-[^-]+$/.test(String(x.id));
        if (a === "paid" || (bk && (a === "amount" || a === "actual" || a === "move"))) { o.paid = true; if (bk) o.via = "bank"; else if (!o.via) o.via = "ticked"; if (a === "paid") o.paidId = x.id; }
      });
      if (it.toAccount && !o.skipped && db.moves) {
        var matchedMove = savingMove(db, it, o);
        if (matchedMove) { o.paid = true; o.moveId = matchedMove.id; o.via = /^bk-/.test(matchedMove.id) ? "bank" : "logged"; }
      }
      if ((all || !o.skipped) && o.date >= from && o.date < to) out.push(o);
    });
    // extra one-off occurrences added as exceptions ("add")
    ex.forEach(function (x) { if (String(x.action).toLowerCase() === "add" && x.newDate >= from && x.newDate < to) out.push({key: it.id + "+" + x.newDate, item: it, orig: x.newDate, sched: x.newDate, date: x.newDate, amount: x.amount !== "" ? +x.amount : amountAt(db, it, x.newDate), changed: true}); });
    return out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  }

  // results are cached per loaded data set (the data never changes after load)
  // a value asked for while it's still being worked out (the first tracked month looking back) gets the fallback
  var BUSY = {};
  // a map keyed by ids or names with no built-in keys, so an account or payment called "constructor" or "valueOf"
  // (typed into the sheet) is only ever itself
  function dict() { return Object.create(null); }
  function memo(db, key, fn, fallback) {
    var c = db._c; if (!c) return fn();
    if (Object.prototype.hasOwnProperty.call(c, key)) return c[key] === BUSY ? (typeof fallback === "function" ? fallback() : fallback) : c[key];
    c[key] = BUSY; try { c[key] = fn(); } catch (e) { delete c[key]; throw e; } return c[key];
  }

  // ---------- loading ----------
  var NUM = ["amount", "every", "order", "target", "repay", "newAmount", "extra", "price", "limit", "cost", "share", "purchaseTotal", "iouShare", "dailyIncrease"];
  var DATE = ["start", "end", "date", "newDate", "due", "repayFrom"];
  var BOOL = ["deleted", "isPay", "fallback", "carry", "variable", "bought", "review"];
  function toBool(v) { return v === true || /^(true|yes|y|1)$/i.test(String(v || "").trim()); }
  function clean(row) {
    var r = {};
    Object.keys(row).forEach(function (k) {
      var v = row[k];
      // (one too big to be a number, "1e999" typed into the sheet, is as unreadable as words: £0, never infinity, which made
      // every figure it touched £NaN. The sheet says which row on Home's Needs you)
      if (NUM.indexOf(k) >= 0) { r[k] = v === "" || v === null || v === undefined ? "" : (typeof v === "number" ? v : +String(v).replace(/[£,\s]/g, "") || 0); if (r[k] !== "" && !isFinite(r[k])) r[k] = 0; }
      else if (DATE.indexOf(k) >= 0) r[k] = parseDate(v);
      // carry on a budget: yes (what's unspent carries, up to a month's worth) or a number of months (it builds up to that
      // many months' worth, and a once-a-month budget, Unplanned say, carries too)
      else if (k === "carry" && /^\s*\d+(\.\d+)?\s*$/.test(String(v === null || v === undefined ? "" : v)) && +v > 0) { r[k] = true; r.carryMonths = +v; }
      else if (BOOL.indexOf(k) >= 0) r[k] = toBool(v);
      else r[k] = v === null || v === undefined ? "" : (typeof v === "string" ? v.trim() : v);
    });
    return r;
  }
  var TABLES = ["people", "accounts", "income", "bills", "budgets", "splits", "transfers", "transactions", "moves", "settlements", "loans", "loanItems", "goals", "valuations", "amounts", "exceptions", "settings", "gifts", "cooldown", "challenges", "prices", "meta"];
  // today (optional): money already in pots only counts for periods that have started
  // the parts of a purchase split across budgets, when they make sense: a payment out (not one shared with your
  // partner, matched to a bill, part of an IOU or a payment plan, or a refund), each part for a budget with an amount,
  // together no more than the payment. Anything else and it counts in its own budget as it is.
  function partsOf(x) {
    if (!x || !x.parts || !(+x.amount > 0) || x.split || x.billId || x.loanItem || x.planId || x.refundOf) return [];
    var pp; try { pp = typeof x.parts === "string" ? JSON.parse(x.parts) : x.parts; } catch (e) { return []; }
    if (!Array.isArray(pp)) return [];
    pp = pp.map(function (pt) { return {budget: String((pt && pt.budget) || ""), amount: round(+(pt && pt.amount) || 0)}; });
    if (pp.some(function (pt) { return !pt.budget || !(pt.amount > 0); })) return [];
    return pp.reduce(function (n, pt) { return n + pt.amount; }, 0) > +x.amount + 0.005 ? [] : pp;
  }
  // Which layout's model the plan follows. Budgie 2 (Home, Pots, Plan) works its moves out from the balances, so its plan
  // does too (byBalance): a pay period starts from what each pot really has. The old layout's plan counts its own To do's
  // payday moves as made, as that layout asks for them. Set once, for every load: the phone by its layout, the backend
  // (the partner tab, the emails) as Budgie 2, as both phones use it unless one is switched to the old layout.
  var BY_BALANCE = false;
  function byBalance(on) { if (on !== undefined) BY_BALANCE = !!on; return BY_BALANCE; }
  function load(tables, today) {
    // (lookups by id have no built-in keys, so an id like "constructor" or "__proto__" is only ever that row)
    var db = {byItem: {amounts: Object.create(null), exceptions: Object.create(null)}, byId: Object.create(null), _c: {}, today: today || "", byBalance: BY_BALANCE};
    TABLES.forEach(function (t) { db[t] = (tables[t] || []).map(clean).filter(function (r) { return !r.deleted && (t === "meta" || t === "settings" || r.id); }); });
    db.amounts.forEach(function (a) { (db.byItem.amounts[a.item] = db.byItem.amounts[a.item] || []).push(a); });
    db.exceptions.forEach(function (x) { (db.byItem.exceptions[x.item] = db.byItem.exceptions[x.item] || []).push(x); });
    // what a loan is made of: its items, dated ones first (in the order they were added), and a loan that has any is
    // worth what their shares add up to, so repayments, Between you two and net worth all keep working from one number
    db.itemsByLoan = dict();
    db.loanItems.forEach(function (x, i) { x.seq = i; if (x.loan) (db.itemsByLoan[x.loan] = db.itemsByLoan[x.loan] || []).push(x); });
    db.transactions.forEach(function (x) { var credit = db.accounts.filter(function (a) { return a.id === x.creditAccount && a.kind === "credit" && a.owner === x.person; })[0]; if (credit) { x.observedAccount = x.account; x.account = credit.id; } });
    // A refund remains a cash fact on its own date. Its budget and IOU effects belong to the purchase.
    var txById = dict(); db.transactions.forEach(function (x) { txById[x.id] = x; });
    db.transactions.forEach(function (x) { x.isBillPayment = !!x.billId && isIso(x.billDate) && db.bills.some(function (b) { return b.id === x.billId && b.person === x.person; }); });
    db.transactions.forEach(function (x) {
      var original = txById[x.refundOf];
      if (!(+x.amount < 0) || !original || !(+original.amount > 0) || x.person !== original.person) { delete x.refundOf; return; }
      x.budget = original.budget || ""; x.split = original.split || "";
      if (original.loanItem) { x.iouShare = round((-x.amount) * Math.max(0, +original.iouShare || 0) / original.amount); }
      x.refundDate = original.date;
    });
    db.transactions.forEach(function (x) { var original = txById[x.refundOf] || x; x.iouActive = db.loanItems.some(function (item) { return item.id === original.loanItem && db.loans.some(function (loan) { return loan.id === item.loan && loan.lender === original.person; }); }); });
    // A purchase split across budgets (parts: [{budget, amount}], set on the phone): each part counts in its own budget,
    // and the purchase keeps what's left for its own. The money still leaves the account once, on the purchase's day,
    // as one payment of the full amount (the parts are made here, never stored as rows of their own).
    var partRows = [];
    db.transactions.forEach(function (x) {
      var pp = partsOf(x); if (!pp.length) return;
      var tot = round(pp.reduce(function (n, pt) { return n + pt.amount; }, 0));
      x.fullAmount = +x.amount; x.amount = round(x.amount - tot);
      pp.forEach(function (pt, i) {
        partRows.push({id: x.id + "~" + (i + 1), partOf: x.id, date: x.date, person: x.person, amount: pt.amount, budget: pt.budget, account: x.account, observedAccount: x.observedAccount, creditAccount: x.creditAccount, split: "", note: x.note, source: x.source, review: false, updated: x.updated, by: x.by});
      });
    });
    db.transactions = db.transactions.concat(partRows);
    db.loanItems.forEach(function (item) {
      var baseShare = +item.share || 0; item.originalShare = baseShare;
      item.share = round(baseShare - (+item.refundCredit || 0));
      var original = db.transactions.filter(function (x) { return x.loanItem === item.id && +x.amount > 0; })[0];
      if (!original) { if ((tables.transactions || []).some(function (x) { return x.loanItem === item.id && x.deleted && x.bankId && x.by === "bank"; })) item.share = 0; return; }
      var refunded = 0; db.transactions.forEach(function (x) { if (x.refundOf === original.id && (!today || x.date <= today)) refunded += -x.amount; });
      item.share = round(baseShare * Math.max(0, 1 - refunded / Math.max(+original.purchaseTotal || +original.amount, 0.01)));
    });
    db.loans.forEach(function (l) {
      var its = db.itemsByLoan[l.id];
      if (!its || !its.length) { if ((tables.loanItems || []).some(function (x) { return x.loan === l.id; })) l.amount = 0; return; }
      its.sort(function (a, b) { var x = a.date || "9999", y = b.date || "9999"; return x < y ? -1 : x > y ? 1 : a.seq - b.seq; });
      var sum = 0; its.forEach(function (x) { sum += +x.share || 0; });
      l.items = its; l.ownAmount = +l.amount || 0; l.amount = round(sum);
    });
    db.accounts.sort(function (a, b) { return (+a.order || 99) - (+b.order || 99); });
    ["accounts", "income", "bills", "budgets", "splits", "transfers", "loans", "goals", "people"].forEach(function (t) { db[t].forEach(function (r) { db.byId[r.id] = r; }); });
    // money in the bank fed in as a payment of its own that is also the planned income it matched (the pay, or your
    // parents' money: the bank feed marked that income received, naming this same bank payment) is that income's receipt.
    // The income already carries the money, so the receipt isn't counted again
    var incomeBank = dict(); db.exceptions.forEach(function (x) { var it = db.byId[x.item]; if (x.bankId && it && db.income.indexOf(it) >= 0) incomeBank[it.person + "|" + x.bankId] = true; });
    db.transactions.forEach(function (x) { if (+x.amount < 0 && !x.budget && !x.billId && x.bankId && incomeBank[x.person + "|" + x.bankId]) x.incomeReceipt = true; });
    // (no built-in keys either: a setting typed in for a person or key called "__proto__" or "constructor" is just a setting)
    db.set = Object.create(null);
    db.settings.forEach(function (s) { var p = s.person || "all"; (db.set[p] = db.set[p] || Object.create(null))[s.key] = s.value; });
    // a payday move ticked twice (in the app and by the bank feed) counts once: the latest one
    var payTick = {};
    db.moves.forEach(function (m) { if (!/^(pay:|net:)/.test(m.key || "")) return; var k = m.person + "|" + m.key, c = payTick[k]; if (!c || (+m.updated || 0) >= (+c.updated || 0)) payTick[k] = m; });
    db.moves.forEach(function (m) { if (/^(pay:|net:)/.test(m.key || "") && payTick[m.person + "|" + m.key] !== m) m.dup = true; });
    db.moveKeys = dict(); db.moveKeysBy = dict(); db.moveTicks = dict();
    db.moves.forEach(function (m) { if (m.key && !m.dup) { db.moveKeys[m.key] = (db.moveKeys[m.key] || 0) + (+m.amount || 0) + 1e-9; var pk = m.person + "|" + m.key; db.moveKeysBy[pk] = (db.moveKeysBy[pk] || 0) + (+m.amount || 0) + 1e-9; (db.moveTicks[pk] = db.moveTicks[pk] || []).push(m); } });
    // An exact bank transfer returned on the same day is an undone payday allocation.
    // Preserve both ledger entries; only completion changes. A normal reimbursement
    // has its own back/cover key and is never treated as a returned allocation.
    db.payReturns=dict();
    db.moves.forEach(function(m){
      if(m.dup||!/^pay:\d{4}-\d{2}-\d{2}:/.test(m.key||"")||/:cover$/.test(m.key)||m.to!==String(m.key).slice(15)||!(m.amount>0))return;
      var events=db.moves.filter(function(x){return !x.dup&&x.person===m.person&&/^bk-/.test(String(x.id))&&/^bank:/.test(x.key||"")&&x.date===m.date&&Math.abs(x.amount-m.amount)<0.005&&((x.from===m.to&&x.to===m.from)||(x.from===m.from&&x.to===m.to));});
      if(!events.some(function(x){return x.from===m.to;}))return;
      var pk=m.person+"|"+m.key;db.payReturns[pk]={move:m,events:events};
      db.moveKeysBy[pk]=payReturnAmount(db.payReturns[pk]);
    });
    // a LISA payment copied from the provider's statement that is the same money as a move ticked in Budgie
    // (same account and amount, within 5 days) only counts once
    var lisaEvidenceUsed=dict();
    db.moves.filter(function(m){return /^lisa:in/.test(m.key||'');}).sort(function(a,b){return a.date.localeCompare(b.date);}).forEach(function (m) {
      if (!/^lisa:in/.test(m.key || "") || !m.to) return;
      var cands=db.moves.filter(function(o){return o!==m&&!o.dup&&!lisaEvidenceUsed[o.id]&&!/^lisa:/.test(o.key||'')&&o.person===m.person&&o.to===m.to&&Math.abs(diff(o.date,m.date))<=5;}),exact=cands.filter(function(o){return Math.abs(o.amount-m.amount)<.005;})[0];
      if(exact){m.dup=true;lisaEvidenceUsed[exact.id]=true;return;}
      var groups=dict();cands.forEach(function(o){var key=String(o.key||''),period=/^pay:(\d{4}-\d{2}-\d{2}):/.exec(key);if(/^net:/.test(key)){try{var v=JSON.parse(key.slice(4));if(netParts(db,o))period=[null,v.period];}catch(e){}}if(period)(groups[period[1]]=groups[period[1]]||[]).push(o);});
      var matches=Object.keys(groups).filter(function(k){return Math.abs(groups[k].reduce(function(n,o){return n+o.amount;},0)-m.amount)<.005;});
      if(matches.length===1){m.dup=true;groups[matches[0]].forEach(function(o){lisaEvidenceUsed[o.id]=true;});}
    });
    dupBankTicks(db);
    // One real bank movement may satisfy opposing allocation instructions. Only the
    // actual net amount enters flows; the parts are non-cash completion evidence.
    db.netReturns = dict();var netReturnTaken=dict();
    db.moves.slice().sort(function(a,b){return (+a.updated||0)-(+b.updated||0);}).forEach(function(m){
      if(m.dup)return;var parts=netParts(db,m);if(!parts)return;
      var returned=db.moves.filter(function(x){return !netReturnTaken[x.id]&&!x.dup&&x.person===m.person&&/^bk-/.test(String(x.id))&&/^bank:/.test(x.key||'')&&x.date===m.date&&x.from===m.to&&x.to===m.from&&Math.abs(x.amount-m.amount)<.005;})[0];
      if(returned&&m.amount>.004){netReturnTaken[returned.id]=true;db.netReturns[m.key]=m.id;db.moveKeysBy[m.person+'|'+m.key]=0;db.moveTicks[m.person+'|'+m.key]=[];return;}
      parts.forEach(function(k){var pk=m.person+'|'+k.key;db.moveKeysBy[pk]=(db.moveKeysBy[pk]||0)+k.amount;(db.moveTicks[pk]=db.moveTicks[pk]||[]).push({date:m.date,amount:k.amount,virtual:true});});
    });
    // the bills that are pooled, now or in a month the sheet has recorded (so working out a date needn't look)
    db.poolIds = dict();
    db.bills.forEach(function (b) { if (poolSegs(b).length) db.poolIds[b.id] = true; });
    db.settings.forEach(function (x) { var k = String(x.key || ""); if (/^pool:.+:\d{4}-\d{2}-\d{2}$/.test(k)) db.poolIds[k.slice(5, -11)] = true; });
    db.settleKeys = dict();
    db.settlements.forEach(function (s) { if (s.key) db.settleKeys[s.key] = true; });
    // yearly costs: a bill that comes round every 3 months or more has money set aside for it each pay period,
    // unless setAside is turned off ("FALSE"); left blank, it follows the schedule
    // (a pooled estimate is paid as its real bills come, so nothing is set aside for it)
    db.bills.forEach(function (b) { b.setAside = poolDate(b) ? false : b.setAside === undefined || b.setAside === null || b.setAside === "" ? longRepeat(b) : toBool(b.setAside); });
    return db;
  }
  // A pot move the To do asks for (moving back what a pot paid for, covering going over, topping up, the payday cover) can
  // be made in the bank before the To do item exists (the bank feed saves it as a loose move, key "bank:…"), and ticked
  // in the app later: the same money twice. A loose bank move that is the same as one ticked in the app (the same two
  // accounts, the same amount to the penny, in the same pay period, one for one) is the tick itself, so it counts once:
  // the tick stays (it carries the key) and the loose bank move is set aside as a duplicate.
  var TODO_TICK = /^(back|cover|fill|fund|hold|lent|late|refund|goal|sweep|net):|^pay:\d{4}-\d{2}-\d{2}:cover$/;
  function tickPeriod(db, m) {
    var k = String(m.key || "").match(/^(?:back|cover|lent|refund):.*:(\d{4}-\d{2}-\d{2}):[^:]*$/);
    return k ? k[1] : periodAt(db, m.person, m.date).start;
  }
  function dupBankTicks(db) {
    var ticks = [], g = dict(), loose = [];
    db.moves.forEach(function (m) {
      if (m.dup || !m.from || !m.to || !((+m.amount || 0) > 0)) return;
      var k = String(m.key || "");
      if (/^bank:/.test(k)) { loose.push(m); return; }
      // (one tick in the app saves each part of an item as a row on the same day; the bank feed's own rows are never ticks of this kind)
      if (/^bk-/.test(String(m.id)) || !TODO_TICK.test(k)) return;
      var ps = tickPeriod(db, m), gk = m.person + "|" + ps + "|" + (/^net:/.test(k)?m.id:m.batch || m.date) + "|" + m.from + "|" + m.to;
      if (!g[gk]) { g[gk] = {person: m.person, start: ps, date: m.date, from: m.from, to: m.to, amount: 0}; ticks.push(g[gk]); }
      g[gk].amount += +m.amount || 0;
    });
    if (!ticks.length || !loose.length) return;
    var byDate = function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; };
    ticks.sort(byDate); loose.sort(byDate);
    ticks.forEach(function (t) {
      var best = null;
      loose.forEach(function (m) {
        if (m.dup || m.person !== t.person || m.from !== t.from || m.to !== t.to || round(m.amount) !== round(t.amount) || periodAt(db, m.person, m.date).start !== t.start) return;
        if (!best || Math.abs(diff(m.date, t.date)) < Math.abs(diff(best.date, t.date))) best = m;
      });
      if (best) best.dup = true;
    });
  }
  // the loose bank moves of one person that no tick has made a duplicate of (see todo and reimbursements); db.looseOff, set
  // by the bank feed while it looks for To do items its own moves could be (and so tick), has none
  function looseBank(db, p) {
    return memo(db, "lb|" + p + (db.looseOff ? "!" : ""), function () {
      return db.looseOff ? [] : db.moves.filter(function (m) { return !m.dup && m.person === p && m.from && m.to && /^bank:/.test(String(m.key || "")) && (+m.amount || 0) > 0; })
        .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    });
  }
  // a pot move already made in the bank for something the To do would ask for: the same two accounts, the same amount to the
  // penny, in that pay period (start) and not after upTo. Each bank move is taken by at most one item (taken: ids so far)
  function takeLoose(db, p, taken, from, to, amount, start, upTo) {
    amount = round(amount); if (!(amount > 0.004)) return null;
    var list = looseBank(db, p);
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (taken[m.id] || m.from !== from || m.to !== to || round(m.amount) !== amount || (upTo && m.date > upTo) || periodAt(db, p, m.date).start !== start) continue;
      taken[m.id] = true; return m;
    }
    // (or made after that pay period was over, a day or two into the next one say, when nothing in its own period is it)
    var nextStart = periodAt(db, p, start).next;
    for (var j = 0; j < list.length; j++) {
      var m0 = list[j];
      if (taken[m0.id] || m0.from !== from || m0.to !== to || round(m0.amount) !== amount || (upTo && m0.date > upTo) || !nextStart || m0.date < nextStart) continue;
      taken[m0.id] = true; return m0;
    }
    // (or done the long way round, through the main account: out to the main account and on to the pot, the same amount,
    // within a few days. Both halves are this item's then.)
    var main = mainOf(db, p);
    if (from !== main && to !== main) for (var a = 0; a < list.length; a++) {
      var m1 = list[a]; if (taken[m1.id] || m1.from !== from || m1.to !== main || round(m1.amount) !== amount || (upTo && m1.date > upTo) || periodAt(db, p, m1.date).start !== start) continue;
      for (var b = 0; b < list.length; b++) {
        var m2 = list[b]; if (b === a || taken[m2.id] || m2.from !== main || m2.to !== to || round(m2.amount) !== amount || m2.date < m1.date || diff(m1.date, m2.date) > 3 || (upTo && m2.date > upTo)) continue;
        taken[m1.id] = true; taken[m2.id] = true; return m2;
      }
    }
    return null;
  }
  // a schedule that repeats every 3 months (12 weeks) or more
  function longRepeat(it) {
    var u = String(it.unit || "month").toLowerCase(), e = Math.max(1, +it.every || 1);
    if (u === "year" || u === "years") return true;
    if (u === "month" || u === "months" || u === "") return e >= 3;
    if (u === "week" || u === "weeks") return e >= 12;
    if (u === "day" || u === "days") return e >= 84;
    if (u === "dates") {
      var ds = uniqSorted(String(it.dates || "").split(/[,;\n]+/).map(parseDate).filter(Boolean));
      if (ds.length < 2) return false;
      for (var i = 1; i < ds.length; i++) if (diff(ds[i - 1], ds[i]) < 84) return false;
      return true;
    }
    return false;   // once
  }
  var NO_SETTINGS = Object.freeze(Object.create(null));
  function setting(db, person, key, dflt) { var v = (db.set[person] || NO_SETTINGS)[key]; if (v === undefined || v === "") v = (db.set.all || NO_SETTINGS)[key]; return v === undefined || v === "" ? dflt : v; }
  // (someone outside Budgie, the person a loan is from say, is kept by their name as "out:<name>": no row can have an id
  // with ":" in it, so they're never mistaken for one of you, or an account)
  function person(db, id) { return db.byId[id] || {id: id, name: String(id === undefined || id === null ? "" : id).replace(/^out:/, ""), outside: true}; }
  function outsider(db, id) { return !!id && !db.people.some(function (x) { return x.id === id; }); }
  // your partner: the one your row names, or with no one named, the other person when there are just two of you (a third
  // person on the people tab, with no partner named, is nobody's partner)
  function partnerOf(db, p) { var me = person(db, p); if (me.partner) return me.partner; var others = db.people.filter(function (x) { return x.id !== p; }); return others.length === 1 && (!others[0].partner || others[0].partner === p) ? others[0].id : ""; }
  function accountsOf(db, p) { return db.accounts.filter(function (a) { return a.owner === p; }); }
  function mainOf(db, p) { var a = accountsOf(db, p); return (a.filter(function (x) { return x.kind === "main"; })[0] || a[0] || {id: p + "-main"}).id; }
  function fallbackOf(db, p) { var a = accountsOf(db, p).filter(function (x) { return x.fallback; })[0]; return a ? a.id : ""; }
  function accName(db, id) { var a = db.byId[id]; return a ? a.name : (id || ""); }
  // a pot that keeps its money in another of yours (a savings pot that earns interest) until a few days before it pays
  // out: setting hold.<pot> = the pot that holds it, hold.<pot>.days = how many days ahead (3 if not set). Only one step:
  // a pot that holds money for another can't itself keep its money elsewhere.
  function holdOf(db, acc) {
    var a = db.byId[acc]; if (!a || db.accounts.indexOf(a) < 0 || !/^(pot|saving)$/.test(String(a.kind || "pot"))) return "";
    var h = String(setting(db, a.owner, "hold." + acc, "") || ""), ha = h && db.byId[h];
    if (!ha || h === acc || db.accounts.indexOf(ha) < 0 || ha.owner !== a.owner || !/^(pot|saving)$/.test(String(ha.kind || "pot")) || setting(db, a.owner, "hold." + h, "")) return "";
    return h;
  }
  function holdDays(db, acc) { var a = db.byId[acc] || {}, n = Math.round(+setting(db, a.owner, "hold." + acc + ".days", 3)); return isFinite(n) && n >= 0 && n <= 14 ? n : 3; }
  // money moved for payday's move to a pot in payday's first week: in parts, or into the pot keeping its money, net of
  // money moved back out. A move To do asked for something else isn't counted.
  // (moves saved with "I've done these" on Pots, for accounts no bank reads, are how payday's moves get made in Budgie 2:
  // they count as made whenever in the pay period they were done, as the balances already have them)
  function payMadeFor(db, p, from, to, start, upto, taken) {
    var g = holdGroup(db, to), end = addDays(start, 7), t = 0; if (upto && upto < end) end = upto;
    var endC = addDays(periodAt(db, p, start).next, -1); if (upto && upto < endC) endC = upto;
    db.moves.forEach(function (m) {
      var k = String(m.key || ""), chk = /^check:/.test(k);
      if (m.dup || m.person !== p || (taken && taken[m.id]) || m.date < start || m.date > (chk ? endC : end)) return;
      if (k && !chk && !/^bank:/.test(k) && k.indexOf("pay:" + start + ":") !== 0) return;
      if (m.from === from && g.indexOf(m.to) >= 0) t += +m.amount || 0; else if (g.indexOf(m.from) >= 0 && m.to === from) t -= +m.amount || 0;
    });
    return round(Math.max(0, t));
  }
  // the pots that hold money for this one, and the one this holds for (a pot and its holding pot are one pot of money)
  function holdGroup(db, acc) { var g = [acc], h = holdOf(db, acc); if (h) g.push(h); db.accounts.forEach(function (a) { if (a.id !== acc && holdOf(db, a.id) === acc) g.push(a.id); }); return g; }
  // (a start typed into the sheet as words or a year only, "2026" or "{", isn't a day: the pay months were counted from
  // it one day at a time and never reached it, so the app hung; one in another way of writing a day, 26/10/2026, gave £NaN.
  // It's read as a day, and one that isn't is the first day Budgie had, as with no start set)
  function startOf(db, p) { var v = setting(db, p, "start", ""); return parseDate(v) || "2026-10-26"; }
  // what one person has ticked off under a key (a move is always its own person's, so the other one's moves never
  // tick off something of yours, whatever key they carry)
  function ticked(db, p, key) { return db.moveKeysBy[p + "|" + key] || 0; }
  // a card buy's move back has two names: the card (no statement due) or the statement's pot (one due), and which one
  // depends on the day it's worked out for. It's one move, so what was ticked under either name counts (alt: the other)
  function tickedG(db, p, g) { return ticked(db, p, g.key) + (g.alt ? ticked(db, p, g.alt) : 0); }
  function tickedBeforeG(db, p, g, date) { return tickedBefore(db, p, g.key, date) + (g.alt ? tickedBefore(db, p, g.alt, date) : 0); }
  // what of a move was ticked after the bank's latest read of either account (only for accounts the bank reads)
  function tickedSinceRead(db, p, key, from, to) {
    var last = function (a) { var d = "", u = 0, any = false; db.valuations.forEach(function (v) { if (v.account !== a || !/^bk-/.test(String(v.id || ""))) return; any = true; if (v.date > d || (v.date === d && (+v.updated || 0) > u)) { d = v.date; u = +v.updated || 0; } }); return any ? {d: d, u: u} : null; };
    var lf = last(from), lt = last(to); if (!lf && !lt) return 0;
    var t = 0; (db.moveTicks[p + "|" + key] || []).forEach(function (m) { if (m.virtual) return; var ok = [lf, lt].every(function (r) { return !r || m.date > r.d || (m.date === r.d && (+m.updated || 0) >= r.u); }); if (ok) t += +m.amount || 0; });
    return round(t);
  }
  // what was ticked into a pot after the bank's latest read of it, but dated on or before that read, so the balance
  // doesn't count it yet (a payday move ticked the morning after payday, say): the bank shows it at its next read. A pot
  // isn't asked to be filled for money that's on its way like that.
  function ticksIntoUnread(db, p, to) {
    var last = function (a) { var d = "", u = 0, any = false; db.valuations.forEach(function (v) { if (v.account !== a || !/^bk-/.test(String(v.id || ""))) return; any = true; if (v.date > d || (v.date === d && (+v.updated || 0) > u)) { d = v.date; u = +v.updated || 0; } }); return any ? {d: d, u: u} : null; };
    // (only money ticked into that very pot: money ticked into the savings pot that holds it still has to be moved across)
    var reads = dict(), t = 0;
    var read = function (a) { if (!(a in reads)) reads[a] = last(a); return reads[a]; };
    db.moves.forEach(function (m) {
      var k = String(m.key || "");
      if (m.dup || m.person !== p || !k || /^bank:/.test(k) || m.to !== to || m.from === to) return;
      var rt = read(m.to); if (!rt || m.date > rt.d) return;
      // (on the read's own day it's counted already, unless the bank read both accounts that day)
      var rf = read(m.from); if (m.date === rt.d && !(rf && rf.d === rt.d)) return;
      if ((+m.updated || 0) > rt.u) t += +m.amount || 0;
    });
    return round(t);
  }
  // the same, counting only moves dated before a day (the ones a balance at the end of the day before includes)
  function payReturnAmount(r,before){var m=r.move,t=!before||m.date<before?+m.amount:0;r.events.forEach(function(x){if(!before||x.date<before)t+=x.from===m.from?+x.amount:-x.amount;});return round(Math.max(0,Math.min(+m.amount,t)));}
  function tickedBefore(db, p, key, date) { var pk=p+"|"+key,r=db.payReturns&&db.payReturns[pk],t=r?payReturnAmount(r,date):0;(db.moveTicks[pk]||[]).forEach(function(m){if(m.date<date&&(!r||m.virtual))t+=(+m.amount||0)+1e-9;});return t; }
  // the day a ticked move should be dated: payday moves belong to their payday, everything else to the day you tick it.
  // A payday move ticked once a new tax year has begun (March's LISA money moved on 7 April) is dated the day it moved,
  // as the bank feed dates it, so it counts towards the tax year it really went in
  function moveDate(key, today) { var m = String(key || "").match(/^pay:(\d{4}-\d{2}-\d{2}):/); return m && m[1] <= today && taxYearStart(m[1]) === taxYearStart(today) ? m[1] : today; }
  // to the penny, halves away from zero, without the float slips (1.005 is £1.01, and -0.005 is -£0.01)
  var round = function (n) { n = +n || 0; var a = Math.round(Math.abs(n) * 100 + 1e-7) / 100; return n < 0 && a ? -a : a; };

  // ---------- splits ----------
  // "ethan:2, sophie:1" (parts) or "sophie=400" (fixed amount; anyone else shares the rest)
  // A split that changes from a date (Sophie's new job: half each from January) is a dated row in amounts, with the
  // new shares (item: the split's id, start, shares), so earlier months keep the split they had.
  function sharesAt(db, splitId, date) {
    var sp = db.byId[splitId], best = null;
    if (date) (db.byItem.amounts[splitId] || []).forEach(function (a) { if (a.shares && a.start && a.start <= date && (!best || a.start >= best.start)) best = a; });
    return best ? best.shares : sp ? sp.shares : (splitId === "half" ? "" : splitId);
  }
  // date (optional): the day it's for, for a split that has changed
  function shareOf(db, splitId, who, amount, payer, date) {
    if (!splitId) return who === payer ? amount : 0;
    // (money back, a refund, is shared the way the money out was, the other way round: a fixed share comes back too)
    if (amount < 0) return -shareOf(db, splitId, who, -amount, payer, date);
    var txt = sharesAt(db, splitId, date);
    var people = db.people.map(function (x) { return x.id; });
    // half each is the one who paid and their partner (never a third of it each with a third person on the people tab)
    if (!txt || /^half$/i.test(txt)) { var q2 = payer ? partnerOf(db, payer) : "", two = payer ? [payer].concat(q2 && q2 !== payer ? [q2] : []) : people; return two.indexOf(who) >= 0 ? amount / Math.max(1, two.length) : 0; }
    var fixed = dict(), parts = dict(), rest = amount;
    String(txt).split(/[,;]+/).forEach(function (bit) {
      var m = bit.trim().match(/^([a-z0-9_-]+)\s*([:=])\s*([\d.]+)$/i); if (!m) return;
      if (m[2] === "=") { fixed[m[1].toLowerCase()] = +m[3]; } else parts[m[1].toLowerCase()] = +m[3];
    });
    Object.keys(fixed).forEach(function (k) { fixed[k] = Math.min(fixed[k], Math.max(0, rest)); rest -= fixed[k]; });
    if (fixed[who] !== undefined) return fixed[who];
    var others = people.filter(function (x) { return fixed[x] === undefined; }), tot = 0;
    others.forEach(function (x) { tot += parts[x] !== undefined ? parts[x] : (Object.keys(parts).length ? 0 : 1); });
    var mine = parts[who] !== undefined ? parts[who] : (Object.keys(parts).length ? 0 : 1);
    return tot ? rest * mine / tot : 0;
  }

  // ---------- pay periods ----------
  function payDates(db, p, from, to) {
    var out = [];
    db.income.filter(function (i) { return i.person === p && i.isPay; }).forEach(function (i) { occurrences(db, i, from, to).forEach(function (o) { out.push(o.date); }); });
    return uniqSorted(out);
  }
  function uniqSorted(a) { var s = a.slice().sort(), out = []; for (var i = 0; i < s.length; i++) if (!i || s[i] !== s[i - 1]) out.push(s[i]); return out; }
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  // a pay month is named for the month two weeks in. One stretched by an early pay (Christmas pay a fortnight early makes
  // a six-week one) is named for the month most of its days are in, so it never takes the name of the one before it
  function periodName(start, next) {
    var len = diff(start, next), mid = addDays(start, Math.min(14, Math.floor(len / 2)));
    if (len > 35) {
      var best = "", most = 0, run = 0, cur = "";
      for (var d = start; d < next; d = addDays(d, 1)) { var m = d.slice(0, 7); if (m !== cur) { cur = m; run = 0; } run++; if (run >= most) { most = run; best = m; } }
      if (best) mid = best + "-01";
    }
    return MONTHS[+mid.slice(5, 7) - 1] + " " + mid.slice(0, 4);
  }
  // pay periods covering [from, to): [{start, next, name, pay}]
  function periods(db, p, from, to) { return memo(db, "per|" + p + "|" + from + "|" + to, function () { return per0(db, p, from, to); }); }
  function per0(db, p, from, to) {
    var st = startOf(db, p), pays = payDates(db, p, addDays(from, -70), addDays(to, 70)), out = [];
    // (pay that didn't come for more than ten weeks, two months skipped say: the pay month still starts on the last payday
    // and runs to the next one, however far apart they are, so every day is in the same one whichever day is asked about)
    if (db.income.some(function (i) { return i.person === p && i.isPay; })) {
      if (!pays.some(function (d) { return d <= from; })) { var back = payDates(db, p, addDays(from, -400), addDays(from, -70)); if (back.length) pays = [back[back.length - 1]].concat(pays); }
      if (!pays.some(function (d) { return d >= to; })) { var fwd = payDates(db, p, addDays(to, 70), addDays(to, 400)); if (fwd.length) pays = pays.concat([fwd[0]]); }
    }
    // no pay at all (yet): monthly periods on the day tracking started
    var bounds = pays;
    if (!bounds.length && !db.income.some(function (i) { return i.person === p && i.isPay; })) {
      bounds = []; var sd = +st.slice(8, 10), y1 = +from.slice(0, 4), m1 = +from.slice(5, 7) - 3, n = (+to.slice(0, 4) - y1) * 12 + (+to.slice(5, 7) - 1) - m1 + 3;
      for (var k = 0; k <= n; k++) { var dd = dayInMonth(y1 + Math.floor((m1 + k) / 12), ((m1 + k) % 12 + 12) % 12, sd); if (bounds.indexOf(dd) < 0) bounds.push(dd); }
      bounds.sort();
    }
    var before = bounds.filter(function (d) { return d <= from; }), first = before.length ? before[before.length - 1] : "";
    var list = (first ? [first] : []).concat(bounds.filter(function (d) { return d > from; }));
    if (!first) {
      if (st <= from) list.unshift(st);
      else {
        // before tracking starts: a period that ends where tracking starts, so it never overlaps the first tracked one
        if (!list.length || st < list[0]) list.unshift(st);
        list.unshift(ymd(+from.slice(0, 4), +from.slice(5, 7) - 1, 1));
      }
    }
    list = uniqSorted(list);
    // the opening part-period: tracking started inside it, or on its first day when that isn't a payday
    var isPay = {}; pays.forEach(function (d) { isPay[d] = true; });
    var isOpening = function (s, nx) { return (s < st && st < nx) || (s === st && !isPay[st]); };
    for (var i = 0; i < list.length - 1; i++) { if (list[i] >= to) break; if (list[i + 1] <= from) continue; out.push({start: list[i], next: list[i + 1], name: periodName(list[i], list[i + 1]), pay: !!isPay[list[i]], opening: isOpening(list[i], list[i + 1])}); }
    // (no payday after the last one on file, pay put in as dates say: a 30-day stretch from it, then rolled on so it always
    // takes in the date asked about, and marked as having no payday so nothing claims one is coming)
    if (!out.length) { var n = list[list.length - 1] || from, rolled = false; while (addDays(n, 30) <= from) { n = addDays(n, 30); rolled = true; } out.push({start: n, next: addDays(n, 30), name: periodName(n, addDays(n, 30)), pay: !rolled && pays.indexOf(n) >= 0, noPayday: true}); }
    return out;
  }
  // every tracked pay period that starts before a date, from one list worked out once
  function trackedList(db, p) { var st = startOf(db, p); return memo(db, "tper|" + p, function () { return periods(db, p, st, addDays(maxS(db.today || st, st), 1100)); }); }
  function trackedBefore(db, p, date) {
    var st = startOf(db, p);
    var all = trackedList(db, p);
    var last = all[all.length - 1];
    var list = last && date <= last.next ? all : periods(db, p, st, date);
    return list.filter(function (pk) { return pk.start < date && pk.next > st; });
  }
  function periodAt(db, p, date) { var ps = periods(db, p, date, addDays(date, 1)); return ps[ps.length - 1]; }
  function prevPeriod(db, p, per) { return periodAt(db, p, addDays(per.start, -1)); }
  function nextPeriod(db, p, per) { return periodAt(db, p, per.next); }

  // ---------- spending ----------
  // a budget's start, end and dated amounts are matched against the middle of the pay period, so a period that
  // begins a few days early (pay moved for a weekend or Christmas) still gets the right budgets
  function midOf(per) { return addDays(per.start, Math.floor(Math.max(0, diff(per.start, per.next)) / 2)); }
  function activeIn(b, per) { var mid = midOf(per); return (!b.start || b.start <= mid) && (!b.end || b.end >= mid); }
  function budgetsOf(db, p, per) {
    var rules = spareRules(db, p, per.start);
    return db.budgets.filter(function (b) { return b.person === p && activeIn(b, per) && !(rules && per.start >= (rules.replaceFrom || rules.since) && b.mode === "remainder" && savingKind(db, b.account)); });
  }
  // a payment counts in its own budget, and your partner's split payment in your budget of the same name. When you have
  // two budgets of that name running in the same pay month (an old Food ending as a new one starts, say), only the first
  // of them has it: your share is counted once
  function sameBudget(db, b, txn) {
    if (txn.budget === b.id) return true;
    var tb = db.byId[txn.budget], nm = String(b.name).toLowerCase();
    if (!tb || tb.person === b.person || String(tb.name).toLowerCase() !== nm) return false;
    var per = periodAt(db, b.person, txn.refundDate || txn.date);
    var first = memo(db, "same|" + b.person + "|" + nm + "|" + per.start, function () { var hit = budgetsOf(db, b.person, per).filter(function (x) { return isSpend(db, x) && String(x.name).toLowerCase() === nm; })[0]; return hit ? hit.id : ""; });
    return !first || first === b.id;
  }
  // my share of a logged payment, to the penny as between() settles it: the share of the one who didn't pay is
  // rounded, and the one who paid has the rest (so the two shares add up to what was paid, and to what's settled)
  function myShare(db, p, txn) {
    var amt = +txn.amount || 0;
    if (txn.iouActive) return txn.person === p ? round(amt - (amt < 0 ? -1 : 1) * Math.min(Math.abs(amt), Math.abs(+txn.iouShare || 0))) : 0;
    if (!txn.split) return txn.person === p ? amt : 0;
    if (txn.person !== p) return round(shareOf(db, txn.split, p, amt, txn.person, txn.date));
    var rest = amt; db.people.forEach(function (x) { if (x.id !== p) rest -= round(shareOf(db, txn.split, x.id, amt, p, txn.date)); });
    return rest;
  }
  // running totals per budget, so adding up a month is two lookups however many years of payments there are
  function spendIndex(db, p, b) {
    return memo(db, "si|" + p + "|" + b.id, function () {
      var list = db.transactions.filter(function (x) { return !x.isBillPayment && sameBudget(db, b, x) && (!db.today || x.date <= db.today || !x.refundOf); }).map(function (x) { return [x.refundDate || x.date, myShare(db, p, x)]; }).filter(function (x) { return x[1]; }).sort(function (a, c) { return a[0] < c[0] ? -1 : a[0] > c[0] ? 1 : 0; });
      var dates = [], cum = [0]; list.forEach(function (x, i) { dates.push(x[0]); cum.push(cum[i] + x[1]); });
      return {dates: dates, cum: cum};
    });
  }
  function lowerBound(a, v) { var lo = 0, hi = a.length; while (lo < hi) { var m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; }
  function spentOn(db, p, b, from, to) { var ix = spendIndex(db, p, b); return round(ix.cum[lowerBound(ix.dates, to)] - ix.cum[lowerBound(ix.dates, from)]); }
  // budget amount for a period, prorated for the first period after tracking starts
  function budgetAmount(db, b, per) {
    // the first part-period can start from what's really in the pots: settings "opening.<budget id>"
    if (per.opening) { var o = setting(db, b.person, "opening." + b.id, ""); if (o !== "" && !isNaN(+o)) return round(+o); }
    var a = amountAt(db, b, midOf(per)), st = startOf(db, b.person);
    // the first part-period, when tracking starts: only the days that are left (a short stub counts against a typical month)
    // (a period that starts on a real payday is its own length, a fortnight say; one made up to start tracking from is
    // counted against at least a month)
    if (per.start <= st && st < per.next) { var len = diff(per.start, per.next); a = a * diff(st, per.next) / (per.pay ? len : Math.max(28, len)); }
    return round(a);
  }
  var SPEND = {daily: 1, weekly: 1, oneoff: 1, remainder: 1};
  function savingKind(db, acc) { return /saving|isa|lisa|pension/.test((db.byId[acc] || {}).kind || ""); }
  function isSpend(db, b) { var m = b.mode || "daily"; return !!SPEND[m] && !(m === "remainder" && savingKind(db, b.account)); }
  // carry-over and overspend per budget, walking periods from tracking start
  function budgetState(db, p, per) { return memo(db, "bs|" + p + "|" + per.start, function () { return bs0(db, p, per); }, {}); }
  // one pay period at a time, building on the one before
  function bs0(db, p, per) {
    var st = startOf(db, p), res = dict();
    if (per.next <= st) return res;
    var pv = per.start > st ? prevPeriod(db, p, per) : null, prev = pv && pv.start < per.start ? budgetState(db, p, pv) : dict();
    var plan = planFor(db, p, per);
    budgetsOf(db, p, per).forEach(function (b) {
      if (!isSpend(db, b)) return;
      // (only the one "whatever is left" budget the plan gives it to: two can't each have all of it)
      var amt = b.mode === "remainder" ? (!plan.remainderBudget || plan.remainderBudget.id === b.id ? plan.remainder : 0) : budgetAmount(db, b, per);
      // only budgets marked carry keep what's unspent (up to one month's worth); "whatever is left" never piles up
      var carries = b.carry === true && b.mode !== "remainder" && (b.mode !== "oneoff" || b.carryMonths > 0);
      var carryIn = carries ? ((prev[b.id] || {}).carryOut || 0) : 0;
      var spent = spentOn(db, p, b, maxS(per.start, st), per.next);
      var avail = amt + carryIn, over = Math.max(0, spent - avail);
      // what's unspent carries on (up to one month's worth) only for budgets marked carry
      var carryOut = carries ? Math.min(Math.max(0, avail - spent), Math.max(amt, budgetAmount(db, b, {start: per.next, next: addDays(per.next, 30)})) * (b.carryMonths || 1)) : 0;
      res[b.id] = {budget: b, period: per, amount: amt, carryIn: round(carryIn), spent: spent, avail: round(avail), left: round(avail - spent), over: round(over), carryOut: round(carryOut), current: true};
    });
    // the budget for things you didn't plan (Unplanned) covers going over anywhere else first, as far as it has money;
    // only what it can't cover falls to the pot that covers going over. What it covers comes off what it has left and
    // what it carries on, never off what was spent (so spending still adds up to what was really spent)
    var cov = coverBudget(db, p, per, res);
    if (cov) {
      var c = res[cov];
      Object.keys(res).filter(function (id) { return id !== cov && res[id].over > 0.004; }).sort(function (a, b2) { return res[b2].over - res[a].over; }).forEach(function (id) {
        var o = res[id], take = round(Math.min(o.over, Math.max(0, c.left))); if (!(take > 0.004)) return;
        o.over = round(o.over - take); o.left = round(o.left + take); o.covered = take; o.coveredBy = cov;
        c.left = round(c.left - take); c.absorbed = round((c.absorbed || 0) + take); (c.covers = c.covers || []).push({id: id, name: o.budget.name, amount: take});
      });
      if (c.absorbed) c.carryOut = round(Math.min(c.carryOut, Math.max(0, c.left)));
    }
    return res;
  }
  // the budget that covers going over in the others: one named in settings "cover.budget", else a once-a-month budget
  // called Unplanned (it has to be one of yours that's running this pay period, and one that spends)
  function coverBudget(db, p, per, res) {
    var id = setting(db, p, "cover.budget", "");
    if (id === "none") return "";
    if (id && res[id] && res[id].budget.mode === "oneoff") return id;
    var hit = Object.keys(res).filter(function (k) { var b = res[k].budget; return b.mode === "oneoff" && /^\s*unplanned\b/i.test(String(b.name || "")); })[0];
    return hit || "";
  }
  // what was in each account at the start of the day tracking started (a balance checked that day, less what
  // happened that day, so payday on the first day isn't counted twice)
  function startBalances(db, p) {
    return memo(db, "sb|" + p, function () {
      var st = startOf(db, p), res = Object.assign(dict(), balances(db, st));
      flows(db, addDays(st, -1), st).forEach(function (f) { if (res[f.account] !== undefined) res[f.account] = round(res[f.account] - f.amount); });
      return res;
    });
  }

  // ---------- yearly costs (sinking funds) ----------
  // a pot (not the fallback one) or the main account can hold money set aside for a bill
  function holdsSetAside(db, p, acc) { var a = db.byId[acc]; return acc === mainOf(db, p) || (!!a && a.owner === p && a.kind === "pot" && !a.fallback); }
  function setAsideBills(db, p) { return memo(db, "sab|" + p, function () { return db.bills.filter(function (b) { return b.person === p && b.setAside && holdsSetAside(db, p, b.account || mainOf(db, p)); }); }); }
  // the first occurrence of a bill on or after a date (from one list worked out once per bill)
  function nextOcc(db, b, from) {
    var st = startOf(db, b.person), horizon = addDays(maxS(db.today || st, st), 2200);
    var list = from > addDays(horizon, -1500) ? occurrences(db, b, from, addDays(from, 1500)) : memo(db, "bocc|" + b.id, function () { return occurrences(db, b, addDays(st, -1), horizon); });
    for (var i = lowerBound(list.map(function (o) { return o.date; }), from); i < list.length; i++) if (list[i].amount > 0) return list[i];
    return null;
  }
  // how many pay periods from this one up to and including the one a date falls in
  function periodsUntil(db, p, per, date) {
    var all = trackedList(db, p), last = all[all.length - 1];
    if (!last || date >= last.next) return periods(db, p, per.start, addDays(date, 1)).length;
    var starts = memo(db, "tpst|" + p, function () { return all.map(function (pk) { return pk.start; }); });
    return Math.max(1, lowerBound(starts, addDays(date, 1)) - lowerBound(starts, per.start));
  }

  // ---------- pooled bills (an estimate the real payments count against) ----------
  // A bill with a pool date ("Flat bills and council tax", £450 a month on the 1st, pool 2026-10-16) is an estimate.
  // The real bills (council tax, energy, water) are payments logged against it: their budget is the bill's id. Each
  // bills month runs from the pool date's day (the 16th to the 15th) and holds exactly one month's estimate: the one
  // scheduled in it (by its scheduled day, so a weekend shift into the next month doesn't move it). For a pooled
  // month the estimate is the planned amount (a price change in amounts counts; a one-date amount, or the bank's own
  // day change, doesn't: the real money is the payments).
  // - The plan (pay periods, payday moves) still counts the estimate, on its day, as it always did.
  // - Money: the real payments are what goes out. The estimate only counts for what's not been paid yet (its
  //   reserve), until the bills month is over; then nothing more goes out for it, and what's left stays in the pot,
  //   where the next payday counts it as already there (so it goes to whatever is left: savings).
  // - Settling up, the day after a bills month ends: your partner's share of what it really came to, against their
  //   share of the estimate, goes into between() (money back to them, or theirs of going over). A month with real bills
  //   but no estimate (it was skipped, or the bill stopped) settles against nothing.
  // - A month that's over is frozen by the sheet (settings "pool:<bill>:<start>", written once): from then on its result
  //   is what was recorded, so moving the pool date, turning pooling off or changing an old payment doesn't settle it
  //   again. Pooling (or a new pool date) only applies from the month after the last frozen one.
  // A payment's day decides its bills month. Outside the pooled months it's an ordinary bill.
  // The pool column: when pooling starts, and any change since, as dates: "2026-10-16", or "2026-10-16, 2027-01-01"
  // when the day changed to the 1st from January, or "2026-10-16, off 2027-01-16" when it stopped then. Each date's day
  // is the day its bills months start. The app only adds a change from the next bills month that hasn't started, so a
  // month going now, or one that's ended and waits to be recorded, never changes.
  function poolSegs(b) {
    var raw = b ? b.pool : ""; if (raw instanceof Date) raw = parseDate(raw); raw = String(raw === undefined || raw === null ? "" : raw);
    if (b && b.__segsFor === raw) return b.__segs;
    var by = {};
    raw.split(/[,;]+/).forEach(function (bit) { bit = bit.trim(); var off = /^off\s+/i.test(bit), d = parseDate(bit.replace(/^off\s+/i, "")); if (d) by[d] = {from: d, off: off, day: off ? 0 : +d.slice(8, 10)}; });
    var out = Object.keys(by).sort().map(function (k) { return by[k]; });
    if (b && typeof b === "object") { try { Object.defineProperty(b, "__segs", {value: out, writable: true, configurable: true}); Object.defineProperty(b, "__segsFor", {value: raw, writable: true, configurable: true}); } catch (e) {} }
    return out;
  }
  // when pooling first started ("" if it never has)
  function poolDate(b) { var on = poolSegs(b).filter(function (x) { return !x.off; })[0]; return on ? on.from : ""; }
  function segAt(b, date) { var sg = poolSegs(b), hit = null; for (var i = 0; i < sg.length && sg[i].from <= date; i++) hit = sg[i]; return hit; }
  function dayOf(day, y, m) { var yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12; return ymd(yy, mm, Math.min(day, daysIn(yy, mm))); }
  function alignedStart(day, date) { var y = +date.slice(0, 4), m = +date.slice(5, 7) - 1, x = dayOf(day, y, m); return date >= x ? x : dayOf(day, y, m - 1); }
  // the first day of the bills month a date is in ("" when it's not in a pooled stretch)
  function poolStart(b, date) { var g = segAt(b, date); return g && !g.off ? maxS(g.from, alignedStart(g.day, date)) : ""; }
  // the day after a bills month that starts on s: a month on, or where the next change starts if that's sooner
  function poolNext(b, s) {
    var g = segAt(b, s), day = g && g.day ? g.day : 1, a = alignedStart(day, s), n = dayOf(day, +a.slice(0, 4), +a.slice(5, 7));
    poolSegs(b).forEach(function (x) { if (x.from > s && x.from < n) n = x.from; });
    return n;
  }
  // a date if it's in a pooled stretch, else where the next one starts ("" if none)
  function poolOnFrom(b, date) {
    var g = segAt(b, date); if (g && !g.off) return date;
    var nx = poolSegs(b).filter(function (x) { return x.from > date && !x.off; })[0]; return nx ? nx.from : "";
  }
  // The pool column after turning pooling on or off, or changing its day, on a date. Turning it on counts from the bills
  // month going now (the latest date on that day, up to today), never back over months paid the old way; turning it off
  // or a new day counts from the next bills month that hasn't started (the first date on the new day from then), so the
  // month going now, and one that's ended and waits to be recorded, stay as they are. A change not started yet is
  // replaced.
  function poolChange(db, b, on, day, today) {
    var segs = poolSegs(b).filter(function (x) { return x.from <= today; }), cur = segs[segs.length - 1], fmt = function (x) { return (x.off ? "off " : "") + x.from; };
    var tmp = {id: b.id, pool: segs.map(fmt).join(", ")}, nowOn = !!cur && !cur.off;
    var firstOn = function (d, x) { var a = alignedStart(d, x); return a === x ? x : dayOf(d, +a.slice(0, 4), +a.slice(5, 7)); };
    day = Math.max(1, Math.min(28, +day || 1));
    if (on && !nowOn) { var f = alignedStart(day, today); if (cur && f < cur.from) f = firstOn(day, cur.from); segs.push({from: f, off: false}); }
    else if (nowOn) {
      var next = poolNext(tmp, poolStart(tmp, today));
      if (!on) segs.push({from: next, off: true});
      else if (day !== cur.day) segs.push({from: firstOn(day, next), off: false});
    }
    return segs.map(fmt).join(", ");
  }
  // the frozen months of a bill (its own person's records), oldest first
  function poolFrozen(db, b) {
    return memo(db, "pfz|" + b.id, function () {
      var out = [], mine = db.set[b.person] || NO_SETTINGS, pre = "pool:" + b.id + ":";
      Object.keys(mine).forEach(function (k) {
        if (k.indexOf(pre) !== 0 || !isIso(k.slice(pre.length))) return;
        var v; try { v = JSON.parse(mine[k]); } catch (e) { return; }
        if (!v || !isIso(v.next) || v.next <= k.slice(pre.length)) return;
        out.push({start: k.slice(pre.length), next: v.next, v: v});
      });
      return out.sort(function (x, y) { return x.start < y.start ? -1 : 1; });
    });
  }
  // where the live (not frozen) pooled months start: when pooling started, or the end of the last frozen month if later
  function poolLive(db, b) {
    var pd = poolDate(b); if (!pd) return "";
    var fz = poolFrozen(db, b), last = fz.length ? fz[fz.length - 1].next : "";
    return last > pd ? poolOnFrom(b, last) : pd;
  }
  function poolOn(db, b) { return !!poolDate(b) || poolFrozen(db, b).length > 0; }
  function frozenAt(db, b, date) { var fz = poolFrozen(db, b); for (var i = 0; i < fz.length; i++) if (fz[i].start <= date && date < fz[i].next) return fz[i]; return null; }
  // the bills month a date is in, or null when it isn't pooled
  function poolMonthAt(db, b, date) {
    if (!b || !date) return null;
    var f = frozenAt(db, b, date); if (f) return poolMonth(db, b, f.start);
    var L = poolLive(db, b); if (!L || date < L) return null;
    var st = poolStart(b, date); return st ? poolMonth(db, b, maxS(L, st)) : null;
  }
  function pooledOn(db, b, date) {
    if (!b || !date) return false;
    if (frozenAt(db, b, date)) return true;
    var L = poolLive(db, b); return !!L && date >= L && !!poolStart(b, date);
  }
  // the payments logged against a pooled bill (its own person's), oldest first
  function poolTx(db, b) { return memo(db, "ptx|" + b.id, function () { return db.transactions.filter(function (x) { return x.budget === b.id && x.person === b.person; }).sort(function (a, c) { return a.date < c.date ? -1 : a.date > c.date ? 1 : 0; }); }); }
  // when the bank feed first paired a bills pot's withdrawal and bill itself (meta pot.pairFromAt): moves it wrote
  // before then are the old way's (no time yet: all of them)
  function potCut(db) { var r = db.meta.filter(function (x) { return x.key === "pot.pairFromAt"; })[0], v = r ? +r.value || 0 : 0; return v || Infinity; }
  // whether a payment on a date can be counted in a pooled bill: in a pooled month, and for one already recorded only
  // while there's a month to take it late (not once pooling has stopped for good)
  function poolOffer(db, b, date) { return pooledOn(db, b, date) && (!frozenAt(db, b, date) || !!poolLive(db, b)); }
  function isPoolTx(db, x) { var b = x && db.byId[x.budget]; return !!b && db.bills.indexOf(b) >= 0 && b.person === x.person && pooledOn(db, b, x.date); }
  // Late: a real bill counted in (or taken off, or changed) for a month after the sheet recorded it goes into the first
  // month not recorded yet that has started, as late from that month, so it's shared at that month's settling up. (Each
  // record keeps what the month had, and what late it took, by payment, so nothing is counted twice.)
  function poolLateTo(db, b) { var L = poolLive(db, b); return L && db.today && L <= db.today && pooledOn(db, b, L) ? L : ""; }
  // [{id, tx (the payment, or null if it's gone), from (the recorded month's start), end, amount}]
  function poolLate(db, b) {
    return memo(db, "plate|" + b.id, function () {
      var fz = poolFrozen(db, b), want = dict(), whereFrom = dict(), live = dict(), txs = dict(), takenAll = dict(), out = [], ids = [];
      var add = function (id) { if (want[id] === undefined && live[id] === undefined) ids.push(id); };
      // what the records already counted, by payment: in its own month, or taken late into a later one
      fz.forEach(function (f) {
        var pd = f.v.paid && typeof f.v.paid === "object" ? f.v.paid : null;
        if (pd) Object.keys(pd).forEach(function (id) { add(id); want[id] = (want[id] || 0) + (+pd[id] || 0); whereFrom[id] = f; });
        var lt = f.v.late || {}; Object.keys(lt).forEach(function (id) { add(id); want[id] = (want[id] || 0) + (+lt[id] || 0); });
        var lf = f.v.lateFrom || {}; Object.keys(lf).forEach(function (k) { takenAll[k] = (takenAll[k] || 0) + (+lf[k] || 0); });
      });
      // what's there now, dated in a recorded month
      poolTx(db, b).forEach(function (x) { var f = frozenAt(db, b, x.date); if (!f) return; add(x.id); live[x.id] = (live[x.id] || 0) + (+x.amount || 0); txs[x.id] = x; whereFrom[x.id] = f; });
      ids.forEach(function (id) {
        var f = whereFrom[id]; if (f && !(f.v.paid && typeof f.v.paid === "object")) return;   // (by the total, below)
        var d = round((live[id] || 0) - (want[id] || 0));
        if (Math.abs(d) > 0.004) out.push({id: id, tx: txs[id] || null, from: f ? f.start : "", end: f ? addDays(f.next, -1) : "", amount: d});
      });
      // (a record without its payments: by the total)
      fz.forEach(function (f) {
        if (f.v.paid && typeof f.v.paid === "object") return;
        var tot = 0; poolTx(db, b).forEach(function (x) { if (x.date >= f.start && x.date < f.next) tot += +x.amount || 0; });
        var d = round(tot - (+f.v.actual || 0) - (takenAll[f.start] || 0));
        if (Math.abs(d) > 0.004) out.push({id: "#" + f.start, tx: null, from: f.start, end: addDays(f.next, -1), amount: d});
      });
      return out;
    });
  }
  // one bills month: {bill, start, next, end (its last day), date (the estimate's day, "" with none), occKey, estimate,
  // actual, payments, late (late from recorded months, counted in it), left (below 0: gone over), partner, back (to your
  // partner), owes (your partner's share of going over), keep (your share of what's left), mineOver (your share of going
  // over), closed, frozen, key, account}. A recorded month lists what it had then: its payments, and the late it took.
  function poolKeeps(b) { return String(b && b.leftover || "") === "keep"; }
  function poolMonth(db, b, s) {
    return memo(db, "pm|" + b.id + "|" + s, function () {
      var fz = poolFrozen(db, b).filter(function (x) { return x.start === s; })[0];
      var e = fz ? fz.next : poolNext(b, s), est = 0, at = "", occKey = "", act = 0, pays = [], late = [];
      // the estimate scheduled in this month (whatever day a weekend moves it to)
      occurrences(db, b, addDays(s, -20), addDays(e, 20)).forEach(function (o) { if (o.sched >= s && o.sched < e) { est += o.amount; if (!at) { at = o.date; occKey = o.key; } } });
      if (fz && fz.v.paid && typeof fz.v.paid === "object") {
        var byId = dict(); poolTx(db, b).forEach(function (x) { byId[x.id] = x; });
        Object.keys(fz.v.paid).forEach(function (id) { var x = byId[id]; pays.push({id: id, date: x ? x.date : s, note: x ? x.note : "", account: x ? x.account : "", amount: round(+fz.v.paid[id] || 0), gone: !x}); });
        Object.keys(fz.v.late || {}).forEach(function (id) { var x = byId[id], f0 = x ? frozenAt(db, b, x.date) : null; late.push({id: id, tx: x || null, from: f0 ? f0.start : "", end: f0 ? addDays(f0.next, -1) : "", amount: round(+fz.v.late[id] || 0)}); });
        pays.sort(function (a, c) { return a.date < c.date ? -1 : 1; });
      } else {
        poolTx(db, b).forEach(function (x) { if (x.date >= s && x.date < e) { pays.push(x); act += +x.amount || 0; } });
        if (!fz && poolLateTo(db, b) === s) poolLate(db, b).forEach(function (x) { late.push(x); act += x.amount; });
      }
      est = round(est); act = round(act);
      // your partner's share of what it really came to, less their share of the estimate (+ they owe more, - money back),
      // with the split it had on the estimate's day
      var q = b.split ? partnerOf(db, b.person) : "", when = at || s;
      var theirs = q ? round(round(shareOf(db, b.split, q, act, b.person, when)) - round(shareOf(db, b.split, q, est, b.person, when))) : 0, left = round(est - act);
      var m = {bill: b, start: s, next: e, end: addDays(e, -1), date: at, occKey: occKey, estimate: est, actual: act, payments: pays, late: late, left: left, partner: q,
        back: round(Math.max(0, -theirs)), owes: round(Math.max(0, theirs)), keep: left > 0 ? round(Math.max(0, left + Math.min(0, theirs))) : 0, mineOver: left < 0 ? round(Math.max(0, -left - Math.max(0, theirs))) : 0,
        closed: !!fz || (!!db.today && e <= db.today), frozen: !!fz, key: "pool:" + b.id + ":" + s, account: b.account || mainOf(db, b.person)};
      // a frozen month is what was recorded when it ended
      if (fz) ["estimate", "actual", "back", "owes", "keep", "mineOver"].forEach(function (k) { if (fz.v[k] !== undefined && !isNaN(+fz.v[k])) m[k] = round(+fz.v[k]); });
      if (fz) m.left = round(m.estimate - m.actual);
      // (a bill set so what's left stays in its pot, for something you share like a holiday: nothing goes back, it's all kept)
      if (poolKeeps(b) && m.back > 0.004) { m.keep = round(m.keep + m.back); m.back = 0; }
      return m;
    });
  }
  // what the sheet records for a month once it's over (settings "pool:<bill>:<start>", as JSON)
  function poolRecord(m) {
    var paid = {}, late = {}, lateFrom = {};
    m.payments.forEach(function (x) { paid[x.id] = round((paid[x.id] || 0) + (+x.amount || 0)); });
    (m.late || []).forEach(function (x) { if (x.id.charAt(0) !== "#") late[x.id] = round((late[x.id] || 0) + x.amount); else lateFrom[x.from] = round((lateFrom[x.from] || 0) + x.amount); });
    var v = {next: m.next, estimate: m.estimate, actual: m.actual, back: m.back, owes: m.owes, keep: m.keep, mineOver: m.mineOver, paid: paid};
    if (Object.keys(late).length) v.late = late;
    if (Object.keys(lateFrom).length) v.lateFrom = lateFrom;
    return v;
  }
  // the months of a person's pooled bills that are over and not recorded yet, by a date (two days after a month ends,
  // so a payment the bank shows a day late is in it): [{bill, month, key, value}]. It waits (up to 10 days after the
  // month) while a payment from the bill's pot dated in the month is still to be checked, or the bank (lastSync: the
  // day it was last read, when there's a bank) hasn't been read since the day after the month ended (a Monzo approval
  // running out, say), so what comes in then is in its own month rather than late.
  function poolToFreeze(db, p, date, lastSync) {
    var out = [];
    db.bills.forEach(function (b) {
      if (b.person !== p || !poolOn(db, b)) return;
      poolMonths(db, b, "2000-01-01", date).forEach(function (m) {
        if (m.frozen || addDays(m.next, 2) > date || !poolCounts(db, m)) return;
        if (date < addDays(m.next, 10)) {
          if (lastSync && lastSync < addDays(m.next, 1)) return;
          if (db.transactions.some(function (x) { return x.person === p && toBool(x.review) && x.account === m.account && x.date >= m.start && x.date < m.next; })) return;
        }
        out.push({bill: b.id, month: m.start, key: m.key, value: JSON.stringify(poolRecord(m))});
      });
    });
    return out;
  }
  // the bills months that overlap [from, to), oldest first: the frozen ones, then the live ones
  function poolMonths(db, b, from, to) {
    var out = [];
    poolFrozen(db, b).forEach(function (x) { if (x.next > from && x.start < to) out.push(poolMonth(db, b, x.start)); });
    var L = poolLive(db, b); if (!L || to <= L) return out;
    var s0 = from <= L ? L : poolStart(b, from) ? maxS(L, poolStart(b, from)) : poolOnFrom(b, from);
    for (var s = s0, guard = 0; s && s < to && guard < 2000; guard++) { out.push(poolMonth(db, b, s)); s = poolOnFrom(b, poolNext(b, s)); }
    return out;
  }
  // whether a month is settled up (it has an estimate, or real bills, in tracked time)
  function poolCounts(db, m) { var st = startOf(db, m.bill.person); return (m.estimate > 0.004 || Math.abs(m.actual) > 0.004) && (m.date ? m.date >= st : m.end >= st); }
  // the day a bills month's reserve (the estimate not paid yet) is counted as going out: the estimate's day, or once
  // that's gone by and the month isn't over, tomorrow (it's still to come). A month that's over has none.
  function poolReserve(db, m) {
    if (m.closed || !m.date || m.date < startOf(db, m.bill.person)) return null;
    var amt = round(Math.max(0, m.estimate - m.actual)); if (!(amt > 0.004)) return null;
    return {date: db.today ? maxS(m.date, addDays(db.today, 1)) : m.date, amount: amt};
  }
  // the reserves going out in [from, to)
  function poolFlows(db, b, from, to) {
    var out = [], lo = db.today && db.today < from ? db.today : from;
    poolMonths(db, b, addDays(lo, -40), to).forEach(function (m) { var r = poolReserve(db, m); if (r && r.date >= from && r.date < to) out.push({date: r.date, amount: r.amount, key: m.key}); });
    return out;
  }
  // The plan counts each estimate in the pay period its day falls in. So for a pay period starting on a date, the
  // balance the day before (real payments, and the reserves counted by then) is put the plan's way, for each pot:
  // payments already made from a bills month whose estimate is in this period were paid from that estimate (they don't
  // make the pot short), and what an earlier period's estimate still has to pay, until its bills month is over, isn't
  // spare. [{account, amount}] to add to the balances.
  function poolBook(db, p, from) {
    var out = [], dayBefore = addDays(from, -1), st = startOf(db, p);
    db.bills.forEach(function (b) {
      if (b.person !== p || !poolOn(db, b)) return;
      poolMonths(db, b, addDays(from, -70), from).forEach(function (m) {
        if (!m.date || m.date < st || m.next <= from) return;
        var before = 0; m.payments.forEach(function (x) { if (x.date < from) before += +x.amount || 0; }); (m.late || []).forEach(function (x) { before += x.amount; });
        var r = poolReserve(db, m), counted = r && r.date <= dayBefore ? r.amount : 0, amt = 0;
        if (m.date >= from) amt = Math.min(Math.max(0, before), m.estimate);
        else amt = -Math.max(0, Math.max(0, m.estimate - before) - counted);
        if (Math.abs(amt) > 0.004) out.push({account: m.account, amount: round(amt)});
      });
    });
    return out;
  }
  // what's left of your pooled bills' months that ended in (after, upTo], by pot: it stays there and counts towards
  // the next payday (so less goes in, and more to whatever is left). {account: {amount, names, start, end}}
  function poolLeftIn(db, p, after, upTo) {
    var out = dict();
    db.bills.forEach(function (b) {
      if (b.person !== p || !poolOn(db, b)) return;
      poolMonths(db, b, addDays(after, -40), upTo).forEach(function (m) {
        if (!(m.next > after && m.next <= upTo && m.closed && poolCounts(db, m) && m.left > 0.004)) return;
        var x = out[m.account] = out[m.account] || {amount: 0, names: [], start: m.start, end: m.end};
        x.amount = round(x.amount + m.left); if (x.names.indexOf(b.name) < 0) x.names.push(b.name); x.start = minS(x.start, m.start); x.end = maxS(x.end, m.end);
      });
    });
    return out;
  }
  // the pooled bills you can see that are yours or shared with you, and what goes out for one in [from, to) (real
  // payments, and the reserve still to go)
  function pools(db, p) { return db.bills.filter(function (b) { return poolOn(db, b) && (b.person === p || (b.split && partnerOf(db, b.person) === p)); }); }
  function poolOut(db, b, from, to) {
    var t = 0;
    poolTx(db, b).forEach(function (x) { if (x.date >= from && x.date < to && pooledOn(db, b, x.date)) t += +x.amount || 0; });
    poolFlows(db, b, from, to).forEach(function (f) { t += f.amount; });
    return round(t);
  }

  // ---------- the plan for one pay period ----------
  // lines: {kind: in|bill|spend|save|topup|remainder, name, amount, account, date, id}
  // a yearly cost adds {kind: "save", setAside: true, bill, name: "Set aside for …", amount, account, due} each pay
  // period until it's due, and {kind: "in", setAside: true, bill, name: "Saved up for …"} when it lands
  function savingFlexible(db,p,date) {
    var history=[]; try{history=JSON.parse(setting(db,p,"saving.flexHistory","[]"));}catch(e){}
    if(!Array.isArray(history))history=[];
    var old=setting(db,p,"saving.flexFrom","");
    if(!history.length&&isIso(old))history=[{from:old,on:true}];
    var result={from:"",on:false}; history.filter(function(x){return x&&isIso(x.from)&&x.from<=date;}).sort(function(a,b){return a.from<b.from?-1:a.from>b.from?1:0;}).forEach(function(x){result={from:x.from,on:x.on===true};});
    return result;
  }
  function planFor(db, p, per, noTopup) { return memo(db, "plan|" + p + "|" + per.start + "|" + per.next + "|" + (noTopup ? 1 : 0), function () { return plan0(db, p, per, noTopup); }, function () { return planFor(db, p, per, true); }); }
  function plan0(db, p, per, noTopup) {
    var lines = [], partner = partnerOf(db, p), main = mainOf(db, p), st = startOf(db, p), from = per.start, to = per.next;
    var live = function (d) { return d >= st; };
    db.income.filter(function (i) { return i.person === p; }).forEach(function (i) {
      occurrences(db, i, from, to).forEach(function (o) {
        if (!live(o.date)) return;
        lines.push({kind: "in", name: i.name, amount: o.amount, account: i.account || main, date: o.date, id: i.id, occ: o.key, isPay: i.isPay, actual: !!o.actual});
        // money paid straight into a savings account (say, family topping up a LISA) is saved, not spendable
        if (i.account && i.account !== main && savingKind(db, i.account)) lines.push({kind: "save", name: i.name, amount: o.amount, account: i.account, date: o.date, id: i.id, direct: true});
      });
    });
    db.transfers.forEach(function (t) {
      occurrences(db, t, from, to).forEach(function (o) {
        if (!live(o.date)) return;
        if (t.to === p) lines.push({kind: "in", name: person(db, t.from).name + ": " + (t.name || t.purpose || "transfer"), amount: o.amount, account: t.toAccount || main, date: o.date, id: t.id, occ: o.key});
        if (t.from === p) lines.push({kind: "bill", name: (t.name || t.purpose || "Transfer") + " (to " + person(db, t.to).name + ")", amount: o.amount, account: t.fromAccount || main, date: o.date, id: t.id, occ: o.key, transfer: true});
      });
    });
    // (a pooled estimate counts here as it always did: its real payments aren't in the plan)
    db.bills.filter(function (b) { return b.person === p; }).forEach(function (b) { var on = poolOn(db, b); occurrences(db, b, from, to).forEach(function (o) { if (live(o.date)) lines.push({kind: "bill", name: b.name, amount: o.amount, account: b.account || main, date: o.date, id: b.id, occ: o.key, category: b.category, split: b.split, pool: on && pooledOn(db, b, o.sched), sched: o.sched}); }); });
    // (in Budgie 2, your share of your partner's shared bills in this pay period that your regular payments for them don't
    // cover: it's owed once its month is over, so it's kept for from the bill's day, like a bill of your own)
    if (db.byBalance && partner) { var sb = sharedBuild(db, p, from, to); if (sb > 0.004) lines.push({kind: "bill", name: "Shared bills, more than your regular payments cover", amount: sb, account: main, id: "sharedbuild", sharedBuild: true}); }
    var directGoals = goalDirect(db, p), directSince = directGoals.reduce(function (m, x) { return x.since < m ? x.since : m; }, "9999-12-31");
    db.loans.forEach(function (l) {
      loanDue(db, l, from, to).forEach(function (r) {
        if (!live(r.date)) return;
        if (l.borrower === p) lines.push({kind: "bill", name: "Pay " + person(db, l.lender).name + " back: " + l.name, amount: r.amount, account: main, date: r.date, id: l.id, loan: true});
        // a repayment lands in the lender's main account, as the payment logged for it does (whichever account the loan
        // was paid from), so payday still moves what the other pots need
        // (with a goal set to take repayments straight away, what is paid back goes to the goal once it's in, so it isn't in the plan)
        if (l.lender === p && !(directGoals.length && r.date >= directSince && !spareRules(db, p, r.date))) lines.push({kind: "in", name: person(db, l.borrower).name + " pays back: " + l.name, amount: r.amount, account: main, date: r.date, id: l.id, loan: true});
      });
    });
    if (per.opening) {
      var ob = startBalances(db, p), opening = 0;
      accountsOf(db, p).forEach(function (a) { if (a.kind === "main" || (a.kind === "pot" && !a.fallback)) opening += ob[a.id] || 0; });
      if (opening) lines.push({kind: "in", name: "In your account and " + (person(db, p).potWord || "pot") + "s when you started", amount: round(opening), account: main, date: st, id: "opening"});
    }
    var bud = budgetsOf(db, p, per), remainder = null;
    bud.forEach(function (b) {
      if (b.mode === "remainder") { remainder = b; return; }
      if (per.opening && b.mode === "saving") return;   // the opening part-period runs on the balances you started with
      var amt = budgetAmount(db, b, per); if (!amt) return;
      lines.push({kind: b.mode === "saving" ? "save" : "spend", name: b.name, amount: amt, account: b.account || main, id: b.id, mode: b.mode || "daily"});
    });
    if (!noTopup) {
      // puts back what the fallback pot really paid out last period: covers for going over, and a ticked payday cover
      var fb = fallbackOf(db, p), pvT = fb ? prevPeriod(db, p, per) : null, top = 0;
      if (pvT && pvT.start < from && pvT.next > st) {
        reimbursements(db, p, pvT, addDays(pvT.next, -1)).forEach(function (g) { if (g.kind === "over" && g.from === fb) top += Math.min(g.amount, ticked(db, p, g.key) + (g.bank || 0)); });
        // (by person: you can both be paid on the same day, and the key doesn't say whose pay it was)
        if (pvT.pay && !pvT.opening) top += db.moveKeysBy[p + "|pay:" + pvT.start + ":cover"] || 0;
        // and what it really put into a pot that would have run short before a payment (a ticked move to fill it), or
        // back into a pot for your partner's share of something it paid, until you settled up
        db.moves.forEach(function (m) { if (!m.dup && m.person === p && m.from === fb && /^(fill|lent):/.test(m.key || "") && m.date >= pvT.start && m.date < pvT.next) top += +m.amount || 0; });
        // (or made in the bank another way, through the main account say: what the bank moved out of it that period, less
        // what went back in, the same as a ticked move)
        // (in Budgie 2, a move ticked on Home with "I've done these", without a bank, is the same: Pots asked for it)
        var bnk = 0, ownKey = db.byBalance ? /^(bank|check):/ : /^bank:/; db.moves.forEach(function (m) { if (m.dup || m.person !== p || !ownKey.test(m.key || "") || m.date < pvT.start || m.date >= pvT.next) return; if (m.from === fb) bnk += +m.amount || 0; if (m.to === fb) bnk -= +m.amount || 0; });
        if (bnk > 0.004) top += bnk;
        // and what last payday's move into it came up short of (or over), once it was ticked: spending from before then
        // logged after it was moved (its cover is asked for, but that payday's top-up was already done), say
        var tk = pvT.pay && !pvT.opening ? db.moveKeysBy[p + "|pay:" + pvT.start + ":" + fb] || 0 : 0;
        if (tk > 0.004) { var mfb = payday(db, p, pvT).moves.filter(function (m) { return m.to === fb; })[0]; top += (mfb ? mfb.amount : 0) - tk; }
      }
      top = round(top);
      if (top > 0.004) lines.push({kind: "topup", name: "Top up " + accName(db, fb), amount: top, account: fb, id: "topup"});
    }
    // money already sitting in a pot when the period starts (bills came in cheaper, a pot topped up early) counts
    // towards that pot's needs; a pot that ended short gets caught up; what's left in the main account carries
    // into the new month. Worked out once the period has started, and estimated for the next payday.
    var pv0 = db.today && from > db.today ? prevPeriod(db, p, per) : null, upcoming = !!(pv0 && pv0.start <= db.today);
    // money saved into a pot for something later (a sinking fund) is kept for that pot's bills, carried from period to period
    var pvR = per.opening ? null : prevPeriod(db, p, per), prevPl = pvR && pvR.start < from && pvR.next > st ? planFor(db, p, pvR) : null;
    // saIn: what's been set aside so far for each yearly cost (by bill), kept apart from the saving-budget reserve
    var resIn = prevPl ? (prevPl.reserveOut || dict()) : dict(), saIn = prevPl ? (prevPl.setAside || dict()) : dict(), reserveOut = dict(), setOut = dict(), saShort = dict();
    var potOk = function (id) { var a = db.byId[id]; return a && a.owner === p && a.kind === "pot" && !a.fallback; };
    Object.keys(resIn).forEach(function (id) { reserveOut[id] = resIn[id]; });
    var est = !per.opening && from >= st && (!db.today || from <= addDays(db.today, 1) || upcoming), bal = dict(), keepOf = function () { return 0; }, keepBud = keepOf, owe = 0;
    if (est) {
      var first = from === st, dayBefore = addDays(from, -1), pv = prevPeriod(db, p, per), bst = !first && pv && pv.start < from ? budgetState(db, p, pv) : dict();
      bal = Object.assign(dict(), first ? startBalances(db, p) : balances(db, dayBefore));
      poolBook(db, p, from).forEach(function (x) { if (bal[x.account] !== undefined) bal[x.account] = round(bal[x.account] + x.amount); });
      var foldHeld = function () { accountsOf(db, p).forEach(function (a) { var h = holdOf(db, a.id); if (h && bal[h] !== undefined) { bal[a.id] = round((bal[a.id] || 0) + bal[h]); bal[h] = 0; } }); };
      // what each budget keeps in its pot: what carries over, and before payday whatever is still left to spend
      // (including "whatever is left" budgets, which can still be spent until payday)
      // (what carries over is only kept for a budget still running in this pay period: one that has ended carries nothing in)
      keepOf = function (accId) { var k = 0; Object.keys(bst).forEach(function (id) { var s = bst[id]; if ((s.budget.account || main) !== accId || s.budget.mode === "saving") return; var co = activeIn(s.budget, per) ? s.carryOut || 0 : 0; k += upcoming ? Math.max(co, s.left !== undefined ? s.left : (s.avail || 0) - (s.spent || 0), 0) : co; }); return k; };
      // what you owe your partner when the period starts stays in the main account (where settling up happens), rather
      // than counting as left over: so settling up after payday doesn't take it from this month's budgets
      owe = partnerOf(db, p) && !first ? Math.max(0, -owedAt(db, p, dayBefore)) : 0; keepBud = keepOf;
      // (in Budgie 2, and your share of the shared bills in the month that's going, that your regular payments don't cover:
      // it's owed on the 1st, so it isn't left over either)
      if (db.byBalance && partnerOf(db, p) && !first) owe = sharedAhead(db, p, dayBefore, dayBefore).total;
      // (and in Budgie 2, pay that looks like it came early, not said to be the pay yet, is next pay month's: the pay is
      // counted once, as the pay, as Pots keeps it in Main for then)
      var earlyKeep = dict(); if (db.byBalance) earlyPayIn(db, p, dayBefore).forEach(function (e) { earlyKeep[e.account] = round((earlyKeep[e.account] || 0) + e.amount); });
      // (and money lent by someone outside Budgie that Pots keeps in Main for what it's for, while it's still kept then)
      var lentKeep = 0; if (db.byBalance && upcoming) { var pcL = potCheck(db, p, db.today), lentThen = 0; lentFor(db, p, dayBefore).forEach(function (x) { lentThen += x.amount; }); if (pcL && pcL.lent > 0.004) lentKeep = round(Math.min(pcL.lent, lentThen)); }
      // (and in Budgie 2, the buffer your spare rules keep in Main: Pots keeps it there on payday, so it isn't left over)
      var bufKeep = 0; if (db.byBalance && !first) { var sr = spareRules(db, p, from); if (sr) bufKeep = round(Math.max(0, +sr.buffer || 0)); }
      keepOf = function (accId) { return keepBud(accId) + (accId === main ? owe + lentKeep + bufKeep : 0) + (earlyKeep[accId] || 0); };
      // moves still on the To do count as done, so a forgotten tick doesn't ask for the money twice;
      // but a balance checked on or after the move already includes it, so that side is left alone
      var vd=dict(),vbank=dict(),vtime=dict();db.valuations.forEach(function(v){if(v.date<=dayBefore&&(v.date>(vd[v.account]||"")||v.date===vd[v.account]&&(+v.updated||0)>=(vtime[v.account]||0))){vd[v.account]=v.date;vtime[v.account]=+v.updated||0;vbank[v.account]=/^bk-/.test(String(v.id));}});
      var pendMove = function (from2, to2, amt, when, pendingBankDay) {
        if (bal[from2] !== undefined && (!(vd[from2] >= when) || pendingBankDay && vbank[from2] && vd[from2] >= when)) bal[from2] = round(bal[from2] - amt);
        if (bal[to2] !== undefined && (!(vd[to2] >= when) || pendingBankDay && vbank[to2] && vd[to2] >= when)) bal[to2] = round(bal[to2] + amt);
      };
      // Budgie 2 (Pots): the balances are the truth. Its moves are worked out from what each pot really has, never from the
      // old To do's payday moves, so none of those count as made or still to come. For the next payday, the moves Pots
      // asks for now (not made yet) are counted as made: that's where the money will be once you've made them
      if (db.byBalance) {
        if (upcoming) { var pcN = potCheck(db, p, db.today); if (pcN && !pcN.waiting) pcN.moves.forEach(function (m) { if (bal[m.from] !== undefined) bal[m.from] = round(bal[m.from] - m.amount); if (bal[m.to] !== undefined) bal[m.to] = round(bal[m.to] + m.amount); });
          // (a card's repayment before then, Monzo Flex's say, takes what's owed on the card, which is what Pots has its pot
          // hold now: not the repayment's estimate, which would leave the pot a few pence over or under on payday)
          if (pcN && !pcN.waiting) pcN.accounts.forEach(function (c) {
            if (c.role !== "credit") return;
            var pb = db.bills.filter(function (b) { return b.person === p && b.creditAccount === c.id; })[0], pa = pb && (pb.account || main); if (!pb || bal[pa] === undefined) return;
            var o = occurrences(db, pb, addDays(db.today, 1), from).filter(function (x) { return !x.paid && !x.skipped && x.date > db.today && x.date <= dayBefore; })[0]; if (!o) return;
            var dlt = round((+o.amount || 0) - (c.owed || 0)); bal[pa] = round(bal[pa] + dlt); if (bal[c.id] !== undefined) bal[c.id] = round(bal[c.id] - dlt);
          });
          // (a bill due by today that hasn't gone yet, a late one say, which Pots still keeps the money for, is paid before
          // then, as Pots expects: it's taken off the pot that holds it, as a bill still to come is. Before, Plan counted
          // that money as already in the pot for next month. A pooled bill's month is in the balances already)
          if (pcN && !pcN.waiting) pcN.accounts.forEach(function (c) {
            (c.needs || []).forEach(function (n) { if (n.kind === "bill" && !n.pool && n.date && n.date <= db.today && bal[c.id] !== undefined) bal[c.id] = round(bal[c.id] - n.amount); });
          });
        }
      }
      // (a move ticked from payday on, say last month's on payday morning, isn't in the balance the day before, so it
      // still counts as one to do: ticking it doesn't change this month's plan)
      else if (!first) trackedBefore(db, p, from).forEach(function (pk) {
        if (pk.start >= from || pk.next <= st) return;
        // (a move already made in the bank, as a loose move in that pay period, is in the balance already: not still to come)
        var rbk = reimbursements(db, p, pk, minS(dayBefore, addDays(pk.next, -1))), tkn = dict();
        rbk.forEach(function (g) { (g.bankIds || []).forEach(function (id) { tkn[id] = true; }); });
        if (pk.pay && !pk.opening) {
          var pdk = payday(db, p, pk);
          pdk.moves.forEach(function(m){var tb=tickedBefore(db,p,"pay:"+pk.start+":"+m.to,from),left=round(m.amount-(tb||payMadeFor(db,p,m.from,m.to,pk.start,dayBefore,tkn)));if(left>0.004&&!takeLoose(db,p,tkn,m.from,m.to,left,pk.start,dayBefore))pendMove(m.from,m.to,left,pk.start,true);});
          pdk.later.forEach(function (m) { var left = round(m.amount - tickedBefore(db, p, m.key, from)); if (left > 0.004 && !takeLoose(db, p, tkn, m.from, m.to, left, pk.start, dayBefore)) pendMove(m.from, m.to, left, m.date, true); });
        }
        rbk.forEach(function (g) {
          var left=round(g.amount-tickedBeforeG(db,p,g,from)-(g.bank||0));
          // An unresolved refund belongs after the opening snapshot, even when its
          // purchase was on that snapshot's day. A balance is not evidence it was repaid.
          // Don't invent fallback cash for an overspend that Main already funds.
          if(g.kind==="over"&&g.to===main&&!ticked(db,p,g.key)&&!(g.bank>0)&&(bal[main]||0)>=0)return;
          // (and with Main under, only what puts it back to nothing, as far as the pot that covers it has it)
          if(g.kind==="over"&&g.to===main&&!ticked(db,p,g.key)&&!(g.bank>0))left=round(Math.min(left,Math.max(0,-(bal[main]||0)),Math.max(0,bal[g.from]||0)));
          if(left>0.004)pendMove(g.from,g.to,left,from);
        });
        // money sent straight to a goal that isn't moved yet is as good as moved: it isn't counted again as left over
        directItems(db, p, dayBefore).forEach(function (it) {
          if (it.date < pk.start || it.date >= pk.next) return;
          var left = round(it.amount - tickedBefore(db, p, it.key, from)); if (left > 0.004 && !takeLoose(db, p, tkn, it.from, it.to, left, pk.start, dayBefore)) pendMove(it.from, it.to, left, it.date, true);
        });
      });
      foldHeld();
    }
    // yearly costs (sinking funds). Each pay period puts by (next amount - set aside so far) / pay periods left until
    // it's due (this one included). In the period it lands, what was set aside pays it ("Saved up for …") and only
    // the rest comes from this pay, so the instalments add up to the bill once. Then the cycle starts again.
    // The money set aside is carried in plan.setAside (by bill), like the saving-budget reserve (fix #13), but kept
    // apart: it only ever pays its own bill. A pot can also have a saving budget of its own (say "Car fund"): both
    // are kept, and neither counts the other's money, so nothing is counted twice.
    var held = dict(), usedE = dict(), saDue = dict();
    if (!per.opening && from >= st) {
      var sab = setAsideBills(db, p), saReal = dict(), byAcc = dict();
      sab.forEach(function (b) { var acc = b.account || main; (byAcc[acc] = byAcc[acc] || []).push(b); });
      // once the period has started (or is next), only what's really in the pot counts as set aside
      Object.keys(byAcc).forEach(function (acc) {
        var tot = 0; byAcc[acc].forEach(function (b) { tot += saIn[b.id] || 0; });
        var f = est && tot > 0.004 ? Math.min(1, Math.max(0, round((bal[acc] || 0) - keepOf(acc))) / tot) : 1;
        byAcc[acc].forEach(function (b) { var v = round((saIn[b.id] || 0) * f); saReal[b.id] = v; if (v < (saIn[b.id] || 0) - 0.004) saShort[b.id] = round(saIn[b.id] - v); });
      });
      sab.forEach(function (b) {
        var acc = b.account || main, have = saReal[b.id] || 0, due = 0;
        lines.forEach(function (l) { if (l.kind === "bill" && l.id === b.id && !l.transfer && !l.loan && !l.catchup) due += l.amount; });
        if (due > 0.004) {
          var use = round(Math.min(have, due)); saDue[acc] = round((saDue[acc] || 0) + due);
          if (use > 0.004) lines.push({kind: "in", setAside: true, bill: b.id, name: "Saved up for " + b.name, amount: use, account: acc, id: "setaside:" + b.id, estimate: est && upcoming});
          usedE[acc] = round((usedE[acc] || 0) + use); held[acc] = round((held[acc] || 0) + use);
          return;   // anything over is released next period
        }
        held[acc] = round((held[acc] || 0) + have);
        var o = nextOcc(db, b, to); if (!o) return;
        var amt = round(Math.max(0, o.amount - have) / periodsUntil(db, p, per, o.date));
        if (amt > 0.004) lines.push({kind: "save", setAside: true, bill: b.id, name: "Set aside for " + b.name, amount: amt, account: acc, id: "setaside:" + b.id, due: o.date});
        setOut[b.id] = round(have + amt);
      });
    }
    if (est) {
      var pvL = prevPeriod(db, p, per), poolLeft = poolLeftIn(db, p, pvL && pvL.start < from ? pvL.start : addDays(from, -31), from);
      accountsOf(db, p).forEach(function (a) {
        if (a.kind !== "pot" || a.fallback) return;
        var needs = 0, billNeeds = 0; lines.forEach(function (l) { if (l.kind !== "in" && l.account === a.id) { needs += l.amount; if (l.kind === "bill") billNeeds += l.amount; } });
        // money set aside for yearly costs is spoken for: it has paid its own bill above, and is kept for the rest.
        // The rest of a yearly cost (its last instalment) isn't paid from a saving budget's reserve either.
        needs -= usedE[a.id] || 0; billNeeds -= saDue[a.id] || 0;
        var spare = round((bal[a.id] || 0) - keepOf(a.id) - (held[a.id] || 0)), R = round(Math.min(resIn[a.id] || 0, Math.max(0, spare))), free = round(spare - R);
        // spare money counts towards anything the pot needs; the saved-up money only towards its bills
        var useFree = free > 0.004 ? Math.min(free, needs) : 0, billsLeft = Math.max(0, billNeeds - Math.max(0, useFree - (needs - billNeeds))), useR = Math.min(R, billsLeft);
        reserveOut[a.id] = round(R - useR);
        var got = round(useFree + useR);
        // (what's left of a pooled bill's month that ended since the last payday is part of it: said as that)
        var pl = poolLeft[a.id], plAmt = pl ? round(Math.min(pl.amount, got)) : 0;
        if (got > 0.004) lines.push({kind: "in", name: "Already in " + a.name, amount: got, account: a.id, id: "already", already: true, estimate: upcoming, poolLeft: plAmt > 0.004 ? {amount: plAmt, names: pl.names, start: pl.start, end: pl.end} : null});
        else if (spare < -0.004) lines.push({kind: "bill", name: "Catch up " + a.name, amount: round(-spare), account: a.id, id: "catchup", catchup: true, estimate: upcoming});
      });
      if (bal[main] !== undefined) {
        var left0 = round(bal[main] - keepOf(main) - (held[main] || 0));
        if (left0 > 0.004) lines.push({kind: "in", name: "Left in " + accName(db, main) + " from last month", amount: left0, account: main, id: "leftover", leftover: true, estimate: upcoming});
        else if (left0 < -0.004) lines.push({kind: "bill", name: "Catch up " + accName(db, main), amount: round(-left0), account: main, id: "catchup", catchup: true, estimate: upcoming});
      }
    }
    // Effective-dated adaptation never rewrites an earlier pay period or reverses a recorded allocation.
    var adjustments = [], flexible = savingFlexible(db,p,per.start);
    if (flexible.on && !per.opening) {
      var deficit = round(lines.reduce(function (n, l) { return n + (l.kind === "in" ? -l.amount : l.amount); }, 0)), allocated = dict(), scheduledMoves = dict();
      db.bills.forEach(function(b){if(b.person===p&&b.toAccount)occurrences(db,b,per.start,per.next).forEach(function(o){if(o.moveId)scheduledMoves[o.moveId]=true;});});
      db.moves.forEach(function (m) { if (!m.dup && !scheduledMoves[m.id] && m.person === p && m.date >= per.start && m.date < per.next && m.from === main) allocated[m.to] = round((allocated[m.to] || 0) + m.amount); });
      lines.slice().reverse().forEach(function (l) {
        if (!(deficit > 0.004) || l.kind !== "save" || l.direct || l.setAside || l.remainder) return;
        var floor = Math.min(l.amount, allocated[l.account] || 0); allocated[l.account] = Math.max(0, (allocated[l.account] || 0) - floor);
        var cut = round(Math.min(deficit, Math.max(0, l.amount - floor)));
        if (cut > 0.004) { l.requested = l.amount; l.amount = round(l.amount - cut); deficit = round(deficit - cut); adjustments.push({id:l.id, name:l.name, requested:l.requested, amount:l.amount, reduction:cut}); }
      });
    }
    var lisaCuts=capLisaLines(db,p,per,lines);lisaCuts.forEach(function(x){adjustments.push(x);});
    lines.forEach(function (l) { if (l.kind === "save" && !l.setAside && potOk(l.account)) reserveOut[l.account] = round((reserveOut[l.account] || 0) + l.amount); });
    Object.keys(reserveOut).forEach(function (id) { if (!potOk(id) || !(reserveOut[id] > 0.004)) delete reserveOut[id]; });
    Object.keys(setOut).forEach(function (id) { if (!(setOut[id] > 0.004)) delete setOut[id]; });
    var tin = 0, tout = 0;
    lines.forEach(function (l) { if (l.kind === "in") tin += l.amount; else tout += l.amount; });
    var left = round(tin - tout);
    if (per.opening && remainder && savingKind(db, remainder.account)) left = 0;
    // keptMain: what's already in the main account for its budgets when the period starts (what they carry over), on top
    // of what this pay gives them
    var res = {period: per, lines: lines, totalIn: round(tin), totalOut: round(tout), remainder: Math.max(0, round(left)), shortfall: left < 0 ? round(-left) : 0, remainderBudget: remainder, opening: !!per.opening, reserveOut: reserveOut, setAside: setOut, setAsideShort: saShort, keptMain: est && bal[main] !== undefined ? round(Math.max(0, keepBud(main))) : 0, owe: round(owe || 0)};
    if (remainder) lines.push({kind: remainder.account && (db.byId[remainder.account] || {}).kind !== "main" && /saving|isa|lisa|pension/.test((db.byId[remainder.account] || {}).kind) ? "save" : "spend", name: remainder.name, amount: res.remainder, account: remainder.account || main, id: remainder.id, mode: "remainder", remainder: true});
    var sum = function (k) { var t = 0; lines.forEach(function (l) { if (l.kind === k) t += l.amount; }); return round(t); };
    res.adjustments = adjustments;
    res.totals = {in: sum("in"), bills: sum("bill"), spend: sum("spend"), save: round(sum("save") + sum("topup"))};
    return res;
  }

  // ---------- loans ----------
  // the money lent itself, seen going from the lender to the borrower (the bank feed's): not a repayment, not settling up
  function payout(s) { return /^loan:.+:out$/.test(String(s.key || "")); }
  function loanPaid(db, l, upTo) {
    var t = 0; db.settlements.forEach(function (s) { if (s.loan === l.id && !payout(s) && (!upTo || s.date <= upTo)) t += (s.from === l.lender && s.to === l.borrower ? -1 : 1) * (+s.amount || 0); }); return round(t);
  }
  // planned repayments: repay amount on repayDay each month from repayFrom until cleared; settled ones marked.
  // A payment ticked for one repayment (its key names the loan and that date) pays that one; anything else (paid
  // early in one go, or more than that repayment) pays the earliest still owed. So ticking this month's while last
  // month's is still owed leaves last month's in To do (it's never hidden by this month's key).
  function loanPlan(db, l) {
    var out = [], left = +l.amount || 0, paid = loanPaid(db, l), rp = +l.repay || 0;
    if (!rp || !l.repayFrom) return out;
    var dates = scheduleDates({unit: "month", on: l.repayDay || +l.repayFrom.slice(8, 10), start: l.repayFrom}, l.repayFrom, addDays(l.repayFrom, 3660));
    var own = Object.create(null);
    db.settlements.forEach(function (s) { if (s.loan === l.id && s.key && !payout(s) && +s.amount > 0) own[s.key] = (own[s.key] || 0) + (+s.amount); });
    for (var i = 0; i < dates.length && left > 0.004; i++) {
      var a = Math.min(rp, left), key = "loan:" + l.id + ":" + dates[i], mine = Math.min(a, own[key] || 0); left -= a;
      if (mine) own[key] -= mine;
      out.push({date: dates[i], amount: round(a), covered: mine, key: key});
    }
    var credit = paid; out.forEach(function (r) { credit -= r.covered; });
    out.forEach(function (r) {
      var more = Math.min(r.amount - r.covered, Math.max(0, credit)); credit -= more;
      var covered = r.covered + more; delete r.covered;
      r.paid = covered >= r.amount - 0.004; r.left = round(r.amount - covered);
    });
    return out;
  }

  // the repayments due in [from, to) that still need paying when that time starts: what was paid back before then
  // (on time, or early in one go) counts against the earliest repayments first, so money paid back early isn't
  // planned to come out (or come in) again
  function loanDue(db, l, from, to) {
    var credit = loanPaid(db, l, addDays(from, -1)), out = [];
    loanPlan(db, l).forEach(function (r) {
      var c = Math.min(r.amount, Math.max(0, credit)), a = round(r.amount - c); credit -= c;
      if (r.date >= from && r.date < to && a > 0.004) out.push({date: r.date, amount: a, key: r.key});
    });
    return out;
  }

  // ---------- money flows and balances ----------
  // every flow in or out of an account in (after, upTo]: {date, account, amount (+ in / - out), what}
  function flows(db, after, upTo) { return memo(db, "fl|" + after + "|" + upTo, function () { return fl0(db, after, upTo); }); }
  // the payment logged as a bill's receipt for one date (the first, as the payments are listed), found from one list made
  // once per load, not by going through every payment for every date of every bill (a few years of bank-fed payments
  // made that most of the work of a balance)
  function billReceipt(db, b, orig) {
    var by = memo(db, "billrc", function () { var m = dict(); db.transactions.forEach(function (x) { if (!x.isBillPayment) return; var k = x.billId + "|" + x.billDate + "|" + x.person; if (!(k in m)) m[k] = x; }); return m; });
    return by[b.id + "|" + orig + "|" + b.person];
  }
  function fl0(db, after, upTo) {
    // upd: when a logged row was saved, so a balance checked earlier the same day doesn't swallow it
    // bank: it came from the bank feed (a balance the bank feed checked that day already has it in)
    var out = [], push = function (date, acc, amt, what, src, upd, bank, unseen) { if (acc && date > after && date <= upTo && amt) out.push({date: date, account: acc, amount: round(amt), what: what, src: src, upd: +upd || 0, bank: !!bank, unseen: !!unseen}); };
    var from = addDays(after, 1), to = addDays(upTo, 1);
    // (income the bank hasn't shown yet is marked: an account the bank reads doesn't have it until it does)
    db.income.forEach(function (i) { occurrences(db, i, from, to).forEach(function (o) { if (o.date >= startOf(db, i.person)) push(o.date, i.account || mainOf(db, i.person), o.amount, i.name, o.key, 0, false, !o.paid); }); });
    db.bills.forEach(function (b) {
      // a pooled estimate: only what's not been paid yet (the real payments are the money that goes out)
      var on = poolOn(db, b), acc = b.account || mainOf(db, b.person);
      occurrences(db, b, from, to).forEach(function (o) { if (o.date >= startOf(db, b.person) && !o.moveId && !(on && pooledOn(db, b, o.sched)) && !(o.via === "bank" && db.today && o.date > db.today)) { var receipt = billReceipt(db, b, o.orig); push(o.date, receipt ? receipt.account || mainOf(db, b.person) : acc, -o.amount, b.name, o.key, receipt && receipt.updated, !!(receipt && receipt.bankId)); if (b.toAccount) push(o.date, b.toAccount, o.amount, b.name, o.key); var credit = db.byId[b.creditAccount]; if (credit && credit.owner === b.person && credit.kind === "credit" && (!db.today || o.date > db.today || o.paid)) push(o.date, credit.id, o.amount, b.name, o.key); } });
      if (on) poolFlows(db, b, from, to).forEach(function (f) { push(f.date, acc, -f.amount, b.name, f.key); });
    });
    // (a regular payment between you paid in parts, early or late: the parts carry the money, so only what's still to
    // come of it is on its day)
    var parts = dict(); db.settlements.forEach(function (s) { if (!s.deleted && shareSettle(db, s)) parts[s.key] = (parts[s.key] || 0) + (+s.amount || 0); });
    db.transfers.forEach(function (t) { occurrences(db, t, from, to).forEach(function (o) { if (o.date >= startOf(db, t.from)) { var amt = round(o.amount - (parts["share:" + t.id + "@" + (o.orig || o.date)] || 0)); if (!(amt > 0.004)) return; push(o.date, t.fromAccount || mainOf(db, t.from), -amt, t.name, o.key); push(o.date, t.toAccount || mainOf(db, t.to), amt, t.name, o.key); } }); });
    db.transactions.forEach(function (x) { if (!x.isBillPayment && !x.incomeReceipt) push(x.date, x.account || mainOf(db, x.person), -(+x.amount || 0), x.note || x.budget, x.id, x.updated, !!x.bankId || /^bk-/.test(String(x.id))); });
    db.moves.forEach(function (m) { if (m.dup) return; var bk = /^bk-/.test(String(m.id)); if (m.from) push(m.date, m.from, -(+m.amount || 0), "move", m.id, m.updated, bk); if (m.to) push(m.date, m.to, +m.amount || 0, "move", m.id, m.updated, bk); });
    // (each side is the bank's when that person's bank feed saw it: its tag is on the settlement)
    // (part of a regular payment goes between the accounts that payment does, unless a bank says where it really went)
    db.settlements.forEach(function (s) { var tags = String(s.bankId || "").split(","), seen = function (q) { return tags.some(function (g) { return g.indexOf(q + ":") === 0; }); }, tr = shareSettle(db, s) ? db.byId[String(s.key).slice(6).split("@")[0]] : null; if (!(payout(s) && (db.byId[s.loan] || {}).account)) push(s.date, s.fromAccount || (tr && !seen(s.from) && tr.fromAccount) || mainOf(db, s.from), -(+s.amount || 0), s.note || "payment", s.id, s.updated, seen(s.from)); push(s.date, s.toAccount || (tr && !seen(s.to) && tr.toAccount) || mainOf(db, s.to), +s.amount || 0, s.note || "payment", s.id, s.updated, seen(s.to)); });
    db.loans.forEach(function (l) { if (l.account) push(l.date, l.account, -(+l.amount || 0), l.name, l.id); });
    return out;
  }
  // tracked balance of every account on a date: last checked balance plus everything since
  // every movement of money from the earliest tracking start to a few years ahead, sorted once
  function allFlows(db) {
    return memo(db, "allfl", function () {
      var earliest = "9999";
      db.accounts.forEach(function (a) { var st = startOf(db, a.owner); if (st < earliest) earliest = st; });
      db.valuations.forEach(function (v) { if (v.date < earliest) earliest = v.date; });
      var horizon = addDays(db.today || maxS(earliest, "2026-01-01"), 1100);
      db.transactions.forEach(function (x) { if (x.date > horizon) horizon = x.date; });
      var list = flows(db, addDays(earliest, -1), horizon).slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
      return {from: earliest, to: horizon, list: list, dates: list.map(function (f) { return f.date; })};
    });
  }
  // tracked balance of every account at the end of a date: last checked balance plus everything since
  // (flows on a valuation's own date are already in it)
  function balances(db, date) { return memo(db, "bal|" + date, function () { return bal0(db, date); }); }
  function bal0(db, date) {
    var res = dict(), base = dict(), vdate = dict(), vupd = dict(), vbank = dict();
    db.accounts.forEach(function (a) { res[a.id] = 0; base[a.id] = addDays(startOf(db, a.owner), -1); });
    db.valuations.forEach(function (v) {
      if (v.date > date || res[v.account] === undefined) return;
      var vd = vdate[v.account] || "";
      if (v.date > vd || (v.date === vd && (+v.updated || 0) >= (vupd[v.account] || 0))) { vdate[v.account] = v.date; vupd[v.account] = +v.updated || 0; res[v.account] = +v.amount || 0; base[v.account] = v.date; vbank[v.account] = /^bk-/.test(String(v.id || "")); }
    });
    // two bank pots (or a Space and the main account) brought into one account: that day's bank checks add together
    var bankSum = dict(), bankN = dict();
    db.valuations.forEach(function (v) {
      if (!vbank[v.account] || v.date !== base[v.account] || !/^bk-/.test(String(v.id || ""))) return;
      bankSum[v.account] = (bankSum[v.account] || 0) + (+v.amount || 0); bankN[v.account] = (bankN[v.account] || 0) + 1;
      vupd[v.account] = Math.max(vupd[v.account] || 0, +v.updated || 0);
    });
    Object.keys(bankN).forEach(function (a) { if (bankN[a] > 1) res[a] = round(bankSum[a]); });
    var af = allFlows(db), list = af.list;
    if (date > af.to) list = flows(db, addDays(af.from, -1), date);
    var end = date > af.to ? list.length : lowerBound(af.dates, addDays(date, 1));
    // flows on a check's own date are already in it, unless they were logged after the check. A payment or move from the
    // bank feed on that day is in it however late its row came or was changed: the balance came from the bank (from the
    // feed, or read off the bank's app and typed in), and the bank had it. (A first import brings in the days before
    // you started, after the balances you started with were typed in.)
    // (a move ticked off in the app between two accounts the bank feed checked that same day isn't added on top: the bank
    // has it already, or will at its next read, perhaps made a different way, through the main account say)
    var bankDay = function (a, d) { return vbank[a] && base[a] === d; };
    var mv = dict(); db.moves.forEach(function (m) { mv[m.id] = m; });
    var bothBank = function (f) { var m = f.what === "move" ? mv[f.src] : null; return !!m && bankDay(m.from, f.date) && bankDay(m.to, f.date); };
    // (pay or other income due by now that the bank hasn't shown isn't in an account the bank reads: it's on its way, and
    // To do and Payday say so, until the bank sees it. A balance for a later day still counts it.)
    var now = db.today && date <= db.today;
    var counts = function (f) { var b = base[f.account]; if (f.unseen && now && vbank[f.account]) return false; return f.date > b || (f.date === b && !f.bank && f.upd && vupd[f.account] && f.upd > vupd[f.account] && !bothBank(f)); };
    for (var i = 0; i < end; i++) { var f = list[i]; if (res[f.account] !== undefined && f.date <= date && counts(f)) res[f.account] = round(res[f.account] + f.amount); }
    return res;
  }

  // moves needed because something was paid from the wrong place, or went over budget, in one pay period
  // (amounts before anything already ticked off)
  function reimbursements(db, p, pk, today) {
    return memo(db, "rb|" + p + "|" + pk.start + "|" + today + (db.looseOff ? "!" : ""), function () {
      var main = mainOf(db, p), fb = fallbackOf(db, p), st = startOf(db, p), out = [];
      budgetsOf(db, p, pk).forEach(function (b) {
        if (!isSpend(db, b)) return;
        var plk = b.mode === "remainder" ? planFor(db, p, pk) : null, home = b.account || main, amt = plk ? (!plk.remainderBudget || plk.remainderBudget.id === b.id ? plk.remainder : 0) : budgetAmount(db, b, pk);
        var mineB = memo(db, "txb|" + b.id, function () { return db.transactions.filter(function (x) { return !x.isBillPayment && x.budget === b.id; }).sort(function (a, c) { return a.date < c.date ? -1 : a.date > c.date ? 1 : 0; }); });
        var from0 = maxS(pk.start, st), inPeriod = function (x) { return x.date >= from0 && x.date < pk.next && x.date <= today; };
        var lo = lowerBound(mineB.map(function (x) { return x.date; }), from0);
        var list = []; for (var i = lo; i < mineB.length && mineB[i].date < pk.next && mineB[i].date <= today; i++) if (mineB[i].person === p) list.push(mineB[i]);
        // my share of a split payment my partner made (under their budget of the same name, as it counts towards mine)
        // is money I pay them back from my main account when we settle up, so it's paid from there
        var theirs = memo(db, "txq|" + p + "|" + b.id, function () { return db.transactions.filter(function (x) { return x.person !== p && x.split && sameBudget(db, b, x); }); }).filter(function (x) { return inPeriod(x) && Math.abs(myShare(db, p, x)) > 0.004; });
        if (!list.length && !theirs.length) return;
        var all = list.concat(theirs).sort(function (a, c) { return a.date < c.date ? -1 : a.date > c.date ? 1 : 0; });
        var payerOf = function (x) { return x.person === p ? x.account || main : main; };
        var own = function (x) { return payerOf(x) === home; }, left = amt + ((budgetState(db, p, pk)[b.id] || {}).carryIn || 0);
        all.filter(own).forEach(function (x) { left -= myShare(db, p, x); });
        // one combined move per pot and reason, so ten small shops make one To do item
        var lastDate = all[all.length - 1].date;
        var agg = dict(), bump = function (key, from, to, a, kind, date, who) { if (!(a > 0.004)) return; var g = agg[key] = agg[key] || {key: key, from: from, to: to, amount: 0, kind: kind, name: b.name.toLowerCase(), date: ""}; g.amount += a; if (date > g.date) g.date = date; if (who && who.theirs) g.theirs = true; if (who && who.mine) g.mine = true; };
        // payments and refunds through each other account, netted (only my share: the other share comes back from my partner)
        var byPayer = dict(), payerDate = dict(), payers = [], via = dict();
        all.filter(function (x) { return !own(x); }).forEach(function (x) {
          var payer = payerOf(x); if (byPayer[payer] === undefined) { byPayer[payer] = 0; payers.push(payer); }
          byPayer[payer] += myShare(db, p, x); if (!payerDate[payer] || x.date > payerDate[payer]) payerDate[payer] = x.date;
          var v = via[payer] = via[payer] || {}; if (x.person !== p) v.theirs = true; else v.mine = true;
        });
        // my partner's share of a split payment I made from a pot (or anywhere but my main account) comes back into my main
        // account when we settle up, so it goes back to where it came from
        var lent = dict(), lentDate = dict(), lentTo = [];
        list.forEach(function (x) {
          var acc = x.account || main; if (!x.split || acc === main) return;
          var s = round((+x.amount || 0) - myShare(db, p, x)); if (!s) return;
          if (lent[acc] === undefined) { lent[acc] = 0; lentTo.push(acc); }
          lent[acc] += s; if (!lentDate[acc] || x.date > lentDate[acc]) lentDate[acc] = x.date;
        });
        // a refund that landed somewhere else goes back to the budget's pot (on a credit account like Flex it only lowers
        // what's owed: there's no money there to move, and the pot keeps what it didn't have to pay off)
        payers.forEach(function (payer) { var a = round(byPayer[payer]); if (a < -0.004) { if ((db.byId[payer] || {}).kind !== "credit") bump("refund:" + b.id + ":" + pk.start + ":" + payer, payer, home, -a, "refund", payerDate[payer]); left += -a; } });
        // (what Unplanned covered comes from its pot, not the pot that covers going over)
        var cvd = budgetState(db, p, pk)[b.id] || {};
        if (left < 0 && home === main && cvd.covered > 0.004) { var cvb = db.byId[cvd.coveredBy], cvh = cvb ? cvb.account || main : main, cvt = round(Math.min(-left, cvd.covered)); if (cvh !== main) bump("cover:" + b.id + ":" + pk.start + ":" + cvh, cvh, main, cvt, "over", lastDate); left += cvt; }
        if (left < -0.004 && home === main && fb) bump("cover:" + b.id + ":" + pk.start + ":" + main, fb, main, -left, "over", lastDate);
        left = Math.max(0, left);
        var giveMain = 0;
        payers.forEach(function (payer) {
          var a = round(byPayer[payer]); if (!(a > 0.004)) return;
          var payTo = payer;
          // A funded statement already covers this card. Otherwise reserve the budget's share in its repayment pot.
          if ((db.byId[payer] || {}).kind === "credit") {
            var linked = db.bills.filter(function (bill) { return bill.person === p && bill.creditAccount === payer; });
            var statement = linked.map(function (bill) { var o = nextOcc(db, bill, today); return o ? {bill: bill, occ: o} : null; }).filter(Boolean).sort(function (x, y) { return x.occ.date < y.occ.date ? -1 : 1; })[0];
            // a statement whose amount isn't known yet (a variable one left at £0) doesn't cap anything, but the money
            // still goes where you'd really move it: the statement's pot, never the card itself. The move keeps the card in
            // its key, so moves ticked off before count the same, and a bank move into the pot ticks it off.
            if (!statement && linked.length && linked[0].account && linked[0].account !== home) payTo = linked[0].account;
            // The budget's share goes to the statement's pot (the Flex pot), as far as the statement still needs it. What's
            // still needed is shared out across every budget and pay period in To do (stmt), so they can't fill it twice.
            if (statement) {
              var target = statement.bill.account || main, give0 = Math.min(a, left); left = Math.max(0, left - a);
              if (target === home || !(give0 > 0.004)) return;
              var bk = "back:" + b.id + ":" + pk.start + ":" + target;
              bump(bk, home, target, give0, "back", payerDate[payer]);
              agg[bk].alt = "back:" + b.id + ":" + pk.start + ":" + payer;
              agg[bk].stmt = {bill: statement.bill.id, credit: payer, target: target, need: round(Math.max(0, statement.occ.amount - (balances(db, today)[target] || 0)))};
              return;
            }
          }
          var give = Math.min(a, left); left -= give;
          if (payer === main && home !== main) giveMain = give;
          else { var ck = "back:" + b.id + ":" + pk.start + ":" + payer; bump(ck, home, payTo, give, "back", payerDate[payer], via[payer]); if (agg[ck] && payTo !== payer) agg[ck].alt = "back:" + b.id + ":" + pk.start + ":" + payTo; }
          if (fb && payer !== fb && payTo !== fb) bump("cover:" + b.id + ":" + pk.start + ":" + payer, fb, payTo, a - give, "over", payerDate[payer]);
        });
        // what goes between the budget's pot and the main account both ways (my share of what my partner paid, and their
        // share of what the pot paid) is one move: the difference, after what's been ticked off either way
        var backKey = "back:" + b.id + ":" + pk.start + ":" + main, lentKey = "lent:" + b.id + ":" + pk.start + ":" + home;
        if (home !== main && (giveMain > 0.004 || lent[home])) {
          var tb = ticked(db, p, backKey), tl = ticked(db, p, lentKey), net = round((giveMain - tb) - ((lent[home] || 0) - tl));
          var md = maxS(payerDate[main] || "", lentDate[home] || "");
          if (tb > 0.004 || net > 0.004) bump(backKey, home, main, round(tb + Math.max(0, net)), "back", md, via[main]);
          if (tl > 0.004 || net < -0.004) bump(lentKey, main, home, round(tl + Math.max(0, -net)), "lent", md);
        }
        lentTo.forEach(function (acc) { if (acc !== home) bump("lent:" + b.id + ":" + pk.start + ":" + acc, main, acc, lent[acc], "lent", lentDate[acc]); });
        Object.keys(agg).forEach(function (k) { agg[k].amount = round(agg[k].amount); out.push(agg[k]); });
      });
      var billBack = dict();
      db.transactions.forEach(function (x) {
        if (!x.isBillPayment || x.person !== p || x.date < maxS(pk.start, st) || x.date >= pk.next || x.date > today) return;
        var bill = db.byId[x.billId], home = bill && (bill.account || main), paidFrom = x.account || main;
        if (home && home !== paidFrom && !poolOn(db, bill)) { var key = "back:" + bill.id + ":" + pk.start + ":" + paidFrom; if (billBack[key]) { billBack[key].amount = round(billBack[key].amount + (+x.amount || 0)); billBack[key].date = maxS(billBack[key].date, x.date); } else billBack[key] = {key: "back:" + bill.id + ":" + pk.start + ":" + paidFrom, from: home, to: paidFrom, amount: round(+x.amount || 0), kind: "back", name: String(bill.name).toLowerCase(), date: x.date, mine: true}; }
      });
      Object.keys(billBack).forEach(function (key) { out.push(billBack[key]); });
      // a pooled bill's real bill paid from somewhere else (the water bill by card from the main account): the money for
      // it is in the bill's pot, so it goes back where it was paid from (a refund there goes the other way)
      db.bills.forEach(function (b) {
        if (b.person !== p || !poolOn(db, b)) return;
        var home = b.account || main, by = dict(), at = dict(), from0 = maxS(pk.start, st), usedMv = dict();
        // (one saved the old way, a payment from the account with the bank's move from the pot that paid for it, the same
        // amount that day or the day before, was paid from the pot already)
        // (only the bank feed's own move, written before it paired them itself: never a move ticked for To do)
        var oldPair = function (x, acc) {
          var m = db.moves.filter(function (mv) { return !mv.dup && !usedMv[mv.id] && mv.person === p && /^bk-/.test(String(mv.id)) && /^bank:/.test(String(mv.key || "")) && (+mv.updated || 0) < potCut(db) && mv.from === home && mv.to === acc && Math.abs((+mv.amount || 0) - (+x.amount || 0)) < 0.005 && Math.abs(diff(mv.date, x.date)) <= 1; })[0];
          if (m) usedMv[m.id] = true; return !!m;
        };
        poolTx(db, b).forEach(function (x) { var acc = x.account || main; if (acc === home || x.date < from0 || x.date >= pk.next || x.date > today || !pooledOn(db, b, x.date) || oldPair(x, acc)) return; by[acc] = (by[acc] || 0) + (+x.amount || 0); if (!at[acc] || x.date > at[acc]) at[acc] = x.date; });
        Object.keys(by).forEach(function (acc) {
          var a = round(by[acc]), nm = String(b.name).toLowerCase();
          if (a > 0.004) out.push({key: "back:" + b.id + ":" + pk.start + ":" + acc, from: home, to: acc, amount: a, kind: "back", name: nm, date: at[acc], mine: true});
          else if (a < -0.004) out.push({key: "refund:" + b.id + ":" + pk.start + ":" + acc, from: acc, to: home, amount: -a, kind: "refund", name: nm, date: at[acc]});
        });
      });
      // a move already made in the bank (a loose bank move in this pay period) is one that's done: bank is what of the item it
      // covers (the part not ticked), so To do doesn't ask for it again. Each item takes its own move, to the penny; failing that
      // the items going the same way (a move for two budgets at once) take one together. A bank move is taken once.
      if (looseBank(db, p).length) {
        var taken = dict(), rest = [];
        out.forEach(function (g) {
          var left = round(g.amount - tickedG(db, p, g)), m = left > 0.004 ? takeLoose(db, p, taken, g.from, g.to, left, pk.start, today) : null;
          if (m) { g.bank = left; g.bankIds = [m.id]; } else if (left > 0.004) rest.push({g: g, left: left});
        });
        var way = dict(); rest.forEach(function (x) { var k = x.g.from + ">" + x.g.to + x.g.kind; (way[k] = way[k] || []).push(x); });
        Object.keys(way).forEach(function (k) {
          var xs = way[k]; if (xs.length < 2) return;
          var sum = 0; xs.forEach(function (x) { sum += x.left; });
          var m = takeLoose(db, p, taken, xs[0].g.from, xs[0].g.to, sum, pk.start, today);
          if (m) xs.forEach(function (x) { x.g.bank = x.left; x.g.bankIds = [m.id]; });
        });
        // (and one made in parts, £30 and then £25.30 say: the bank moves the same way in this pay period add up to it,
        // never more than it)
        var loose = looseBank(db, p);
        rest.forEach(function (x) {
          if (x.g.bankIds) return;
          var got = 0, ids = [];
          loose.forEach(function (m) { if (taken[m.id] || m.from !== x.g.from || m.to !== x.g.to || m.date > today || periodAt(db, p, m.date).start !== pk.start || got + (+m.amount) > x.left + 0.004) return; got = round(got + (+m.amount)); ids.push(m.id); });
          if (ids.length > 1) { ids.forEach(function (id) { taken[id] = true; }); x.g.bank = got; x.g.bankIds = ids; }
        });
      }
      return out;
    });
  }

  // On payday (and for a late pay, until it lands) with a bank feed: has the pay not arrived yet? The balance the bank gives
  // already counts the day's flows as in it, so before the pay lands Main looks short by the whole pay, and the payday
  // moves out of it look unfunded. It's waiting when this period's pay day is within a week, the bank hasn't seen the pay
  // (nothing marks it paid) and none of payday's moves has been ticked (a tick says it's in). Without a bank feed the pay
  // is taken to be in on its day.
  // a regular payment to the partner has been made: when the payer's bank is read, only once it saw it (paid in parts or
  // early, the parts come in as settling up instead, so it isn't counted twice); before that, on its day
  function bankFrom(db, p) { return memo(db, "bankFrom|" + p, function () { var d = "", at = function (x) { if (x && (!d || x < d)) d = x; }; db.valuations.forEach(function (v) { if (/^bk-/.test(String(v.id)) && (db.byId[v.account] || {}).owner === p) at(v.date); }); db.transactions.forEach(function (x) { if (x.person === p && (x.bankId || /^bk-/.test(String(x.id)))) at(x.date); }); db.settlements.forEach(function (x) { if (String(x.bankId || "").split(",").some(function (g) { return g.indexOf(p + ":") === 0; })) at(x.date); }); return d; }); }
  // which month a regular payment to the partner counts in: its own (it pays that month's shared bills), the month of the
  // bill it's for when it's sent ahead of it (towards: that bill's id), or none at all (towards: "none", not for bills)
  function shareMonthDay(db, t, o) {
    var w = String(t.towards || ""), d = o.sched || o.date; if (w === "none") return ""; if (!w) return d;
    var b = db.byId[w]; if (!b || db.bills.indexOf(b) < 0) return d;
    var nx = occurrences(db, b, addDays(d, -1), addDays(d, 45))[0]; return nx ? (nx.sched || nx.date) : d;
  }
  function shareKeyed(db, t, o) { var k = "share:" + t.id + "@" + (o.orig || o.date); return db.settlements.some(function (x) { return x.key === k; }); }
  function shareMade(db, t, o) { if (shareKeyed(db, t, o)) return false; var f = bankFrom(db, t.from); return !!o.paid || !f || o.date < f; }
  // a settlement that's part of a regular payment (key share:<id>@<day>): the day of the month it counts in
  function shareSettle(db, s) { var m = /^share:(.+)@\d{4}-\d{2}-\d{2}$/.exec(String(s.key || "")), t = m ? db.byId[m[1]] : null; return !!t && db.transfers.indexOf(t) >= 0; }
  function settleMonthDay(db, s) {
    var m = /^share:(.+)@(\d{4}-\d{2}-\d{2})$/.exec(String(s.key || "")), t = m ? db.byId[m[1]] : null;
    return t && db.transfers.indexOf(t) >= 0 ? (shareMonthDay(db, t, {date: m[2], sched: m[2]}) || s.date) : s.date;
  }
  function bankFed(db, p) {
    return db.valuations.some(function (v) { return /^bk-/.test(String(v.id)) && (db.byId[v.account] || {}).owner === p; }) || db.transactions.some(function (x) { return x.person === p && (!!x.bankId || /^bk-/.test(String(x.id))); });
  }
  // the bank has read one of this person's accounts on or after a day (a bank-feed balance dated then or later)
  function bankReadSince(db, p, from) {
    return db.valuations.some(function (v) { return /^bk-/.test(String(v.id)) && !v.deleted && v.date >= from && (db.byId[v.account] || {}).owner === p; });
  }
  function payPending(db, p, per, today) { return !!per && diff(per.start, today) <= 7 && payUnseen(db, p, per, today); }
  // pay the bank hasn't shown and nothing's been moved out of yet (payPending is the first week of that: after it,
  // Payday says the pay hasn't been seen rather than waiting for it)
  function payUnseen(db, p, per, today) {
    // (only a bank that's still reading can show it: one that stopped before payday (disconnected, or waiting to be
    // approved again) never will, so the pay counts as in on its day, as it does without a bank)
    if (!per || !per.pay || per.opening || diff(per.start, today) < 0 || !bankFed(db, p) || !bankReadSince(db, p, addDays(per.start, -3))) return false;
    var found = false, seen = false;
    db.income.forEach(function (i) {
      if (i.person !== p || !i.isPay) return;
      occurrencesAll(db, i, addDays(per.start, -1), addDays(per.start, 2)).forEach(function (o) { if (o.date === per.start) { found = true; if (o.paid) seen = true; } });
    });
    if (!found || seen) return false;
    return !db.moves.some(function (m) { return !m.dup && m.person === p && String(m.key || "").indexOf("pay:" + per.start + ":") === 0; })&&!accountsOf(db,p).some(function(a){return ticked(db,p,'pay:'+per.start+':'+a.id)>.004;});
  }

  // ---------- To do ----------
  // returns pending moves and reminders for a person today
  // ---------- the working behind a To do item: what it's made of, so the amount can be checked ----------
  // Rows are {label, sub, amount} (amount signed: what adds to the move, and what takes from it), then the total.
  function working(db, p, today, item) {
    var rows = [], notes = [], main = mainOf(db, p), fb = fallbackOf(db, p);
    var row = function (label, amount, sub) { rows.push({label: label, amount: round(amount), sub: sub || ""}); };
    var shown = function (x) { return x.note || (db.byId[x.budget] || {}).name || "Payment"; };
    var explainKey = function (key, amount, from, to) {
      var k = String(key || ""), m;
      if ((m = /^(back|cover|refund|lent):([^:]+):(\d{4}-\d{2}-\d{2}):(.+)$/.exec(k))) {
        var kind = m[1], b = db.byId[m[2]] || {name: m[2]}, per = periodAt(db, p, m[3]), acc = m[4], home = b.account || main;
        var txs = db.transactions.filter(function (x) { return !x.isBillPayment && x.budget === b.id && x.person === p && x.date >= per.start && x.date < per.next && x.date <= today; })
          .sort(function (a, c) { return a.date < c.date ? -1 : a.date > c.date ? 1 : 0; });
        var payer = function (x) { return x.account || main; };
        if (kind === "back" || kind === "refund") {
          var those = txs.filter(function (x) { return payer(x) === acc || (kind === "back" && acc !== home && payer(x) !== home && (db.byId[payer(x)] || {}).kind === "credit" && to === acc); });
          if (!those.length) those = txs.filter(function (x) { return payer(x) !== home; });
          var sum = 0;
          those.forEach(function (x) { var a = myShare(db, p, x); sum += a; row(shown(x), kind === "refund" ? -a : a, nice(x.date) + " · paid from " + accName(db, payer(x)) + (x.split ? " · your share" : "")); });
          notes.push(kind === "refund" ? "A refund for " + b.name.toLowerCase() + " landed in " + accName(db, acc) + ", so it goes back to " + accName(db, home) + "." : "These " + b.name.toLowerCase() + " payments came out of " + accName(db, acc) + ", not " + accName(db, home) + ", so " + accName(db, home) + " pays it back.");
          var done = ticked(db, p, k); if (done > 0.004) row("Already moved", -done, "ticked off before");
          // (moves the bank has seen between the same two places since payday count too)
          var seen = round(db.moves.filter(function (mv) { return !mv.dup && mv.person === p && /^bank:/.test(String(mv.key || "")) && mv.from === from && mv.to === to && mv.date >= per.start && mv.date <= today; }).reduce(function (n, mv) { return n + (+mv.amount || 0); }, 0));
          var seenUse = Math.min(seen, Math.max(0, round(Math.abs(sum) - done - amount)));
          if (seenUse > 0.004) { row("Already moved", -seenUse, "seen by your bank"); done += seenUse; }
          var gap = round(Math.abs(sum) - done - amount); if (gap > 0.004) row("Over your " + b.name.toLowerCase() + " budget", -gap, fb ? "that part comes from " + accName(db, fb) + " instead" : "more than the budget had left");
          return;
        }
        if (kind === "cover") {
          var amt = budgetAmount(db, b, per), carry = ((budgetState(db, p, per)[b.id] || {}).carryIn) || 0, spent = 0;
          txs.forEach(function (x) { spent += myShare(db, p, x); });
          row("Your " + b.name.toLowerCase() + " budget", -(amt + carry), carry ? "including " + money(carry) + " carried over" : "");
          row("Spent on " + b.name.toLowerCase(), spent, txs.length + (txs.length === 1 ? " payment" : " payments") + " since payday");
          var cvS = budgetState(db, p, per)[b.id] || {}, cvB = cvS.coveredBy ? db.byId[cvS.coveredBy] : null;
          notes.push(cvB && (cvB.account || main) === from ? "You went over, so your " + cvB.name + " budget covers the difference from " + accName(db, from) + ". That's what it's for." : "You went over, so " + accName(db, from) + " covers the difference and your next pay tops it back up.");
          var done2 = ticked(db, p, k); if (done2 > 0.004) row("Already moved", -done2, "ticked off before");
          var rest = round(spent - amt - carry - done2 - amount);
          if (rest > 0.004) row("The rest of the overspend", -rest, "paid from other accounts: its own step, or already sorted");
          return;
        }
        // lent: your partner's share of something split, paid from a pot, comes back to it
        txs.filter(function (x) { return x.split && payer(x) === acc; }).forEach(function (x) { row(shown(x), round((+x.amount || 0) - myShare(db, p, x)), nice(x.date) + " · " + person(db, partnerOf(db, p)).name + "'s share"); });
        return;
      }
      if ((m = /^(fill|hold|short):([^:]+):(\d{4}-\d{2}-\d{2})/.exec(k))) {
        var a2 = m[2], by = m[3], bal = round(balances(db, today)[a2] || 0);
        if (a2 !== main) {
          // a pot: the bills it pays by then (one due already but not taken yet too), less what's in it
          var since = periodAt(db, p, today).start, due = 0;
          var dues = [], dueRow = function (name, o) { if (o.paid || o.skipped || o.date > by || !(o.amount > 0)) return; due += o.amount; dues.push({name: name, o: o}); };
          db.bills.forEach(function (bl) { if (bl.person !== p || (bl.account || main) !== a2 || bl.toAccount) return; occurrences(db, bl, since, addDays(by, 1)).forEach(function (o) { dueRow(bl.name, o); }); });
          // (and regular payments to your partner from it: a rent share, say)
          db.transfers.forEach(function (tr) { if (tr.from !== p || (tr.fromAccount || main) !== a2) return; occurrencesAll(db, tr, today, addDays(by, 1)).forEach(function (o) { dueRow((tr.name || tr.purpose || "Payment") + " to " + person(db, tr.to).name, o); }); });
          dues.sort(function (x, y) { return x.o.date < y.o.date ? -1 : x.o.date > y.o.date ? 1 : 0; }).forEach(function (d) { row(d.name, d.o.amount, nice(d.o.date) + (d.o.date < today ? " · not taken yet" : "")); });
          if (bal > 0.004) row("Already in " + accName(db, a2), -bal, "");
          else if (bal < -0.004) row(accName(db, a2) + " is already below zero", -bal, "");
          var tk = round(due - bal - amount);
          if (tk > 0.004) row(m[1] === "short" ? "Covered by your other To do moves" : "Already on its way", -tk, m[1] === "short" ? "" : "moved since your bank last checked");
          else if (tk < -0.004) row("Also kept in it for later", -tk, "set aside in " + accName(db, a2));
          notes.push(m[1] === "hold" ? accName(db, a2) + " pays these by " + nice(by) + ". The money waits in " + accName(db, from) + " until a few days before." : accName(db, a2) + " pays these by " + nice(by) + ". The move tops it up to cover them.");
          return;
        }
        // the main account: what comes in and goes out by then, and what's kept for the budgets paid from it
        var run = bal; row("In " + accName(db, a2) + " now", bal, "");
        flows(db, today, by).filter(function (f) { return f.account === a2; }).forEach(function (f) { run = round(run + f.amount); row(f.what || "Payment", f.amount, nice(f.date)); });
        var kept = round(run + amount); if (kept > 0.004) row("Kept for what's left of your budgets", -kept, "spending paid from " + accName(db, a2));
        notes.push(accName(db, a2) + " would be short of what it still needs this month, so " + accName(db, from) + " tops it up and your next pay puts it back.");
        return;
      }
      if ((m = /^pay:(\d{4}-\d{2}-\d{2}):(.+)$/.exec(k))) {
        var per2 = periodAt(db, p, m[1]), pl = planFor(db, p, per2), target = m[2], need = 0;
        pl.lines.forEach(function (l) { if (l.kind === "in" || (holdOf(db, l.account) || l.account) !== target || l.account === main) return; need += l.amount; row(l.name, l.amount, l.date ? nice(l.date) : "for the month"); });
        pl.lines.forEach(function (l) { if (l.kind === "in" && l.account === target) { need -= l.amount; row(l.name, -l.amount, "already there"); } });
        var made = round(need - amount); if (made > 0.004) row("Already moved", -made, "since payday");
        notes.push("Payday sorts this month's money for " + accName(db, target) + ".");
        return;
      }
      if (/^net:/.test(k)) {
        var parts = []; try { parts = JSON.parse(k.slice(4)).parts || []; } catch (e) {}
        parts.forEach(function (pt) { var before = rows.length; explainKey(pt.key, pt.amount, pt.reverse ? to : from, pt.reverse ? from : to); if (pt.reverse) for (var i = before; i < rows.length; i++) rows[i].amount = -rows[i].amount; });
        if (parts.length > 1) notes.unshift("Two moves between the same places, the opposite way round, are made as one: the difference.");
        return;
      }
      if (/^late:/.test(k)) { row("Money that came in after payday", amount, ""); notes.push("Payday couldn't move this yet because it hadn't arrived. Now it has, its part of what's left goes on."); return; }
      if ((m = /^loan:([^:]+):/.exec(k))) {
        var l = db.byId[m[1]] || {}, lp = loanPlan(db, l), left = lp.filter(function (r) { return !r.paid; }).reduce(function (n, r) { return n + (+r.left || +r.amount || 0); }, 0);
        row(l.name || "Loan", amount, "this repayment"); notes.push("Still to pay back after this: " + money(Math.max(0, left - amount)) + ".");
        return;
      }
      row(item.what || "This", amount, "");
    };
    (item.keys && item.keys.length ? item.keys : [{key: item.key, amount: item.amount}]).forEach(function (kk) { explainKey(kk.key, kk.amount, kk.from || item.from, kk.to || item.to); });
    var sum = round(rows.reduce(function (n, r) { return n + r.amount; }, 0));
    // (shown so it adds up to the move: what's needed counts up, what's already there counts down)
    if (rows.length && Math.abs(sum + item.amount) < 0.011 && item.amount > 0.004) { rows.forEach(function (r) { r.amount = round(-r.amount); }); sum = -sum; }
    // (anything the parts don't add up to: said plainly rather than hidden)
    if (rows.length && Math.abs(Math.abs(sum) - item.amount) > 0.01) row("Other adjustments", round(item.amount - Math.abs(sum)) * (sum < 0 ? -1 : 1), "money moved or covered another way");
    return {rows: rows, notes: notes, total: round(item.amount)};
  }
  function todo(db, p, today) {
    var per = periodAt(db, p, today), main = mainOf(db, p), fb = fallbackOf(db, p), st = startOf(db, p);
    // (a shortfall you've said "Got it" to isn't shown again, but it's still short: today() keeps counting it)
    var bal = balances(db, today), items = [], pend = dict(), gotIt = [];
    var avail = function (a) { return round((bal[a] || 0) + (pend[a] || 0)); };
    // a pot move already made in the bank (a loose bank move in that pay period, same two accounts, same amount to the
    // penny) is done, even though it was made before the item appeared: it's in the balance already, so it isn't asked
    // for again. Each bank move is for one item only: the ones the budgets' items took are set aside first.
    var rbAll = periods(db, p, st, addDays(today, 1)).map(function (pk) { return {pk: pk, gs: reimbursements(db, p, pk, today)}; }), bankTaken = dict();
    rbAll.forEach(function (x) { x.gs.forEach(function (g) { (g.bankIds || []).forEach(function (id) { bankTaken[id] = true; }); }); });
    var plan = function (key, from, to, amount, what, why, extra) {
      amount = round(amount); if (!(amount > 0.004) || from === to) return;
      if (extra && extra.partial) { amount = round(amount - ticked(db, p, key)); if (!(amount > 0.004)) return; what = "Move " + money(amount) + " from " + accName(db, from) + " to " + accName(db, to); }
      // (a move to fill a pot is only asked for while the pot is still short, with what it's ticked already counted, so
      // one that's been ticked doesn't hide a shortfall that's grown since)
      else if (!(extra && extra.fill) && ticked(db, p, key)) return;
      // (one you've said you've made since the bank last read both accounts: done, until the bank reads them again and
      // shows whether it was)
      if (extra && (extra.fill || extra.hold)) { var late = Math.max(tickedSinceRead(db, p, key, from, to), ticksIntoUnread(db, p, to)); if (late > 0.004) { amount = round(amount - late); if (!(amount > 0.004)) return; what = "Move " + money(amount) + " from " + accName(db, from) + " to " + accName(db, to); } }
      // keys: what ticking it saves (a move added after the grouping below, like one to fill a pot, is ticked by its own key)
      var it = {key: key, type: "move", from: from, to: to, fromName: accName(db, from), toName: accName(db, to), amount: amount, what: what, why: why, short: false, keys: [{key: key, amount: amount}]};
      for (var k in extra) it[k] = extra[k];
      if (avail(from) < amount - 0.004) it.short = round(amount - Math.max(0, avail(from)));
      pend[from] = (pend[from] || 0) - amount; pend[to] = (pend[to] || 0) + amount;
      items.push(it);
    };
    // 1. payday: sort the pay into pots (current period, from payday for 7 days)
    if (per.pay && !per.opening) {
      var pdNow = payday(db, p, per), journey=paydaySteps(db,p,today,per), waiting = payPending(db, p, per, today);
      // (the pay isn't in yet: it's on its way, so the account it comes into isn't short of it, and nothing is topped up for that)
      if (waiting && pdNow.pay) pend[pdNow.payAccount] = (pend[pdNow.payAccount] || 0) + pdNow.pay.amount;
      // (money already moved that first week counts, even split into several moves or sent to the pot a pot keeps its
      // money in: what's still to move is what's left. A move To do asked for something else isn't counted.)
      var payMade = function (from, to) { return payMadeFor(db, p, from, to, per.start, null, bankTaken); };
      if(journey.enabled)journey.steps.forEach(function (m) { if(!(m.remaining>.004)){if(m.net)items.push({type:'allocate',key:m.key,payday:true,what:'Apply the reconciled allocation',amount:0});return;}var left=m.remaining;if(!m.net){var gross=m.allocation!==undefined?+m.allocation:+m.amount;if(isFinite(gross)&&gross>0)left=round(Math.min(left,gross-payMade(m.from,m.account||m.to)));}if(!(left>.004))return;plan(m.key,m.from,m.to,left,"Payday: move "+money(left)+" to "+accName(db,m.to),m.why,{payday:true,waiting:waiting,net:!!m.net}); });
      // the payday screen's cover, from the pot that covers going over: asked for first, as a payday move, so the moves
      // it pays for aren't short of it (it can also come later, when a bill's real amount is logged)
      var pc = pdNow.cover;
      if (pc && !ticked(db, p, pc.key) && !takeLoose(db, p, bankTaken, pc.from, pc.to, pc.amount, per.start, today)) {
        var pcLeft = pdNow.moves.some(function (m) { return !ticked(db, p, "pay:" + per.start + ":" + m.to); });
        plan(pc.key, pc.from, pc.to, pc.amount, (pcLeft ? "Payday: move " : "Move ") + money(pc.amount) + " from " + accName(db, pc.from) + " to " + accName(db, pc.to), pc.why + ". Your next pay tops it back up.", pcLeft ? {payday: true, waiting: waiting} : {});
      }
      if(!journey.enabled)pdNow.moves.forEach(function(m){var key='pay:'+per.start+':'+m.to;if(ticked(db,p,key))return;var left=round(m.amount-payMade(m.from,m.to));plan(key,m.from,m.to,left,'Payday: move '+money(left)+' to '+accName(db,m.to),m.why,{payday:true,waiting:waiting});});
    }
    // 1b. money that came in after payday: its part of what's left goes on once it's in (a loan repayment once it's paid)
    periods(db, p, st, addDays(today, 1)).forEach(function (pk) {
      if (!pk.pay || pk.opening) return;
      payday(db, p, pk).later.forEach(function (m) {
        if (m.date > today || !m.loans.every(function (x) { var l = db.byId[x.id]; return !!l && loanPlan(db, l).some(function (r) { return r.date === x.date && r.paid; }); })) return;
        // (with the bank read, a payment from your partner or other money in has to have been seen arriving too)
        // (only the payer's bank marks a payment from your partner as seen: when theirs isn't read, it's on its day)
        if (!(m.occs || []).every(function (x) { var it = db.byId[x.id]; if (!it) return false; var tr = db.transfers.indexOf(it) >= 0, f = tr ? bankFrom(db, it.from) : (bankFed(db, p) ? "0000" : ""); if (!f || x.date < f) return true; return occurrencesAll(db, it, addDays(x.date, -10), addDays(today, 1)).some(function (o) { return o.key === x.occ && (o.paid || (tr && shareKeyed(db, it, o) && db.settlements.filter(function (z) { return z.key === "share:" + it.id + "@" + (o.orig || o.date); }).reduce(function (n, z) { return n + (+z.amount || 0); }, 0) >= o.amount - 0.005)); }); })) return;
        // (money already moved there that week beyond what payday itself asked for, as an earlier plan asked for more on
        // payday, or moved there early by hand, is part of it: only the rest is asked for)
        var ownPd = (payday(db, p, pk).moves.filter(function (x) { return x.to === m.to; })[0] || {}).amount || 0;
        var early = round(Math.max(0, payMadeFor(db, p, m.from, m.to, pk.start, null, bankTaken) - ownPd)), lateAmt = round(m.amount - early);
        if (!(lateAmt > 0.004)) return;
        if (takeLoose(db, p, bankTaken, m.from, m.to, lateAmt - ticked(db, p, m.key), pk.start, today)) return;
        plan(m.key, m.from, m.to, lateAmt, "", m.names.join(" and ") + (m.date > pk.start ? " came in after payday" : " came in") + ", so its part of what's left goes to " + accName(db, m.to) + " now.", {partial: true, later: true});
      });
    });
    // 1c. one-off money in and repayments paid back to you, for a goal set to take them straight away: moved on once they've landed
    directItems(db, p, today).forEach(function (it) {
      var left = round(it.amount - ticked(db, p, it.key)); if (!(left > 0.004)) return;
      if (takeLoose(db, p, bankTaken, it.from, it.to, left, periodAt(db, p, it.date).start, today)) return;
      plan(it.key, it.from, it.to, it.amount, "", (it.kind === "repay" ? it.name + " (" + nice(it.date) + ")" : money(it.amount) + " came in" + (it.name ? " (" + it.name + ")" : "") + " on " + nice(it.date)) + ", so it goes to " + it.goalName + " now, as you asked.", {partial: true, goal: it.goal, direct: true});
    });
    // 2. paid from the wrong place, or over budget (all periods since tracking started)
    var qName = person(db, partnerOf(db, p)).name || "your partner";
    // (paid from somewhere else than the budget's own pot: the pot puts it back. Paid on a credit account like Flex: the pot pays that off)
    // (viaCredit: paid on that credit account, and this saves it towards its next statement in the pot that pays it)
    var backWhy = function (names, toId, theirs, mine, fromId, viaCredit) {
      var to = accName(db, toId), toAcc = db.byId[toId] || {};
      if (theirs) return "Your share of " + names + " " + qName + " paid for is settled up from " + to + (mine ? ", and you paid for some from there too." : ".");
      if (toAcc.kind === "credit") return "You paid for " + names + " on " + to + ", which is credit. This pays it off.";
      if (viaCredit) return "You paid for " + names + " on " + accName(db, viaCredit) + ", which is credit. This puts it in " + to + " for the next statement.";
      return "You paid for " + names + " from " + to + (fromId ? ", not " + accName(db, fromId) : "") + ". This puts the money back.";
    };
    // (when the main account can't spare it, the fallback pot puts the share back until you settle up)
    var lentWhy = function (names, to, from) { return qName + "'s share of " + names + " you paid from " + to + " comes back into " + accName(db, main) + " when you settle up." + (from === accName(db, fb) && from !== accName(db, main) ? " Until then it comes from " + from + ", and your next pay tops the " + from + " back up." : ""); };
    // what the budgets kept in the main account still have to spend before payday isn't spare, and nor is what its
    // bills and payments take out before then
    var stNow = budgetState(db, p, per), mainKeep = 0, flowsAhead = flows(db, today, addDays(per.next, -1)), mainOut = 0;
    // a bill due today, or a day or two late, that the bank hasn't taken yet isn't in today's bank balance or in what's
    // ahead: it's still to come out, today, so a pot it needs filling is still asked for
    var unseenNow = unseenBills(db, p, today).filter(function (r) { return r.date >= addDays(today, -2); }).map(function (r) { return {date: today, account: r.account, amount: -round(r.amount), what: r.name}; });
    flowsAhead = unseenNow.concat(flowsAhead);
    Object.keys(stNow).forEach(function (id) { var s = stNow[id]; if ((s.budget.account || main) === main) mainKeep += Math.max(0, s.left || 0); });
    flowsAhead.forEach(function (f) { if (f.account === main) mainOut += f.amount; });
    mainKeep = round(mainKeep); mainOut = round(Math.max(0, -mainOut));
    // what each credit statement still needs (shared across budgets and pay periods, so it's filled once)
    var stmtLeft = dict();
    rbAll.forEach(function (x) {
      x.gs.forEach(function (g0) {
        // (what the bank has moved already is out of it: as if ticked)
        var netted=journey&&journey.netted[g0.key]||0;
        var g = g0.bank||netted ? Object.assign({}, g0, {amount: round(g0.amount - (g0.bank||0)-netted)}) : g0;
        if (g.kind === "back") {
          // (plan takes off what's ticked under the key itself; what's ticked under its other name comes off here)
          var tA = g.alt ? ticked(db, p, g.alt) : 0, amtB = round(g.amount - tA);
          if (g.stmt) {
            if (stmtLeft[g.stmt.bill] === undefined) stmtLeft[g.stmt.bill] = g.stmt.need;
            var tK = ticked(db, p, g.key), askB = round(Math.min(Math.max(0, g.amount - tK - tA), stmtLeft[g.stmt.bill]));
            stmtLeft[g.stmt.bill] = round(stmtLeft[g.stmt.bill] - askB); amtB = round(tK + askB);
          }
          plan(g.key, g.from, g.to, amtB, "", backWhy(g.name, g.to, g.theirs, g.mine, g.from, g.stmt && g.stmt.credit), {partial: true, names: [g.name], theirs: !!g.theirs, mine: !!g.mine, viaCredit: g.stmt ? g.stmt.credit : ""});
        }
        else if (g.kind === "lent") {
          // your partner's share of what a pot paid goes back into the pot from the main account, as long as the main account
          // can spare it (beyond what its own budgets and bills still need); else from the fallback pot, if it has it
          var lentLeft = round(g.amount - ticked(db, p, g.key)), src = g.from;
          if (g.from === main && fb && fb !== g.to && lentLeft > 0.004 && avail(main) - mainKeep - mainOut - lentLeft < -0.004 && avail(fb) - lentLeft >= -0.004) src = fb;
          plan(g.key, src, g.to, g.amount, "", lentWhy(g.name, accName(db, g.to), accName(db, src)), {partial: true, lent: true, names: [g.name]});
        }
        else if (g.kind === "refund") plan(g.key, g.from, g.to, g.amount, "", "A " + g.name + " refund came into " + accName(db, g.from) + ".", {partial: true, refund: true, names: [g.name]});
        // Overspending is a budget fact. It only needs emergency cash in Main if Main itself will run short
        // (checked below). Moving emergency money merely to undo an expense would inflate available cash.
        else if (g.to !== main) plan(g.key, g.from, g.to, g.amount, "", "You went over your " + g.name + " budget paying from " + accName(db, g.to) + ". Your next pay tops the " + accName(db, g.from) + " back up.", {partial: true, over: true, names: [g.name]});
      });
    });
    // the same move from older months or other budgets becomes one item (ticking it saves each part)
    var grouped = [], at = dict(), joinNames = function (a) { a = a.filter(function (x, i) { return a.indexOf(x) === i; }); return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; };
    items.forEach(function (it) {
      it.keys = [{key: it.key, amount: it.amount}];
      if (it.type !== "move" || it.payday || !it.names) { grouped.push(it); return; }
      var g = it.from + ">" + it.to + (it.over ? "!" : it.refund ? "r" : it.lent ? "s" : it.viaCredit ? "c" : "");
      if (at[g] === undefined) { at[g] = grouped.length; grouped.push(it); return; }
      var x = grouped[at[g]]; x.amount = round(x.amount + it.amount); x.keys.push({key: it.key, amount: it.amount}); x.names = x.names.concat(it.names);
      x.theirs = x.theirs || it.theirs; x.mine = x.mine || it.mine;
      x.short = it.short || x.short; x.what = "Move " + money(x.amount) + " from " + x.fromName + " to " + x.toName;
      x.why = x.over ? "You went over your " + joinNames(x.names) + " budget" + (x.names.length > 1 ? "s" : "") + (x.to === main ? "" : " paying from " + x.toName) + ". Your next pay tops the " + x.fromName + " back up."
        : x.refund ? "Refunds for " + joinNames(x.names) + " came into " + x.fromName + "."
        : x.lent ? lentWhy(joinNames(x.names), x.toName, x.fromName)
        : backWhy(joinNames(x.names), x.to, x.theirs, x.mine, x.from, x.viaCredit || "");
    });
    items = grouped;
    // 2c. a pot that keeps its money in another until it's needed: a few days before it pays out, move across what it
    // needs (only from the pot holding it; if that's short too, 3 below finds the rest)
    // (its own look ahead, which can run past payday: a bill due on payday itself needs its money moved before)
    var soonAll = unseenNow.concat(flows(db, today, addDays(today, 14))).sort(function (a, c) { return a.date < c.date ? -1 : a.date > c.date ? 1 : a.amount - c.amount; });
    accountsOf(db, p).forEach(function (a) {
      var h = holdOf(db, a.id); if (!h) return;
      var until = addDays(today, holdDays(db, a.id)), r = avail(a.id), low = 0, lowF = null, names = [];
      // (already below nothing by the bank's own reading today: a bill taken today, on payday say, before the money was
      // moved across)
      if (r < -0.004 && db.valuations.some(function (v) { return v.account === a.id && v.date === today && /^bk-/.test(String(v.id || "")); })) { low = r; lowF = {date: today}; }
      soonAll.forEach(function (f) {
        if (f.account !== a.id || f.date > until) return;
        r = round(r + f.amount); if (f.amount < 0 && names.indexOf(f.what) < 0) names.push(f.what);
        if (r < low - 0.004) { low = r; lowF = f; }
      });
      if (!lowF) return;
      var amt = round(Math.min(-low, Math.max(0, avail(h))));
      plan("hold:" + a.id + ":" + lowF.date, h, a.id, amt, "Move " + money(amt) + " from " + accName(db, h) + " to " + accName(db, a.id), (names.length > 2 ? names.slice(0, 2).join(", ") + " and more" : names.join(" and ")) + (names.length > 1 ? " need it" : " needs it") + " by " + nice(lowF.date) + ".", {fill: true, hold: true, due: lowF.date});
    });
    // 3. a pot that will run short before payday (a pot and the pot keeping its money count as one)
    var run = dict(); Object.keys(bal).forEach(function (a) { run[a] = avail(a); });
    var heldIn = function (a) { var h = holdOf(db, a); return h && run[h] !== undefined ? run[h] : 0; };
    // (on the same day, money going out is counted before money coming in: which the bank takes first isn't known)
    // (a pot already below nothing with nothing more due before payday, a bill taken today that came in higher say, is
    // caught too; one with more due is caught at that payment, keeping the item's key steady)
    Object.keys(bal).forEach(function (a) { var ac = db.byId[a] || {}; if (ac.owner === p && a !== main && ac.kind !== "credit" && /pot|saving/.test(ac.kind || "pot") && avail(a) < -0.004 && !flowsAhead.some(function (f) { return f.account === a; })) flowsAhead = [{date: today, account: a, amount: 0, what: "What's already gone out of it", gone: true}].concat(flowsAhead); });
    var warned = dict(), ahead = flowsAhead.slice().sort(function (a, c) { return a.date < c.date ? -1 : a.date > c.date ? 1 : a.amount - c.amount; });
    ahead.forEach(function (f, i) {
      // (a credit account below nothing is what's owed on it, not a pot running short)
      if (run[f.account] === undefined || (db.byId[f.account] || {}).owner !== p || (db.byId[f.account] || {}).kind === "credit") return;
      run[f.account] = round(run[f.account] + f.amount);
      var hIn = heldIn(f.account);
      if (run[f.account] + hIn < -0.004 && f.account !== main && !warned[f.account]) {
        warned[f.account] = true;
        // enough for the lowest it goes before payday (more payments after this one), so it's one move, not one a payment
        var low = round(run[f.account] + hIn), r = low, lowF = f;
        for (var j = i + 1; j < ahead.length; j++) if (ahead[j].account === f.account) { r = round(r + ahead[j].amount); if (r < low - 0.004) { low = r; lowF = ahead[j]; } }
        // the main account if it will have the money by then without touching what its budgets have left, else the
        // fallback pot, else what the main account can spare and the rest from the fallback pot, else all the fallback pot
        // has and the rest from the main account anyway (a bill matters more); only shown once the money is actually there.
        // (when nowhere has enough for the lowest it goes, then enough for this payment)
        var need, parts, has = function (a, keep) { return (run[a] || 0) - keep - need >= -0.004 && avail(a) - keep - need >= -0.004; };
        var pick = function () {
          if (has(main, mainKeep)) return [[main, need]];
          // (what the main account can spare goes first, money just come in say, and the fallback pot only the rest)
          var sp = round(Math.max(0, Math.min(run[main] || 0, avail(main)) - mainKeep)), fh = fb && fb !== f.account ? Math.max(0, Math.min(run[fb] || 0, avail(fb))) : 0;
          if (sp > 0.004 && sp + fh - need >= -0.004) return [[main, sp], [fb, round(need - sp)]];
          if (fb && fb !== f.account && (run[fb] || 0) - need >= -0.004) return [[fb, need]];
          // (and last, all the fallback pot has with the rest from the main account, or the main account on its own)
          var mh = Math.max(0, Math.min(run[main] || 0, avail(main)));
          if (fh > 0.004 && mh + fh - need >= -0.004) return [[main, round(need - fh)], [fb, round(fh)]];
          return (run[main] || 0) - need >= -0.004 ? [[main, need]] : null;
        };
        need = round(-low); parts = pick();
        // (covering just this payment leaves the later ones still short: they're checked again, so a bigger bill further
        // on is warned about now, not missed)
        var justThis = false;
        if (!parts && low < run[f.account] + hIn - 0.004) { need = round(-(run[f.account] + hIn)); parts = pick(); lowF = f; justThis = true; }
        var said = function (x) { return x.gone ? x.what : x.what + " on " + nice(x.date); };
        var forWhat = said(f) + (lowF !== f ? " and " + said(lowF) + " need it." : " needs it.");
        if (parts && parts.every(function (x) { return avail(x[0]) - x[1] >= -0.004; })) {
          parts.forEach(function (x, k) {
            var src = x[0], amt = x[1];
            plan("fill:" + f.account + ":" + f.date + (k ? ":" + src : ""), src, f.account, amt, "Move " + money(amt) + " from " + accName(db, src) + " to " + accName(db, f.account), forWhat + (src === fb ? " Your next pay tops the " + accName(db, fb) + " back up." : parts.length > 1 ? " The rest comes from " + accName(db, fb) + "." : ""), {fill: true});
            run[src] = round(run[src] - amt); run[f.account] = round(run[f.account] + amt);
          });
          if (justThis) warned[f.account] = false;
        } else if (!parts) {
          // (what can go in now does, from what the main account can spare and then the fallback pot, and the warning
          // is for the rest: the same figure as the shortfall on Home)
          var sp0 = round(Math.max(0, Math.min(run[main] || 0, avail(main)) - mainKeep)), fh0 = fb && fb !== f.account ? round(Math.max(0, Math.min(run[fb] || 0, avail(fb)))) : 0, got0 = 0;
          // (only for a payment in the next week: one further off waits, as payday or money coming in may cover it)
          if (diff(today, f.date) <= 7) [[main, Math.min(sp0, need)], [fb, Math.min(fh0, need - Math.min(sp0, need))]].forEach(function (x, k) {
            var amt = round(x[1]); if (!x[0] || x[0] === f.account || !(amt > 0.004)) return;
            plan("fill:" + f.account + ":" + f.date + (k ? ":" + x[0] : ""), x[0], f.account, amt, "Move " + money(amt) + " from " + accName(db, x[0]) + " to " + accName(db, f.account), forWhat + " It's all there is to spare for now." + (x[0] === fb ? " Your next pay tops the " + accName(db, fb) + " back up." : ""), {fill: true});
            run[x[0]] = round(run[x[0]] - amt); got0 += amt;
          });
          var rest0 = round(need - got0), past0 = f.date < today;
          // "Got it" saves a move with this key: the warning stays away (a new date or pot makes a new one)
          if (rest0 > 0.004) (ticked(db, p, "short:" + f.account + ":" + f.date) ? gotIt : items).push({key: "short:" + f.account + ":" + f.date, type: "warn", amount: rest0, what: accName(db, f.account) + (past0 ? " is " : " will be ") + money(rest0) + " short", why: f.what + (past0 ? " was due " : " on ") + nice(f.date) + ", and there isn't enough spare money to cover it yet."});
          run[f.account] = 0;
        }
      }
    });
    // 3b. the main account itself going under before payday (your partner's share of something you paid until you settle
    // up, a bill from it that came in higher): only the fallback pot can cover that, and the next pay tops it back up
    if (fb && bal[main] !== undefined) {
      // (with what you're due to pay your partner back before payday, which you pay from it)
      var outM = ahead.filter(function (f) { return f.account === main; }).map(function (f) { return {date: f.date, amount: f.amount}; });
      db.loans.forEach(function (l) { if (l.borrower === p) loanPlan(db, l).forEach(function (r) { if (!r.paid && r.date < per.next) outM.push({date: maxS(r.date, today), amount: -r.left}); }); });
      outM.sort(function (a, c) { return a.date < c.date ? -1 : a.date > c.date ? 1 : 0; });
      var lowM = avail(main), lowD = today, runM = lowM;
      outM.forEach(function (f) { runM = round(runM + f.amount); if (runM < lowM - 0.004) { lowM = runM; lowD = f.date; } });
      if (lowM < -0.004) {
        var needM = round(-lowM), canM = round(Math.min(needM, Math.max(0, avail(fb)))), whenM = lowD === today ? " is " + money(needM) + " under" : " would be " + money(needM) + " under on " + nice(lowD);
        if (canM > 0.004) plan("fill:" + main + ":" + lowD, fb, main, canM, "Move " + money(canM) + " from " + accName(db, fb) + " to " + accName(db, main), accName(db, main) + whenM + ". Your next pay tops the " + accName(db, fb) + " back up.", {fill: true});
        else (ticked(db, p, "short:" + main + ":" + lowD) ? gotIt : items).push({key: "short:" + main + ":" + lowD, type: "warn", amount: needM, what: accName(db, main) + whenM, why: "There isn't enough in your " + accName(db, fb) + " to cover it yet."});
      }
    }
    // 3c. a spending pot with less in it than its budgets still have left this period (a payday that was never sorted, say,
    // so its money stayed in the main account): what the main account can spare after its own payments goes across
    // (not in a first part-period or one without a payday: there the budgets are paid from the main account as it is)
    if (bal[main] !== undefined && per.pay && !per.opening && !items.some(function (it) { return it.payday; })) {
      var stF = budgetState(db, p, per), mainFree = avail(main) - mainKeep;
      ahead.forEach(function (f) { if (f.account === main && f.amount < 0) mainFree += f.amount; });
      items.forEach(function (it) { if (it.type === "move" && it.from === main) mainFree -= it.amount; });
      var wantF = dict();
      Object.keys(stF).forEach(function (id) { var sb = stF[id], ac = sb.budget.account; if (!ac || ac === main || !isSpend(db, sb.budget) || (db.byId[ac] || {}).owner !== p || sb.left <= 0.004) return; wantF[ac] = (wantF[ac] || 0) + sb.left; });
      Object.keys(wantF).forEach(function (ac) {
        var outA = 0; ahead.forEach(function (f) { if (f.account === ac && f.amount < 0) outA -= f.amount; });
        // (a pot that's below nothing even after the other moves To do asks for needs that much more: counted as nothing, it
        // was filled short, and the rest was asked for again once that was ticked)
        var gap = round(wantF[ac] + outA - avail(ac) - Math.max(0, avail(holdOf(db, ac) || "") || 0)), amt = round(Math.min(gap, Math.max(0, mainFree)));
        if (amt > 0.004) { plan("fund:" + ac + ":" + per.start, main, ac, amt, "Move " + money(amt) + " from " + accName(db, main) + " to " + accName(db, ac), accName(db, ac) + " has " + money(gap) + " less than its budgets still have left.", {fill: true}); mainFree -= amt; }
      });
    }
    // 4. loan repayments due
    db.loans.forEach(function (l) {
      if (l.lender !== p && l.borrower !== p) return;
      var overpaid = round(loanPaid(db, l, today) - (+l.amount || 0));
      if (overpaid > 0.004) items.push({key: "loanreturn:" + l.id, type: "loan", loan: l.id, amount: overpaid, date: today, lender: l.borrower, borrower: l.lender, what: l.lender === p ? "Return " + money(overpaid) + " to " + person(db, l.borrower).name : person(db, l.lender).name + " returns " + money(overpaid) + " to you", why: "A refund or correction left " + l.name + " overpaid. Tick only when the money has been returned."});
      loanPlan(db, l).forEach(function (r) {
        // (one partly paid under its own key, as when the monthly amount went up after it was ticked, still asks for the rest)
        if (r.paid || r.date > today) return;
        // (only what's still to pay of it, when part of it has been paid already)
        items.push({key: r.key, type: "loan", loan: l.id, amount: r.left, date: r.date, lender: l.lender, borrower: l.borrower,
          what: l.borrower === p ? "Pay " + person(db, l.lender).name + " " + money(r.left) : person(db, l.borrower).name + " pays you " + money(r.left),
          why: l.name + (r.date < today ? " (was due " + nice(r.date) + ")" : " · due today")});
      });
    });
    // 5. split payments between you two
    // (a pooled bill settled up since you last settled: said as that, when it's all of it)
    var bt = between(db, p, today), qn = person(db, bt.partner).name, pw = poolWhy(db, p, bt);
    if (bt.owedToMe > 0.004) items.push({key: "split:" + today, type: "settle", amount: bt.owedToMe, what: qn + " owes you " + money(bt.owedToMe), why: (pw || "For shared bills and split payments.") + " Tick when it arrives.", from: bt.partner, to: p, pool: !!pw});
    if (bt.iOwe > 0.004) items.push({key: "split:" + today, type: "settle", amount: bt.iOwe, what: "Pay " + qn + " " + money(bt.iOwe), why: pw || "For shared bills and split payments.", from: p, to: bt.partner, info: true, pool: !!pw});
    // two moves that undo each other, between the same two accounts (money to put back from a pot, and money for that
    // pot from the main account), are one move of the difference; ticking it saves both, each its own way round
    // (not for the bank feed, which matches its moves to each one as it is)
    var outItems = [];
    items.forEach(function (it) {
      if (db.looseOff || it.type !== "move" || it.payday || it.waiting) { outItems.push(it); return; }
      var j = -1; outItems.forEach(function (x, i) { if (j < 0 && x.type === "move" && !x.payday && !x.waiting && !x.pair && x.from === it.to && x.to === it.from) j = i; });
      if (j < 0) { outItems.push(it); return; }
      var x = outItems[j], big = x.amount >= it.amount ? x : it, small = big === x ? it : x, d = round(big.amount - small.amount);
      var fk = (big.keys || [{key: big.key, amount: big.amount}]).map(function (k) { return {key: k.key, amount: k.amount, from: big.from, to: big.to}; });
      var rk = (small.keys || [{key: small.key, amount: small.amount}]).map(function (k) { return {key: k.key, amount: k.amount, from: small.from, to: small.to}; });
      if (!(d > 0.004)) { outItems.splice(j, 1); return; }
      var m = {}; for (var q in big) m[q] = big[q];
      m.amount = d; m.pair = true; m.keys = fk.concat(rk); m.short = big.short ? round(Math.max(0, big.short - small.amount)) || false : false;
      m.what = "Move " + money(d) + " from " + big.fromName + " to " + big.toName;
      m.why = big.why + " (" + money(small.amount) + " of it stays, as it would only come back.)";
      outItems[j] = m;
    });
    // (a move of less than £1 isn't worth making, as on Pots: a penny's difference waits until there's more, payday's own
    // moves aside. Before, the old layout's To do could ask "Move £0.01 from Car pot to Main account")
    items = outItems.filter(function (it) { return it.type !== "move" || it.payday || it.waiting || !(it.amount < PC_MIN - 0.005); });
    items.gotIt = gotIt;
    return items;
  }

  // ---------- payday sort ----------
  function payday(db, p, per) { return memo(db, "pd|" + p + "|" + per.start + "|" + per.next, function () { return pd0(db, p, per); }); }
  function pd0(db, p, per) {
    var pl = planFor(db, p, per), main = mainOf(db, p), need = dict(), why = dict();
    var payAcc = (pl.lines.filter(function (l) { return l.isPay; })[0] || {}).account || main;
    pl.lines.forEach(function (l) {
      if (l.kind === "in") { if (l.account !== payAcc && !l.isPay) { need[l.account] = (need[l.account] || 0) - l.amount; } return; }
      if (l.catchup) (why[l.account] = why[l.account] || []).push("catching up " + money(l.amount));
      if (l.account === payAcc) return;
      need[l.account] = (need[l.account] || 0) + l.amount;
      if (!l.catchup) (why[l.account] = why[l.account] || []).push(l.name);
    });
    var already = pl.lines.filter(function (l) { return l.already; }).map(function (l) { return {account: l.account, name: accName(db, l.account), amount: l.amount, poolLeft: l.poolLeft || null}; });
    var moves = [];
    accountsOf(db, p).concat(db.accounts.filter(function (a) { return a.owner !== p; })).forEach(function (a) {
      var n = round(need[a.id] || 0); if (!(n > 0.004)) return;
      // (a pot that keeps its money in another until it's needed: payday moves it there, and To do moves it across
      // a few days before each payment)
      var to = holdOf(db, a.id) || a.id, ex = moves.filter(function (m) { return m.to === to; })[0], w = (why[a.id] || []).join(", ");
      if (ex) { ex.amount = round(ex.amount + n); ex.why = [ex.why, w].filter(Boolean).join(", "); } else moves.push({from: payAcc, to: to, amount: n, why: w});
    });
    var pay = pl.lines.filter(function (l) { return l.isPay; })[0] || null;
    // money that only comes into the pay's account later in the period (a loan repayment on the 28th, a second income)
    // isn't there on payday: the part of what's left for the remainder (a Cash ISA, say) that it pays for is moved once
    // it's in (later: a To do move then), rather than on payday, leaving the account overdrawn until it comes
    // (a repayment due on payday itself isn't there yet either when payday's moves are made: it's only in once it's paid)
    var late = 0, lateDate = "", lateNames = [], lateLoans = [], lateOccs = [];
    // (named as you'd say it: "Sophie's Sofa repayment", "Sophie's Rent share", "Side income")
    var lateName = function (l) { var it = db.byId[l.id] || {}; return l.loan ? person(db, it.borrower).name + "'s " + it.name + " repayment" : db.transfers.indexOf(it) >= 0 ? person(db, it.from).name + "'s " + (it.name || it.purpose || "payment") : l.name; };
    pl.lines.forEach(function (l) { if (l.kind === "in" && l.account === payAcc && l.date && (l.date > per.start || (l.loan && l.date >= per.start))) { late += l.amount; if (l.date > lateDate) lateDate = l.date; var nm = lateName(l); if (lateNames.indexOf(nm) < 0) lateNames.push(nm); if (!l.loan && l.occ) lateOccs.push({id: l.id, occ: l.occ, date: l.date}); if (l.loan) lateLoans.push({id: l.id, date: l.date}); } });
    var remAcc = pl.remainderBudget ? pl.remainderBudget.account || main : "", remMove = remAcc && remAcc !== payAcc ? moves.filter(function (m) { return m.to === remAcc; })[0] : null, later = [];
    if (remMove && late > 0.004) {
      var cut = round(Math.min(remMove.amount, late)); remMove.amount = round(remMove.amount - cut); if (!(remMove.amount > 0.004)) moves.splice(moves.indexOf(remMove), 1);
      later.push({from: payAcc, to: remAcc, amount: cut, date: lateDate, key: "late:" + per.start + ":" + remAcc, names: lateNames, loans: lateLoans, occs: lateOccs});
    }
    var landed = 0; pl.lines.forEach(function (l) { if (l.kind === "in" && l.account === payAcc) landed += l.amount; });
    var keeps = round(landed - moves.concat(later).reduce(function (t, m) { return t + m.amount; }, 0)), cover = null, uncovered = 0;
    // the pay doesn't stretch to everything: the pot that covers going over fills the whole gap (so the main
    // account still has its own budgets), as far as the money in it goes; the next pay tops it back up
    var fb = fallbackOf(db, p), gap0 = round(Math.max(pl.shortfall || 0, -keeps, 0)), gap = gap0, soon = 0;
    // money still to come that's more than what was held back for it: until it's in, the account has that much less, so
    // the pot that covers going over also covers what the account needs before then (its bills until then, catching it
    // up, and its budgets' share of the days until then), so it never goes under; the money that comes in is left over for next payday
    var wait = round(late - later.reduce(function (t, m) { return t + m.amount; }, 0));
    if (wait > 0.004) {
      var frac = Math.min(1, diff(per.start, lateDate) / Math.max(1, diff(per.start, per.next))), kept = payAcc === main ? pl.keptMain || 0 : 0, before = kept * frac;
      pl.lines.forEach(function (l) { if (l.account !== payAcc || l.kind === "in") return; if (l.kind === "spend") before += l.amount * frac; else if (l.kind === "bill" && (!l.date || l.date < lateDate)) before += l.amount; });
      soon = round(Math.max(0, before - (keeps + gap0 - wait + kept)));
      gap = round(gap0 + soon);
    }
    if (gap > 0.004) {
      var st = startOf(db, p), fbBal = 0;
      if (fb) { fbBal = (per.start === st ? startBalances(db, p) : balances(db, addDays(per.start, -1)))[fb] || 0; fbBal = round(Math.max(0, fbBal + (need[fb] > 0 ? need[fb] : 0))); }
      var amt = round(Math.min(gap, fbBal));
      if (amt > 0.004) { cover = {from: fb, to: payAcc, amount: amt, why: "This pay doesn't stretch to everything, so " + accName(db, fb) + " covers the gap", cover: true, key: "pay:" + per.start + ":cover"}; keeps = round(keeps + amt); }
      uncovered = round(gap - amt);
    }
    var estimate = pl.lines.some(function (l) { return l.estimate; });
    // soon: how much of the gap is only until that money comes in (soonFor: what it is, and when it's due)
    return {period: per, pay: pay, payAccount: payAcc, moves: moves, later: later, cover: cover, uncovered: uncovered, already: already, plan: pl, keeps: keeps, estimate: estimate, soon: soon, soonFor: soon > 0.004 ? {names: lateNames, date: lateDate} : null};
  }

  // ---------- between partners ----------
  function netParts(db,m) {
    if(!/^net:/.test(m.key||''))return null;
    try{
      var v=JSON.parse(m.key.slice(4)),main=mainOf(db,m.person),a=db.byId[v.account],sum=0;
      if(v.v!==1||!isIso(v.period)||!a||a.owner!==m.person||a.id===main||!Array.isArray(v.parts)||!v.parts.length||v.parts.length>50||!isFinite(+m.amount)||m.amount<0)return null;
      if(!((m.from===main&&m.to===a.id)||(m.to===main&&m.from===a.id)))return null;
      var seen=dict();
      for(var i=0;i<v.parts.length;i++){
        var k=v.parts[i];if(!isFinite(k.amount)||k.amount<=0||round(k.amount)!==k.amount||seen[k.key])return null;seen[k.key]=true;
        if(k.reverse){if(!/^back:/.test(k.key)||k.key.slice(-main.length-1)!==':'+main)return null;}
        else if(k.key!=='pay:'+v.period+':'+a.id&&k.key!=='fill:budget:'+v.period+':'+a.id)return null;
        sum+=k.reverse?-k.amount:k.amount;
      }
      if(Math.abs(round(sum)-(m.from===main?m.amount:-m.amount))>.004)return null;
      return v.parts;
    }catch(e){return null;}
  }
  // Gross allocations remain stable; these instructions reconcile only their
  // outstanding parts. Offset makes two equal partial transfers distinct.
  function paydaySteps(db,p,date,per) {
    per=per||periodAt(db,p,date);var pd=payday(db,p,per),main=pd.payAccount,groups=[],netted=dict(),since=planningRule(db,p,'payday.netFrom',per.start),enabled=isIso(since)&&per.start>=since&&main===mainOf(db,p);
    var state=budgetState(db,p,per),balancesNow=balances(db,date),budgetFloor=dict(),futureOut=dict(),baseMoves=pd.moves.slice();
    if(enabled){
      Object.keys(state).forEach(function(id){var s=state[id],a=db.byId[s.budget.account];if(a&&a.owner===p&&a.kind==='pot'&&isSpend(db,s.budget)){budgetFloor[a.id]=round((budgetFloor[a.id]||0)+Math.max(0,s.left));if(!baseMoves.some(function(m){return m.to===a.id;}))baseMoves.push({from:main,to:a.id,amount:0,why:'Keep the remaining spending allowance funded'});}});
      flows(db,date,addDays(per.next,-1)).forEach(function(f){futureOut[f.account]=(futureOut[f.account]||0)-f.amount;});
    }
    periods(db,p,startOf(db,p),addDays(date,1)).forEach(function(pk){if(pk.start>per.start)return;reimbursements(db,p,pk,date).forEach(function(g){if(g.kind==='back'&&g.to===main){var left=round(Math.max(0,g.amount-ticked(db,p,g.key)-(g.bank||0)));if(left>.004)groups.push(Object.assign({},g,{left:left}));}});});
    var steps=baseMoves.map(function(m){
      var key='pay:'+per.start+':'+m.to,paid=Math.min(m.amount,ticked(db,p,key)),left=round(Math.max(0,m.amount-paid));if(paid>.004&&left<PC_MIN)left=0;var backs=groups.filter(function(g){return g.from===m.to;}),back=round(backs.reduce(function(n,g){return n+g.left;},0)),parts=[{key:key,amount:left,reverse:false}];
      var target=budgetFloor[m.to]===undefined?null:round(budgetFloor[m.to]+Math.max(0,futureOut[m.to]||0)+Math.max(0,(pd.plan.reserveOut||{})[m.to]||0)),fill=enabled&&target!==null?round(Math.max(0,target-((balancesNow[m.to]||0)+left-back))):0;if(fill<PC_MIN)fill=0;
      var step=Object.assign({},m,{account:m.to,allocation:m.amount,paid:paid,key:key,remaining:left,from:m.from,to:m.to,offset:paid,parts:[],back:0,fill:fill,target:target,returned:!!db.payReturns[p+'|'+key]&&left>.004});
      step.settledBack=0;db.moves.forEach(function(mv){if(mv.dup||mv.person!==p||db.netReturns[mv.key])return;var ps=netParts(db,mv);if(ps){var v=JSON.parse(mv.key.slice(4));if(v.period===per.start&&v.account===m.to)ps.forEach(function(k){if(k.reverse)step.settledBack=round(step.settledBack+k.amount);});}});
      if(enabled&&(left>.004||fill>.004)&&(back>.004||paid>.004||fill>.004)&&((db.byId[m.to]||{}).kind!=='lisa'||back===0)){
        backs.forEach(function(g){parts.push({key:g.key,amount:g.left,reverse:true});netted[g.key]=g.left;});
        if(fill>.004)parts.push({key:'fill:budget:'+per.start+':'+m.to,amount:fill,reverse:false});
        parts=parts.filter(function(k){return k.amount>.004;});
        var amount=round(left+fill-back),payload={v:1,period:per.start,account:m.to,offset:paid,parts:parts},revisions=[];
        Object.keys(db.netReturns||{}).forEach(function(k){try{var v=JSON.parse(k.slice(4));if(v.period===per.start&&v.account===m.to)revisions.push(db.netReturns[k]);}catch(e){}});
        if(revisions.length)payload.revision=revisions.join(',');
        step.key='net:'+JSON.stringify(payload);step.parts=parts;step.back=back;step.remaining=Math.abs(amount);step.from=amount<0?m.to:main;step.to=amount<0?main:m.to;step.net=true;step.returned=step.returned||!!revisions.length;
      }
      return step;
    });
    return {period:per,payday:pd,enabled:enabled,steps:steps,netted:netted,remaining:round(steps.reduce(function(n,s){return n+(s.from===main?s.remaining:-s.remaining);},0))};
  }
  function partialNetKey(step,amount) {
    if(!step.net||!(amount>0)||amount>step.remaining+.004)return null;
    var v=JSON.parse(step.key.slice(4)),factor=amount/step.remaining,original=v.parts.map(function(k){return Math.round(k.amount*100);}),sign=v.parts.reduce(function(n,k){return n+(k.reverse?-k.amount:k.amount);},0)<0?-1:1,sum=0;
    v.parts.forEach(function(k){k.amount=Math.round(k.amount*100*factor);sum+=k.reverse?-k.amount:k.amount;});
    var difference=Math.round(amount*100)*sign-sum;
    for(var guard=0;difference&&guard<200;guard++)for(var i=0;i<v.parts.length&&difference;i++){var k=v.parts[i],delta=(difference>0?1:-1)*(k.reverse?-1:1);if(k.amount+delta>=0&&k.amount+delta<=original[i]){k.amount+=delta;difference-=delta*(k.reverse?-1:1);}}
    if(difference)return null;v.parts.forEach(function(k){k.amount=round(k.amount/100);});
    v.parts=v.parts.filter(function(k){return k.amount>.004;});return 'net:'+JSON.stringify(v);
  }

  // shared bills and the regular transfers that pay for them are settled by completed calendar month,
  // so a rent share sent on the 13th for rent on the 15th never shows as owed; split payments count straight away
  function between(db, p, today) {
    var q = partnerOf(db, p), owed = 0; // + means q owes p
    var st = maxS(startOf(db, p), startOf(db, q)), monthStart = today.slice(0, 8) + "01", month = {bills: 0, myShare: 0, theirShare: 0, paidIn: 0, paidOut: 0};
    // what each payment or bill owes is to the penny (half of £20.15 is the £10.08 that's settled), so settling up
    // leaves nothing over to drift into the next amount owed
    db.transactions.forEach(function (x) {
      if (!x.split || x.isBillPayment || x.date > today || x.date < st) return;
      if (x.person === p) owed += round(shareOf(db, x.split, q, +x.amount, x.person, x.date));
      if (x.person === q) owed -= round(shareOf(db, x.split, p, +x.amount, x.person, x.date));
    });
    db.bills.forEach(function (b) {
      if (!b.split || (b.person !== p && b.person !== q)) return;
      occurrences(db, b, st, addDays(today, 1)).forEach(function (o) {
        var theirs = round(shareOf(db, b.split, b.person === p ? q : p, o.amount, b.person, o.date)), sign = b.person === p ? 1 : -1;
        // (by the day it was scheduled for: a bill or share moved across a month end by a weekend stays in its own month)
        if ((o.sched || o.date) < monthStart) owed += sign * theirs;
        else { month.bills += o.amount; if (b.person === p) month.theirShare += theirs; else month.myShare += theirs; }
      });
    });
    db.transfers.forEach(function (t) {
      occurrences(db, t, st, addDays(today, 1)).forEach(function (o) {
        var sign = t.from === q && t.to === p ? -1 : t.from === p && t.to === q ? 1 : 0; if (!sign) return;
        if (!shareMade(db, t, o)) return;
        var md = shareMonthDay(db, t, o); if (!md) return;
        if (md < monthStart) owed += sign * o.amount;
        else if (sign < 0) month.paidIn += o.amount; else month.paidOut += o.amount;
      });
    });
    db.settlements.forEach(function (s) {
      if (s.loan || s.date > today || s.date < st) return;
      // (part of a regular payment counts in that payment's month, as the payment would have)
      // (known by its key: a part paid on the share's own day is still part of the share, not settling up)
      var md = settleMonthDay(db, s), part = shareSettle(db, s);
      if (part && md >= monthStart) { if (s.from === q && s.to === p) month.paidIn += +s.amount; if (s.from === p && s.to === q) month.paidOut += +s.amount; return; }
      if (s.from === q && s.to === p) owed -= +s.amount;
      if (s.from === p && s.to === q) owed += +s.amount;
    });
    // a pooled bill, the day after each bills month: the share of what it really came to, against the estimate's
    var pooled = poolTrue(db, p, q, st, today);
    pooled.forEach(function (x) { owed += x.amount; });
    // half a penny or less either way is all square (every share above is to the penny now, so this only matters for
    // an amount typed into the sheet with fractions of a penny)
    owed = Math.abs(owed) < 0.005 + 1e-7 ? 0 : round(owed);
    Object.keys(month).forEach(function (k) { month[k] = round(month[k]); });
    return {partner: q, owedToMe: owed > 0 ? owed : 0, iOwe: owed < 0 ? -owed : 0, net: owed, month: month, pools: pooled};
  }
  // the settling up of each pooled bill you share, once its bills month is over (by a date, and by the day the data was
  // loaded for: a month still going isn't settled yet): [{bill, month, date (the day it's settled), amount (+ your
  // partner owes you)}]
  function poolTrue(db, p, q, st, upTo) {
    var out = [], until = db.today && db.today < upTo ? db.today : upTo;
    db.bills.forEach(function (b) {
      if (!poolOn(db, b) || !b.split || (b.person !== p && b.person !== q) || partnerOf(db, b.person) !== (b.person === p ? q : p)) return;
      poolMonths(db, b, "2000-01-01", addDays(until, 1)).forEach(function (m) {
        if (m.next > until || !poolCounts(db, m) || (m.date ? m.date : m.end) < st) return;
        var a = round(m.owes - m.back); if (Math.abs(a) > 0.004) out.push({bill: b, month: m, date: m.next, amount: b.person === p ? a : -a});
      });
    });
    return out;
  }
  // what To do says about settling up when what's owed is all from a pooled bill's settling up (since you were last
  // square, or owed the other way), or "" when it isn't
  function poolWhy(db, p, bt) {
    var dir = bt.net > 0 ? 1 : -1, list = (bt.pools || []).filter(function (x) { return x.amount * dir > 0.004; }).sort(function (a, c) { return a.date < c.date ? -1 : a.date > c.date ? 1 : 0; });
    if (!list.length || !(Math.abs(bt.net) > 0.004)) return "";
    var i0 = 0; for (var i = list.length - 1; i > 0; i--) if (owedAt(db, p, addDays(list[i].date, -1)) * dir <= 0.004) { i0 = i; break; }
    var recent = list.slice(i0), sum = 0; recent.forEach(function (x) { sum += x.amount; });
    if (Math.abs(bt.net) > Math.abs(sum) + 0.005) return "";
    var q = bt.partner, b = recent[0].bill, nm = String(b.name).toLowerCase(), qn = person(db, q).name, range = dayRange(recent[0].month.start, recent[recent.length - 1].month.end);
    var payer = b.person === p, theyGetBack = sum < 0;   // sum < 0: you owe your partner
    var who = payer ? qn + "'s share of " : "Your share of ", goneOver = payer ? !theyGetBack : theyGetBack;
    return who + (goneOver ? nm + " going over, " : "what's left of " + nm + ", ") + range + ".";
  }
  function dayRange(a, b) { var d = function (x) { return (+x.slice(8, 10)) + " " + MONTHS[+x.slice(5, 7) - 1]; }; return d(a) + " to " + d(b); }

  // what between() says is owed (+ your partner owes you) at the end of a day, from running totals worked out once, so
  // asking for it on every payday back to the start costs nothing: split payments and settling up count from their day,
  // shared bills and regular payments between you once their calendar month is over
  function owedIndex(db, p) {
    return memo(db, "owix|" + p, function () {
      var q = partnerOf(db, p), st = maxS(startOf(db, p), startOf(db, q)), hz = addDays(maxS(db.today || st, st), 400), now = [], month = [];
      db.transactions.forEach(function (x) { if (!x.split || x.date < st) return; if (x.person === p) now.push([x.date, round(shareOf(db, x.split, q, +x.amount, x.person, x.date))]); if (x.person === q) now.push([x.date, -round(shareOf(db, x.split, p, +x.amount, x.person, x.date))]); });
      db.settlements.forEach(function (s) { if (s.loan || s.date < st) return; var md = settleMonthDay(db, s), part = shareSettle(db, s), into = part ? month : now, day = part ? md : s.date; if (s.from === q && s.to === p) into.push([day, -(+s.amount)]); if (s.from === p && s.to === q) into.push([day, +s.amount]); });
      db.bills.forEach(function (b) { if (!b.split || (b.person !== p && b.person !== q)) return; occurrences(db, b, st, hz).forEach(function (o) { if (db.today && o.date > db.today && (o.sched || o.date) <= db.today) return; month.push([o.sched || o.date, (b.person === p ? 1 : -1) * round(shareOf(db, b.split, b.person === p ? q : p, o.amount, b.person, o.date))]); }); });
      db.transfers.forEach(function (t) { var sign = t.from === q && t.to === p ? -1 : t.from === p && t.to === q ? 1 : 0; if (sign) occurrences(db, t, st, hz).forEach(function (o) { var md = shareMonthDay(db, t, o); if (md && (o.date > (db.today || "") || shareMade(db, t, o))) month.push([md, sign * o.amount]); }); });
      poolTrue(db, p, q, st, hz).forEach(function (x) { now.push([x.date, x.amount]); });
      var pack = function (list) { list.sort(function (a, c) { return a[0] < c[0] ? -1 : a[0] > c[0] ? 1 : 0; }); var dates = [], cum = [0]; list.forEach(function (x, i) { dates.push(x[0]); cum.push(cum[i] + x[1]); }); return {dates: dates, cum: cum}; };
      return {hz: hz, now: pack(now), month: pack(month)};
    });
  }
  // shared bills' money that builds up during a calendar month (Budgie 2): between() only counts a month's shared bills and
  // regular payments once the month is over, so a share your regular payments don't cover (a shared bill with no payment
  // for it, or one that costs more than the payment) isn't owed until the 1st, and until then it was spare in "whatever
  // is left" (and on the 1st Home went short by it). Your partner's shared bills count from each bill's day, against the
  // regular payments for that month, all of them (each one is kept for in its own right until it goes, so it isn't counted
  // twice): monthNet is that month's (+ your partner owes you) with its bills up to a day
  function month1(m) { var y = +m.slice(0, 4), n = +m.slice(5, 7) + 1; if (n > 12) { n = 1; y++; } return y + "-" + (n < 10 ? "0" : "") + n + "-01"; }
  function monthNet(db, p, mStart, upTo) {
    return memo(db, "mnet|" + p + "|" + mStart + "|" + upTo, function () {
      var q = partnerOf(db, p); if (!q || upTo < mStart) return 0;
      var st = maxS(startOf(db, p), startOf(db, q)), mEnd = addDays(month1(mStart), -1), net = 0, inM = function (d) { return !!d && d >= mStart && d <= mEnd; };
      db.bills.forEach(function (b) {
        if (!b.split || (b.person !== p && b.person !== q)) return;
        occurrences(db, b, maxS(st, addDays(mStart, -10)), addDays(mEnd, 11)).forEach(function (o) {
          if (o.skipped || !inM(o.sched || o.date) || o.date > upTo || o.date < st) return;
          net += (b.person === p ? 1 : -1) * round(shareOf(db, b.split, b.person === p ? q : p, o.amount, b.person, o.date));
        });
      });
      db.transfers.forEach(function (t) {
        var sign = t.from === q && t.to === p ? -1 : t.from === p && t.to === q ? 1 : 0; if (!sign) return;
        occurrences(db, t, maxS(st, addDays(mStart, -50)), addDays(mEnd, 50)).forEach(function (o) { if (!o.skipped && o.date >= st && inM(shareMonthDay(db, t, o))) net += sign * o.amount; });
      });
      return round(net);
    });
  }
  // what you'll owe your partner by `until` for shared bills: what's owed at `date` (a bills month that's over, split
  // payments, settling up), plus your share of each month still going (to `until`) that your regular payments don't cover.
  // {now: owed at date, total, extra: total - now}
  function sharedAhead(db, p, date, until) {
    var o = owedAt(db, p, date), m = date.slice(0, 8) + "01", last = until.slice(0, 8) + "01", ahead = 0;
    for (var i = 0; m <= last && i < 4; i++, m = month1(m)) ahead += Math.min(0, monthNet(db, p, m, until));
    var now = Math.max(0, -o), total = Math.max(0, -(o + ahead));
    return {now: round(now), total: round(total), extra: round(Math.max(0, total - now))};
  }
  // what builds up in a pay period [from, to): the shares in it that the regular payments don't cover, month by month
  function sharedBuild(db, p, from, to) {
    if (!partnerOf(db, p)) return 0;
    var a = addDays(from, -1), b = addDays(to, -1), m = a.slice(0, 8) + "01", last = b.slice(0, 8) + "01", sum = 0;
    for (var i = 0; m <= last && i < 4; i++, m = month1(m)) sum += Math.max(0, -monthNet(db, p, m, b)) - Math.max(0, -monthNet(db, p, m, a));
    return round(Math.max(0, sum));
  }
  function owedAt(db, p, date) {
    var ix = owedIndex(db, p); if (date >= ix.hz) return between(db, p, date).net;
    var o = ix.now.cum[lowerBound(ix.now.dates, addDays(date, 1))] + ix.month.cum[lowerBound(ix.month.dates, date.slice(0, 8) + "01")];
    return Math.abs(o) < 0.005 + 1e-7 ? 0 : round(o);
  }

  // ---------- today ----------
  function today(db, p, date) {
    var per = periodAt(db, p, date), daysLeft = Math.max(1, diff(date, per.next)), plan = planFor(db, p, per);
    var stt = budgetState(db, p, per), bal = balances(db, date), tiles = [], safe = 0, status = "On track", overs = [];
    var from0 = maxS(per.start, startOf(db, p)), dayNo = diff(from0, date) + 1, days = Math.max(1, diff(from0, per.next));
    budgetsOf(db, p, per).forEach(function (b) {
      var s = stt[b.id]; if (!s || !s.current) return;
      var mode = b.mode || "daily", tile = {id: b.id, name: b.name, mode: mode, amount: s.avail, spent: s.spent, left: s.left, over: s.over, covered: s.covered || 0, coveredBy: s.coveredBy || "", absorbed: s.absorbed || 0, pct: s.avail > 0 ? Math.min(100, Math.round(s.spent / s.avail * 100)) : (s.spent > 0 ? 100 : 0)};
      if (mode === "daily" || mode === "remainder") {
        var paceAmt = s.avail * dayNo / days; tile.day = round(Math.max(0, s.left) / daysLeft); tile.pace = round(paceAmt - s.spent); safe += tile.day;
      } else if (mode === "weekly") {
        var week = s.avail * 7 / days, weeksIn = Math.ceil(dayNo / 7), allowed = Math.min(s.avail, week * weeksIn);
        tile.week = round(week); tile.weekLeft = round(Math.max(0, allowed - s.spent)); tile.pace = round(allowed - s.spent);
        var dLeftWeek = 7 - ((dayNo - 1) % 7); tile.day = round(Math.min(tile.weekLeft / dLeftWeek, Math.max(0, s.left) / daysLeft * 7 / dLeftWeek)); safe += round(Math.max(0, s.left) / daysLeft);
      } else { tile.day = null; tile.pace = round(s.left); }
      tile.paceMark = Math.round(Math.min(1, dayNo / days) * 100);
      if (tile.pace < -0.5 && mode !== "oneoff") status = "A bit ahead";
      if (s.left < -0.004) overs.push({id: b.id, name: b.name, over: round(-s.left)});
      tiles.push(tile);
    });
    // a budget gone over that's been covered (the move from the pot that covers going over is ticked) isn't a worry:
    // it's said as that, and each one says what covered it
    if (overs.length) {
      var rbs = reimbursements(db, p, per, date);
      overs.forEach(function (o) {
        var gs = rbs.filter(function (g) { return g.kind === "over" && g.key.indexOf("cover:" + o.id + ":") === 0; });
        o.covered = gs.length > 0 && gs.every(function (g) { return ticked(db, p, g.key) + (g.bank || 0) >= g.amount - 0.004; });
        if (gs.length) o.from = accName(db, gs[0].from);
      });
      status = overs.every(function (o) { return o.covered; }) ? "Over, but covered" : "Over budget";
    }
    var cash = 0, main = mainOf(db, p);
    // cap by money actually there (spending accounts minus what's still due before payday)
    // (a one-off budget's money, gifts say, is spending money too: it's in the same pool and capped the same way)
    var capped = function (t) { return t.day !== null || (t.mode === "oneoff" && t.amount > 0.004); };
    var spendAccs = dict(); tiles.forEach(function (t) { var b = db.byId[t.id]; if (capped(t)) spendAccs[b.account || main] = true; });
    var committed = 0; flows(db, date, addDays(per.next, -1)).forEach(function (f) { if (spendAccs[f.account] && f.amount < 0) committed += f.amount; });
    unseenBills(db, p, date).forEach(function (r) { if (spendAccs[r.account]) committed -= r.amount; });
    if (spendAccs[main]) db.loans.forEach(function (l) { if (l.lender === p) committed -= Math.max(0, loanPaid(db, l, date) - (+l.amount || 0)); });
    Object.keys(spendAccs).forEach(function (a) { cash += bal[a] || 0; });
    // (a spending pot that keeps its money in a savings pot until it's needed: that pot's money is its money, when it
    // holds money for spending pots only, and it's only counted once)
    // (only what those spending pots are still to get: never more than they're owed, never the money other pots kept
    // there need before payday, and never an emergency fund: the pot that covers going over isn't counted)
    var heldIn = dict(), heldGap = dict(), heldUsed = dict(), fl0n = flows(db, date, addDays(per.next, -1)); Object.keys(spendAccs).forEach(function (a) { var h = holdOf(db, a); if (h && !spendAccs[h] && !(db.byId[h] || {}).fallback) heldIn[h] = true; });
    Object.keys(heldIn).forEach(function (h) {
      var claim = 0, others = 0;
      db.accounts.forEach(function (x) {
        if (x.owner !== p || holdOf(db, x.id) !== h) return;
        var out = 0; fl0n.forEach(function (f) { if (f.account === x.id && f.amount < 0) out -= f.amount; });
        if (spendAccs[x.id]) { var want = out; tiles.forEach(function (tl) { var b = db.byId[tl.id]; if (capped(tl) && (b.account || main) === x.id) want += Math.max(0, tl.left); }); claim += Math.max(0, want - Math.max(0, bal[x.id] || 0)); }
        else others += Math.max(0, out - Math.max(0, bal[x.id] || 0));
      });
      fl0n.forEach(function (f) { if (f.account === h && f.amount < 0) others -= f.amount; });
      var got = round(Math.min(claim, Math.max(0, (bal[h] || 0) - others))); cash += got; heldGap[h] = round(Math.max(0, claim - got)); heldUsed[h] = got;
    });
    // money set aside for a yearly cost that isn't due before payday isn't spare
    Object.keys(plan.setAside || {}).forEach(function (id) { var b = db.byId[id], acc = b ? b.account || main : ""; if (spendAccs[acc]) committed -= Math.min(plan.setAside[id], Math.max(0, bal[acc] || 0)); });
    // A funded spending allowance is usable while its money is still in Main.
    // Reserve every other pending allocation and Main's upcoming payments first.
    // Moving the same money into its pot must not change the daily guide.
    var items = todo(db, p, date), mainOutTodo = 0, owe0 = partnerOf(db, p) ? between(db, p, date).iOwe : 0;
    var payItem = function (it) { return it.payday || /^(pay|net):/.test(String(it.key || "")); };
    items.forEach(function (it) { if (it.type === "move" && !it.hold && !payItem(it) && it.from === main && !spendAccs[it.to]) mainOutTodo += Math.max(0, +it.amount || 0); });
    var fundingInMain=0, payGap=0, payOut=0, projectedPot=dict(),rules=spareRules(db,p,date),held=rules?Math.max(0,+rules.buffer||0):0;
    if(per.pay&&!per.opening&&!payPending(db,p,per,date)){
      var pd=payday(db,p,per), other=0,spending=0,mainDue=0;
      var journey=paydaySteps(db,p,date,per);
      // (what's still to move: ticked in the app, or made in the bank, in one go or in parts, as To do counts it)
      var ptk=dict();
      // (what payday leaves for "whatever is left", savings say, is what's left after everything else: still to be moved,
      // it gives way first and never makes a spending budget's money not there; Pots leaves it in Main as spare)
      var remB=pd.plan.remainderBudget,remAcc=remB&&remB.account&&remB.account!==main&&savingKind(db,remB.account)?remB.account:"",remLeft=remAcc?Math.max(0,pd.plan.remainder||0):0;
      var notRem=function(acc,left){if(acc!==remAcc||!(remLeft>0))return left;var r=Math.min(left,remLeft);remLeft-=r;return round(left-r);};
      if(journey.enabled)journey.steps.forEach(function(m){var left=m.from===main?Math.max(0,round(m.remaining-(m.paid>0.004?0:payMadeFor(db,p,m.from,m.account||m.to,per.start,date,ptk)))):0;if(spendAccs[m.account]){spending+=left;projectedPot[m.account]=(projectedPot[m.account]||0)+left;}else other+=notRem(m.account,left);});
      else pd.moves.forEach(function(m){var left=ticked(db,p,"pay:"+per.start+":"+m.to)>0.004?0:Math.max(0,round(m.amount-payMadeFor(db,p,m.from,m.to,per.start,date,ptk)));if(!spendAccs[m.to]&&!heldIn[m.to])left=notRem(m.to,left);if(spendAccs[m.to]){spending+=left;projectedPot[m.to]=(projectedPot[m.to]||0)+left;}else if(heldIn[m.to]){var sp=Math.min(left,heldGap[m.to]||0);heldGap[m.to]=(heldGap[m.to]||0)-sp;spending+=sp;other+=left-sp;}else other+=left;});
      flows(db,date,addDays(per.next,-1)).forEach(function(f){if(f.account===main&&f.amount<0)mainDue-=f.amount;});
      unseenBills(db,p,date).forEach(function(r){if(r.account===main)mainDue+=r.amount;});
      fundingInMain=round(Math.min(spending,Math.max(0,(bal[main]||0)-other-mainDue-held)));
      if(spendAccs[main])committed-=other;else{cash=round(cash+fundingInMain);payGap=round(Math.max(0,spending-fundingInMain));payOut=round(other+fundingInMain);}
      // A yearly-cost allocation arriving in a spending pot remains reserved.
      var used=0;Object.keys(plan.setAside||{}).forEach(function(id){var b=db.byId[id],acc=b?b.account||main:"",extra=Math.min(Math.max(0,plan.setAside[id]-Math.max(0,bal[acc]||0)),projectedPot[acc]||0,Math.max(0,fundingInMain-used));if(spendAccs[acc]){committed-=extra;used+=extra;}});
    } else if(!spendAccs[main]&&(per.opening||!per.pay)){
      // (a first part-period, or one without a payday: no payday moves to go by, so the spending pots' budgets still
      // to be put in them can be paid from what the main account has spare after its own payments)
      var want=0,mainDue0=0;tiles.forEach(function(tl){var b=db.byId[tl.id],acc=b?b.account||main:main;if(tl.day!==null&&acc!==main)want+=Math.max(0,tl.left);});
      Object.keys(spendAccs).forEach(function(a){want-=Math.max(0,bal[a]||0);});
      flows(db,date,addDays(per.next,-1)).forEach(function(f){if(f.account===main&&f.amount<0)mainDue0-=f.amount;});
      unseenBills(db,p,date).forEach(function(r){if(r.account===main)mainDue0+=r.amount;});
      var loans0=0;db.loans.forEach(function(l){if(l.borrower===p)loanPlan(db,l).forEach(function(r){if(!r.paid&&r.date<per.next)loans0+=Math.max(0,+r.left||0);});});
      fundingInMain=round(Math.min(Math.max(0,want),Math.max(0,(bal[main]||0)-mainDue0-held-mainOutTodo-loans0-owe0)));cash=round(cash+fundingInMain);
    }
    if(spendAccs[main])committed-=held;
    // money the To do says must go from a spending account into a bills pot before payday isn't spare, and a pot that
    // will be short for a bill with nothing to cover it means less than nothing is spare: both come off first
    var potShort = 0;
    items.concat(items.gotIt || []).forEach(function (it) {
      // (any move To do asks for out of a spending account into one that isn't: a bills pot, paying off a card, putting
      // money back. Payday's own moves are counted above, and a holding pot's move isn't from spending money.)
      if (it.type === "move" && !it.hold && !payItem(it) && spendAccs[it.from] && !spendAccs[it.to]) committed -= Math.max(0, +it.amount || 0);
      // (and money To do brings into a spending pot from elsewhere for one of its payments, the fallback pot covering a
      // bill say, is on its way to it)
      // (not from a pot that keeps spending pots' money: that's counted above already)
      else if (it.type === "move" && it.fill && !spendAccs[it.from] && !heldIn[it.from] && spendAccs[it.to]) cash += Math.max(0, +it.amount || 0);
      // (a spending account's own payments are already counted above: only another account's shortfall is added)
      // (the main account short because payday's moves to the spending pots would take more than it can spare: the part
      // of those moves it can't pay was never counted as spending money, so it isn't taken off again)
      else if (it.type === "warn" && /^short:/.test(it.key) && !spendAccs[it.key.split(":")[1]]) { var sa = Math.max(0, +it.amount || 0); if (it.key.split(":")[1] === main && payGap > 0) { var g0 = Math.min(sa, payGap); sa -= g0; payGap -= g0; } potShort += sa; }
    });
    // what you're due to pay back before payday, and what you owe your partner, come out of the main account too
    if (spendAccs[main]) {
      db.loans.forEach(function (l) { if (l.borrower === p) loanPlan(db, l).forEach(function (r) { if (!r.paid && r.date < per.next) committed -= Math.max(0, +r.left || 0); }); });
      committed -= owe0;
    } else if (owe0 > 0.004) {
      // (Main without spending budgets: what it can't pay of what's owed to your partner, after its own payments and the
      // moves To do takes out of it, comes out of the spending money)
      // (and payday's moves still to make out of it, with the spending money counted as still in it)
      var mainLeft = (bal[main] || 0) - held - mainOutTodo - payOut; fl0n.forEach(function (f) { if (f.account === main && f.amount < 0) mainLeft += f.amount; });
      unseenBills(db, p, date).forEach(function (r) { if (r.account === main) mainLeft -= r.amount; });
      committed -= Math.max(0, owe0 - Math.max(0, mainLeft));
    }
    committed -= potShort;
    var cashFree = round(Math.max(0, cash + committed)), short = round(Math.max(0, -(cash + committed)));
    // what's left in a budget is never more than the money that's really there: a "whatever is left" budget gives way
    // first (what's left is, by definition, what's there), then the others share what remains in proportion
    var leftSum = 0, remSum = 0;
    tiles.forEach(function (tl) { if (!capped(tl) || tl.left <= 0) return; leftSum += tl.left; if (tl.mode === "remainder") remSum += tl.left; });
    // (but when the pot check says every pot has what it needs, once its moves are made, with nothing short, the money
    // for what's left is there: Pots, Home, the Money tab, the partner view, Cooldown and "Can I buy this?" all say so,
    // whatever older moves the classic To do still lists. A tile only says how much of it arrives with the moves that
    // bring money in from savings, when there are any.)
    var pcT = null; try { pcT = potCheck(db, p, date); } catch (e) { pcT = null; }
    var covT = !!pcT && !pcT.waiting && !(pcT.short > 0.004), comingT = covT && pcT.moves.some(function (m) { return !spendAccs[m.from] && spendAccs[m.to]; });
    var cashRaw = cashFree;
    if (covT) { short = 0; if (leftSum > cashFree) cashFree = round(leftSum); }
    // (and when the pot check says it's short, that's the one figure: what's short comes off what's left to spend, no
    // more and no less, so Home's "£X short before payday" and its "Left to spend" are one sum on both phones; and with
    // nothing left to spend at all, it's still Pots' figure)
    else if (db.byBalance && pcT && !pcT.waiting && pcT.short > 0.004) { short = round(pcT.short); cashFree = cashRaw = round(Math.max(0, leftSum - short)); }
    if (leftSum > cashRaw + 0.004) {
      var cut = leftSum - cashRaw, remCut = Math.min(cut, remSum), restCut = cut - remCut, rest = leftSum - remSum;
      // (of the others, a budget whose own pot already has its money for it gives way last: what isn't there is first
      // taken from the ones whose money isn't in their pot yet, the main account's say)
      var potHas = dict(), safe = dict(), unsafeSum = 0;
      Object.keys(spendAccs).forEach(function (a) { if (a === main) return; var h = (bal[a] || 0) + (projectedPot[a] || 0); fl0n.forEach(function (f) { if (f.account === a && f.amount < 0) h += f.amount; }); potHas[a] = Math.max(0, h); });
      tiles.forEach(function (tl) { if (!capped(tl) || tl.left <= 0 || tl.mode === "remainder") return; var b = db.byId[tl.id], a = b && b.account || main, sv = potHas[a] !== undefined ? Math.min(tl.left, potHas[a]) : 0; if (potHas[a] !== undefined) potHas[a] -= sv; safe[tl.id] = sv; unsafeSum += tl.left - sv; });
      var unCut = Math.min(restCut, unsafeSum), safeCut = restCut - unCut, safeSum = rest - unsafeSum;
      // (each area's part to the penny, and the pennies of rounding on the area with the most cut, so the areas' cuts add
      // up to the whole cut: "£X short" and Left to spend always differ by exactly £X)
      var bys = [], byAll = 0, byRound = 0;
      tiles.forEach(function (tl) {
        if (!capped(tl) || tl.left <= 0) return;
        var sv = safe[tl.id] || 0, by = tl.mode === "remainder" ? (remSum > 0 ? remCut * tl.left / remSum : 0) : (unsafeSum > 0 ? unCut * (tl.left - sv) / unsafeSum : 0) + (safeSum > 0 ? safeCut * sv / safeSum : 0);
        byAll += by; if (by < 0.005) return; bys.push({tl: tl, by: round(by)}); byRound += round(by);
      });
      var penny = round(round(byAll) - byRound); if (Math.abs(penny) > 0.004 && bys.length) { var big = bys.slice().sort(function (x, y) { return y.by - x.by; })[0]; big.by = round(Math.min(big.tl.left, Math.max(0, big.by + penny))); }
      bys.forEach(function (x) {
        var tl = x.tl, by = x.by;
        if (covT) { if (comingT) tl.arriving = round(by); return; }
        tl.notThere = round(by); tl.planLeft = tl.left; tl.left = round(Math.max(0, tl.left - by));
        if (tl.mode === "remainder") tl.amount = round(tl.spent + tl.left);
        if (tl.day !== null) tl.day = round(tl.left / daysLeft); if (tl.weekLeft !== undefined) tl.weekLeft = round(Math.min(tl.weekLeft, tl.left));
      });
    }
    // (pay due that the bank hasn't shown yet: what it covers isn't short, it's on its way)
    var perW = periodAt(db, p, date), pdW = payPending(db, p, perW, date) ? payday(db, p, perW) : null, payWay = pdW && pdW.pay ? round(+pdW.pay.amount || 0) : 0;
    if (payWay > 0.004 && short > 0.004) { short = round(Math.max(0, short - payWay)); if (!(short > 0.004)) status = "Pay on its way"; }
    if (short > 0.004) status = "Short";
    // (budgets with money left but none of it really there: not on track)
    else if (cashFree < 0.005 && leftSum > 0.004 && /On track/.test(status)) status = "No spare cash";
    // Rebase only when money changes, not merely when the calendar advances.
    var anchor = maxS(per.start, startOf(db, p));
    db.transactions.forEach(function (x) { if (x.date <= date && x.date >= anchor && ((x.person === p && (spendAccs[x.account || main] || x.budget)) || (x.person !== p && x.split && myShare(db, p, x)))) anchor = x.date; });
    db.moves.forEach(function (x) { if (!x.dup && x.person === p && x.date <= date && x.date > anchor && (spendAccs[x.from] || spendAccs[x.to])) anchor = x.date; });
    var vprev = dict(); db.valuations.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (+a.updated || 0) - (+b.updated || 0); }).forEach(function (v) { if (!spendAccs[v.account] || v.date > date) return; var prev = vprev[v.account]; if ((!prev || round(prev.amount) !== round(v.amount)) && v.date > anchor) anchor = v.date; vprev[v.account] = v; });
    var allowanceDays = Math.max(1, diff(anchor, per.next));
    safe = 0; tiles.forEach(function (tile) { if (tile.day !== null) safe += Math.max(0, tile.left) / allowanceDays; });
    var cap = round(cashFree / allowanceDays), budgetDay = round(safe);
    if (safe > cap) { safe = cap; status = cashFree <= 0 ? "No spare cash" : status; }
    var nxt = payDates(db, p, addDays(date, 1), addDays(date, 70))[0] || per.next, nplan = planFor(db, p, periodAt(db, p, nxt));
    // what's spare in the main account now (beyond what its budgets and bills still need) goes where whatever's left
    // goes on payday: said when that's somewhere else, a Cash ISA say
    var lo = nplan.lines.filter(function (l) { return l.leftover; })[0], rl = nplan.lines.filter(function (l) { return l.remainder; })[0], spare = null;
    if (lo && rl && rl.account !== main && rl.amount > 0.004) spare = {amount: round(Math.min(lo.amount, rl.amount)), to: rl.account, toName: accName(db, rl.account), date: nxt};
    return {heldUsed: heldUsed, date: date, period: per, plan: plan, daysLeft: daysLeft, allowanceDays: allowanceDays, allowanceFrom: anchor, safe: round(safe), cash: round(cash), needed: round(Math.max(0, -committed)), cashDay: cap, budgetDay: budgetDay, status: status, overs: overs, tiles: tiles, cashFree: cashFree, fundingInMain:fundingInMain, nextPay: nxt,
      nextPayAmount: (nplan.lines.filter(function (l) { return l.isPay; })[0] || {}).amount || 0, spare: spare,
      short: short, todo: items, coming: coming(db, p, date, 14)};
  }
  // Daily allowance envelopes: the original period allocation accrues independently
  // in each category. Purchases never rebase the other categories' earning rate.
  // Carry-in is available on day one; existing rollover rules remain in budgetState.
  function dailyAllowances(db,p,date,t) {
    t=t||today(db,p,date);var per=t.period,from=maxS(per.start,startOf(db,p)),days=Math.max(1,diff(from,per.next)),elapsed=Math.max(0,Math.min(days,diff(from,date)+1)),state=budgetState(db,p,per),parts=[];
    // (a pay that came in short, with nothing to cover the gap: the budgets build up more slowly, in proportion, so the
    // money that is there lasts to payday instead of all being offered early on)
    var pace=1;if(per.pay&&!per.opening){var u=payday(db,p,per).uncovered,tot=0;Object.keys(state).forEach(function(id){var s=state[id],m=s.budget.mode||'daily';if(s.current&&isSpend(db,s.budget)&&m!=='oneoff')tot+=Math.max(0,s.amount);});if(u>0.004&&tot>0.004)pace=Math.max(0,(tot-u)/tot);}
    Object.keys(state).forEach(function(id){var s=state[id],mode=s.budget.mode||'daily';if(!s.current||!isSpend(db,s.budget)||mode==='oneoff')return;
      var tl=(t.tiles||[]).filter(function(x){return x.id===id;})[0],base=Math.max(0,s.amount)*pace,earned=round(base*elapsed/days),spent=spentOn(db,p,s.budget,from,minS(addDays(date,1),per.next)),balance=round(s.carryIn+earned-spent),left=round(Math.min(s.avail-spent,s.left));
      parts.push({id:id,name:s.budget.name,notThere:tl&&tl.notThere||0,usable:tl&&tl.notThere?tl.left:left,limitDays:days,daily:round(base/days),carry:s.carryIn,earned:earned,spent:spent,balance:balance,available:round(Math.max(0,Math.min(balance,left))),early:round(Math.max(0,-balance)),left:left,limit:s.avail,days:elapsed});
    });
    var available=round(parts.reduce(function(n,x){return n+x.available;},0)),cashAvailable=round(Math.min(available,Math.max(0,t.cashFree)));
    // (each category's share of what cash allows, so the categories always add up to the total shown)
    // (no category's share is more than its budget really has left today: a "whatever is left" one that isn't there gets
    // none, rather than taking another category's money)
    var cap=parts.map(function(x){var tl=(t.tiles||[]).filter(function(y){return y.id===x.id;})[0];return round(Math.max(0,tl&&tl.notThere?Math.min(x.available,tl.left):x.available));}),capSum=round(cap.reduce(function(n,c){return n+c;},0));
    cashAvailable=round(Math.min(cashAvailable,capSum));
    var ratio=capSum>0.004?cashAvailable/capSum:0,given=0;parts.forEach(function(x,i){x.cash=i===parts.length-1?round(Math.max(0,cashAvailable-given)):round(cap[i]*ratio);given=round(given+x.cash);});
    return {date:date,period:per,from:from,days:days,elapsed:elapsed,pace:round(pace),parts:parts,daily:round(parts.reduce(function(n,x){return n+x.daily;},0)),builtUp:available,available:cashAvailable,cashLimited:cashAvailable<available-.004};
  }
  function coming(db, p, date, days) {
    var to = addDays(date, days + 1), out = [], from = addDays(date, 1);
    var add = function (o, kind, name, amount, account, sign) { out.push({date: o.date, key: o.key, item: o.item.id, table: kind, name: name, amount: round(amount), sign: sign, account: accName(db, account), changed: o.changed}); };
    // (a pooled estimate shows what's still to be paid of its bills month, once, and not at all once that's nothing)
    db.bills.forEach(function (b) {
      if (b.person !== p) return;
      occurrences(db, b, from, to).forEach(function (o) {
        var m = poolOn(db, b) ? poolMonthAt(db, b, o.sched) : null;
        if (!m) { add(o, "bills", b.name, o.amount, b.account, -1); return; }
        var left = round(Math.max(0, m.estimate - m.actual));
        if (m.occKey === o.key && left > 0.004) add(o, "bills", b.name, left, b.account, -1);
      });
    });
    db.income.forEach(function (i) { if (i.person === p) occurrences(db, i, from, to).forEach(function (o) { add(o, "income", i.isPay ? "Payday" : i.name, o.amount, i.account, 1); }); });
    db.transfers.forEach(function (t) {
      if (t.from === p || t.to === p) occurrences(db, t, from, to).forEach(function (o) { add(o, "transfers", t.from === p ? (t.name || "Transfer") + " to " + person(db, t.to).name : person(db, t.from).name + ": " + (t.name || "transfer"), o.amount, t.from === p ? t.fromAccount : t.toAccount, t.from === p ? -1 : 1); });
    });
    db.loans.forEach(function (l) { loanPlan(db, l).forEach(function (r) { if (r.paid || r.date < from || r.date >= to) return; if (l.borrower === p) out.push({date: r.date, key: r.key, item: l.id, table: "loans", name: "Pay " + person(db, l.lender).name + " back", amount: r.left, sign: -1, account: accName(db, mainOf(db, p))}); if (l.lender === p) out.push({date: r.date, key: r.key, item: l.id, table: "loans", name: person(db, l.borrower).name + " pays you back", amount: r.left, sign: 1, account: accName(db, mainOf(db, p))}); }); });
    return out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  }
  // everything due on each day of a month, for the calendar
  function calendar(db, p, year, month) {
    var from = ymd(year, month, 1), to = ymd(year, month + 1, 1), days = {};
    // (coming() looks from the day after the one it's given, up to and including the number of days after it, so the
    // last day of the month is in too)
    var all = coming(db, p, addDays(from, -1), diff(from, to));
    all.forEach(function (c) { (days[c.date] = days[c.date] || []).push(c); });
    return days;
  }

  // ---------- pots view ----------
  function pots(db, p, date) {
    var bal = balances(db, date), items = todo(db, p, date), pend = dict();
    items.forEach(function (t) { if (t.type === "move") { pend[t.from] = (pend[t.from] || 0) - t.amount; pend[t.to] = (pend[t.to] || 0) + t.amount; } });
    // (what should be there also takes off a bill due today the bank hasn't taken yet, and adds a pay that's on its way)
    unseenBills(db, p, date).forEach(function (r) { if (r.date >= addDays(date, -2)) pend[r.account] = (pend[r.account] || 0) - (+r.amount || 0); });
    var perP = periodAt(db, p, date); if (payPending(db, p, perP, date)) { var pdP = payday(db, p, perP); if (pdP.pay) pend[pdP.payAccount] = (pend[pdP.payAccount] || 0) + pdP.pay.amount; }
    return accountsOf(db, p).filter(function (a) { return /main|pot|saving/.test(a.kind || "pot"); }).map(function (a) {
      return {id: a.id, name: a.name, kind: a.kind, purpose: a.purpose, now: round(bal[a.id] || 0), should: round((bal[a.id] || 0) + (pend[a.id] || 0)), pending: round(pend[a.id] || 0), fallback: !!a.fallback};
    });
  }

  // ---------- payments out ----------
  // Everything that goes out in one pay period, as one list: the bills planned, regular payments to your partner and loan
  // repayments due, and the payments actually made (logged by hand or from the bank). Each says where it stands:
  //   paid (you said so, or the bank saw it go out; a payment made is paid; a repayment that's been paid),
  //   due (its day is today or still to come), late (its day has gone and nothing says it was paid), skipped (this one
  //   isn't happening). A planned bill the bank has matched is that bill, paid: it never comes in as a payment as well.
  // A pooled bill's estimate is one row (how much of it the real bills have used so far); those real bills are in it.
  // [{kind: bill | transfer | loan | payment, status, via (bank | ticked | logged | ""), id, key (the occurrence or loan
  //   repayment), item, table, name, date, amount, account, category, split, pool {actual, estimate, closed} | null,
  //   skipId, paidId, left (a repayment part paid), and for a payment: note, budget, review, bank}]
  function outgoings(db, p, per, today) {
    var st = startOf(db, p), from = per.start, to = per.next, main = mainOf(db, p), out = [];
    var stat = function (date, paid) { return paid ? "paid" : date < today ? "late" : "due"; };
    db.bills.forEach(function (b) {
      if (b.person !== p) return;
      occurrencesAll(db, b, from, to).forEach(function (o) {
        if (o.date < st) return;
        var row = {kind: "bill", id: o.key, key: o.key, orig: o.orig, item: b.id, table: "bills", name: b.name, date: o.date, amount: o.amount, account: b.account || main, category: b.category || "", split: b.split || "",
          changed: !!o.changed, skipId: o.skipId || "", paidId: o.paidId || "", via: o.via || "", pool: null};
        var pm = !o.skipped && poolOn(db, b) && pooledOn(db, b, o.sched) ? poolMonthAt(db, b, o.sched) : null;
        if (pm && pm.occKey === o.key) { row.pool = {actual: round(pm.actual), estimate: round(pm.estimate), closed: !!pm.closed, start: pm.start}; row.amount = round(pm.estimate); row.status = pm.closed || pm.actual >= pm.estimate - 0.004 ? "paid" : "due"; row.via = row.status === "paid" ? "logged" : ""; }
        else row.status = o.skipped ? "skipped" : stat(o.date, !!o.paid);
        out.push(row);
      });
    });
    db.transfers.forEach(function (t) {
      if (t.from !== p) return;
      occurrencesAll(db, t, from, to).forEach(function (o) {
        if (o.date < st) return;
        out.push({kind: "transfer", id: o.key, key: o.key, orig: o.orig, item: t.id, table: "transfers", name: (t.name || "Transfer") + " to " + person(db, t.to).name, date: o.date, amount: o.amount, account: t.fromAccount || main, category: "",
          split: "", changed: !!o.changed, skipId: o.skipId || "", paidId: o.paidId || "", via: o.via || "", pool: null, status: o.skipped ? "skipped" : stat(o.date, !!o.paid)});
      });
    });
    db.loans.forEach(function (l) {
      if (l.borrower !== p) return;
      loanPlan(db, l).forEach(function (r) {
        if (r.date < from || r.date >= to || r.date < st) return;
        out.push({kind: "loan", id: r.key, key: r.key, orig: r.date, item: l.id, table: "loans", name: "Pay " + person(db, l.lender).name + " back", date: r.date, amount: r.amount, left: r.left, account: main, category: l.name || "Loan",
          split: "", changed: false, skipId: "", paidId: "", via: r.paid ? "ticked" : "", pool: null, status: stat(r.date, r.paid)});
      });
    });
    db.transactions.forEach(function (x) {
      if (x.person !== p || !(+x.amount > 0) || x.isBillPayment || x.date < from || x.date >= to || isPoolTx(db, x)) return;
      var b = db.byId[x.budget], bank = !!x.bankId || /^bk-/.test(String(x.id));
      out.push({kind: "payment", id: x.id, key: x.id, orig: x.date, item: x.id, table: "transactions", name: x.note || (b ? b.name : "Payment"), date: x.date, amount: round(+x.amount), account: x.account || main, category: b ? b.name : "", split: x.split || "",
        changed: false, skipId: "", paidId: "", via: bank ? "bank" : "logged", pool: null, status: "paid", note: x.note || "", budget: x.budget || "", review: x.review === true || /^true$/i.test(String(x.review)), bank: bank});
    });
    return out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
  }

  // money lent to you by someone outside Budgie (Dad's car loan, say) is for what it was lent for, not spare: from the day
  // it's lent until its first repayment is due (or for 60 days, with no repayments set) it's kept in Main, never swept
  // to savings. Only as far as Main has it spare, so it can't make anything short; and what's been paid out of Main
  // since that isn't in a budget or a bill (the car itself, say) is taken to be what it was for, so that much is spent
  function lentFor(db, p, date) {
    var out = [], main = mainOf(db, p);
    db.loans.forEach(function (l) {
      if (l.borrower !== p || !outsider(db, l.lender) || !isIso(l.date) || l.date > date || !(+l.amount > 0)) return;
      var until = isIso(l.repayFrom) ? l.repayFrom : addDays(l.date, 60); if (date >= until) return;
      var used = 0; db.transactions.forEach(function (x) { if (x.person === p && +x.amount > 0 && (x.account || main) === main && !x.budget && !x.isBillPayment && !x.refundOf && x.date >= l.date && x.date <= date) used += +x.amount; });
      var left = round((+l.amount || 0) - loanPaid(db, l, date) - used); if (left > 0.004) out.push({loan: l, amount: left, who: person(db, l.lender).name, until: until});
    });
    return out;
  }
  // Ordered spare-money rules. All suggestions are read-only; money moves only in the bank.
  function spareRules(db, p, date) {
    var raw = setting(db, p, "spare.rules", ""), cfg;
    try { cfg = JSON.parse(raw); } catch (e) { return null; }
    if (!cfg || cfg.version !== 1 || !isIso(cfg.since) || (date && date < cfg.since)) return null;
    return cfg;
  }
  function spareMoney(db, p, date) {
    var cfg = spareRules(db, p, date), main = mainOf(db, p), per = periodAt(db, p, date), bal = balances(db, date), out = {configured: !!cfg, available: 0, reserve: 0, buffer: 0, moves: [], held: 0};
    if (!cfg) return out;
    var pl = planFor(db, p, per), state = budgetState(db, p, per), reserve = 0, held = 0;
    Object.keys(state).forEach(function (id) { var s = state[id]; if ((s.budget.account || main) === main) reserve += Math.max(0, s.left); });
    // Use outgoings alone: uncertain future income cannot make today's cash spare.
    flows(db, date, addDays(per.next, -1)).forEach(function (f) { if (f.account === main && f.amount < 0) reserve -= f.amount; });
    unseenBills(db, p, date).forEach(function (r) { if (r.account === main) reserve += r.amount; });
    Object.keys(pl.setAside || {}).forEach(function (id) { var b = db.byId[id]; if (b && (b.account || main) === main) reserve += pl.setAside[id]; });
    var bt = between(db, p, date); reserve += Math.max(0, bt.iOwe || 0);
    if (db.byBalance && bt.partner) reserve += sharedAhead(db, p, date, addDays(per.next, -1)).extra;
    db.loans.forEach(function (l) { if (l.lender === p) reserve += Math.max(0, loanPaid(db, l, date) - (+l.amount || 0)); });
    db.loans.forEach(function (l) { if (l.borrower === p) loanPlan(db, l).forEach(function (r) { if (!r.paid && r.date < per.next) reserve += r.left; }); });
    lentFor(db, p, date).forEach(function (x) { reserve += x.amount; });
    db.transactions.forEach(function (x) { if (x.person !== p || x.amount >= 0 || (x.account || main) !== main || x.date < cfg.since || x.date > date || x.refundOf || x.budget) return; if (x.review || !cfg.oneoff) held -= x.amount; });
    if (!cfg.repayments) db.settlements.forEach(function (s) { if (s.to === p && s.loan && !payout(s) && s.date >= cfg.since && s.date <= date && (s.toAccount || main) === main) held += +s.amount || 0; });
    var prev = prevPeriod(db, p, per);
    if (!cfg.unspent && prev && prev.start >= cfg.since) { var old = budgetState(db, p, prev); Object.keys(old).forEach(function (id) { var s = old[id]; if (!s.budget.carry && (s.budget.account || main) === main) held += Math.max(0, s.left); }); }
    if (!cfg.ended && prev) { var current = {}; pl.lines.forEach(function (l) { if (l.kind === "bill") current[l.id] = true; }); planFor(db, p, prev).lines.forEach(function (l) { var bill = db.byId[l.id]; if (l.kind === "bill" && !l.catchup && !current[l.id] && bill && db.bills.indexOf(bill) >= 0 && bill.end && bill.end < per.start) held += l.amount; }); }
    out.reserve = round(reserve); out.buffer = round(Math.max(0, +cfg.buffer || 0)); held = Math.min(held, Math.max(0, (bal[main] || 0) - reserve - out.buffer)); out.held = round(held);
    var free = round(Math.max(0, (bal[main] || 0) - reserve - out.buffer - held)); out.available = free;
    if (payPending(db, p, per, date) || (cfg.when === "payday" && (date !== per.start || !per.pay))) return out;
    // Finish essential funding before suggesting saving, including pots that need their payday allocation.
    if (todo(db, p, date).some(function (it) { return it.type === "warn" || it.short || (it.type === "move" && !it.direct); })) return out;
    var targets = [];
    if (cfg.emergency && cfg.emergency !== cfg.savings && +cfg.target > 0) targets.push({id: cfg.emergency, need: Math.max(0, +cfg.target - (bal[cfg.emergency] || 0)), name: "Build your emergency fund"});
    if (cfg.savings) targets.push({id: cfg.savings, need: Infinity, name: "Save what's spare"});
    var used = dict(); targets.forEach(function (t) { var a = db.byId[t.id]; if (used[t.id] || !a || a.owner !== p || a.id === main || !/^(pot|saving|isa)$/.test(a.kind)) return; used[t.id] = true; var amount = round(Math.min(free, t.need)); if (!(amount > 0.004)) return; free = round(free - amount); var key = "sweep:" + date + ":" + a.id; out.moves.push({key: key, keys: [{key: key, amount: amount}], type: "move", from: main, to: a.id, fromName: accName(db, main), toName: a.name, amount: amount, what: "Move " + money(amount) + " to " + a.name, why: t.name + ". Your bills, daily challenge, spending and " + money(out.buffer) + " Main buffer are kept first.", sweep: true}); });
    return out;
  }

  function unseenBills(db, p, date) {
    if (!bankFed(db, p)) return [];
    var latest = dict(); db.valuations.forEach(function (v) { if (/^bk-/.test(String(v.id)) && v.date <= date && v.date > (latest[v.account] || "")) latest[v.account] = v.date; });
    var per = {start: maxS(startOf(db, p), addDays(date, -35)), next: addDays(date, 1)};
    return outgoings(db, p, per, date).filter(function (r) { return (r.status === "late" || r.status === "due" && r.date === date) && !r.pool && r.kind !== "payment" && r.kind !== "loan" && latest[r.account] >= r.date; });
  }

  // ---------- pot check (2.0) ----------
  // Balance first. What is really in each account (the bank's latest read, plus anything since), what each one has to
  // hold from today until payday, and the fewest moves that put it right. Nothing here is ticked off: a move is done when
  // the balances say so, however it was made (in one go through the main account, in parts, early). Accounts:
  //   {id, name, kind, role, has, need, diff, bank, read, needs: [{what, amount, kind, date?, late?}], status}
  //   role: main | spend (a pot that pays for budgets) | bills (a pot that pays bills, or keeps their money) | credit
  //   (a credit card: has is minus what's owed) | saving (savings, never asked to pay for anything) | elsewhere (ISA, LISA,
  //   pension: outside the bank). status: ok | short | extra | "" (nothing to say)
  // moves: [{from, to, amount, kind (in: money into the main account | out: money out of it), why: [{what, amount}]}],
  // money into the main account first. spare: what the main account has after everything it has to cover and every move.
  // waiting: payday's pay hasn't landed yet (nothing is asked for until it has).
  var PC_MIN = 1;   // pounds: a difference smaller than this isn't worth a move
  // a move ticked on Pots with a saving netted into it: "check:<day>:<from>:<to>:saved:<amount>" (into the pot it's for), or
  // ":saved:<amount>@<pot>" (a saving into another pot that was netted away to nothing, carried on this move)
  var SAVED_TOK = /:saved:(\d+(?:\.\d+)?)(?:@([^:]+))?/g;
  function savedFor(m, acc) {
    var k = String(m.key || ""), t = 0, hit = false, r; if (!/^check:/.test(k)) return null;
    SAVED_TOK.lastIndex = 0; while ((r = SAVED_TOK.exec(k))) if (r[2] ? r[2] === acc : (m.from === acc || m.to === acc)) { t += +r[1]; hit = true; }
    return hit ? round(t) : null;
  }
  // pay-sized money in, in the days before payday, that hasn't been said to be the pay or not (Home asks): [{x, account,
  // amount}]. It's next pay month's, so neither the pot check nor Plan counts it as this month's spare money
  function earlyPayIn(db, p, date) {
    var main = mainOf(db, p), out = [], seen = dict();
    db.income.forEach(function (i) {
      if (i.person !== p || !toBool(i.isPay)) return;
      occurrences(db, i, addDays(date, -12), addDays(date, 13)).forEach(function (o) {
        if (o.paid || o.date <= date) return;
        if ((db.byItem.exceptions[i.id] || []).some(function (x) { return x.date === o.orig && (/paid/i.test(String(x.action || "")) || /-early-/.test(String(x.id))); })) return;
        var acc = i.account || main;
        db.transactions.forEach(function (x) {
          if (x.person !== p || !(+x.amount < 0) || x.budget || x.incomeReceipt || (x.account || main) !== acc || x.date > date || x.date < addDays(o.date, -12)) return;
          if (Math.abs(-x.amount - o.amount) > o.amount * 0.15 || setting(db, p, "earlypay.no." + x.id, "")) return;
          out.push({x: x, account: acc, amount: -x.amount});
        });
      });
    });
    return out;
  }
  function potCheck(db, p, date) { return memo(db, "pc|" + p + "|" + date, function () { return pc0(db, p, date); }, function () { db.pcBusy = (db.pcBusy || 0) + 1; return null; }); }
  // the bank reads this person's main account, so a move is done when the bank shows it and there's nothing to tick in
  // Budgie. One rule for Home, Payday and the emails. Its last reading has to be recent (within the last 3 days): a bank
  // that has stopped reading (disconnected, or waiting to be approved again) never sees the moves, so they're ticked
  // in Budgie again rather than asked for over and over
  function bankSees(pc) {
    if (!pc || !pc.accounts) return false;
    var m = pc.accounts.filter(function (r) { return r.role === "main"; })[0];
    return !!m && !!m.bank && !!m.read && !!pc.date && m.read >= addDays(pc.date, -3);
  }
  function pc0(db, p, date) {
    var per = periodAt(db, p, date), main = mainOf(db, p), bal = balances(db, date), cfg = spareRules(db, p, date), fb = fallbackOf(db, p);
    var accs = accountsOf(db, p), row = dict(), list = [], read = dict();
    db.valuations.forEach(function (v) { if (/^bk-/.test(String(v.id || "")) && v.date <= date && v.date > (read[v.account] || "")) read[v.account] = v.date; });
    var savingTo = dict();
    budgetsOf(db, p, per).forEach(function (b) { if ((b.mode === "saving" || b.mode === "remainder") && b.account) savingTo[b.account] = true; });
    if (cfg && cfg.savings) savingTo[cfg.savings] = true;
    if (cfg && cfg.emergency) savingTo[cfg.emergency] = true;
    var budgetPot = dict(), billPot = dict();
    budgetsOf(db, p, per).forEach(function (b) { if (isSpend(db, b)) budgetPot[b.account || main] = true; });
    db.bills.forEach(function (b) { if (b.person === p) { billPot[b.account || main] = true; var h = holdOf(db, b.account || main); if (h) billPot[h] = true; } });
    db.transfers.forEach(function (t) { if (t.from === p && t.fromAccount) billPot[t.fromAccount] = true; });
    var roleOf = function (a) {
      if (a.id === main) return "main";
      if (a.kind === "credit") return "credit";
      if (/^(isa|lisa|pension)$/.test(a.kind || "")) return "elsewhere";
      if (a.kind === "saving" || a.id === fb) return "saving";
      // (a pot that pays for budgets or bills is looked after as that, even when a saving budget builds up in it too, car
      // upkeep in the Car pot say: what's saved in it is one more thing it holds)
      if (budgetPot[a.id]) return "spend";
      if (billPot[a.id]) return "bills";
      if (savingTo[a.id]) return "saving";
      return "spend";
    };
    accs.forEach(function (a) {
      var r = {id: a.id, name: a.name, kind: a.kind || "pot", role: roleOf(a), has: round(bal[a.id] || 0), need: 0, diff: 0, bank: !!read[a.id], read: read[a.id] || "", needs: [], status: ""};
      row[a.id] = r; list.push(r);
    });
    var add = function (acc, what, amount, extra) {
      acc = acc || main; amount = round(amount); if (!row[acc] || !(Math.abs(amount) > 0.004)) return;
      row[acc].needs.push(Object.assign({what: what, amount: amount}, extra || {}));
    };
    var out = {period: per, date: date, accounts: list, moves: [], spare: 0, short: 0, waiting: false};
    // what an account needs is the most it has to have paid out by any day before payday, less what's come in by then
    // (so money due in before a bill covers it, but not one due before it)
    var peak = function (lines) {
      // (on one day, what's only needed once money lands comes after it)
      var ls = lines.slice().sort(function (x, y) { var dx = x.date || date, dy = y.date || date; return dx < dy ? -1 : dx > dy ? 1 : (x.lands ? 1 : 0) - (y.lands ? 1 : 0) || (x.amount < 0) - (y.amount < 0); });
      var run = 0, top = 0; ls.forEach(function (n) { run += n.amount; if (run > top) top = run; }); return round(top);
    };

    if (payPending(db, p, per, date)) { out.waiting = true; return out; }
    // budgets: what's left to spend this pay period stays where the budget spends from
    var st = budgetState(db, p, per);
    // (money still to come into an account before payday that isn't pay: other income, and regular payments from your
    // partner, by day; the same as the money coming in below)
    var laterIn = function (acc) {
      var l = [], each = function (it) { occurrences(db, it, date, per.next).forEach(function (o) { if (!o.paid && !o.skipped && o.date > date && o.amount > 0) l.push({date: o.date, amount: +o.amount}); }); };
      db.income.forEach(function (i) { if (i.person === p && !toBool(i.isPay) && String(i.unit || "month") !== "once" && (i.account || main) === acc) each(i); });
      db.transfers.forEach(function (t) { if (t.to === p && t.from !== p && (t.toAccount || main) === acc) each(t); });
      return l.sort(function (x, y) { return x.date < y.date ? -1 : x.date > y.date ? 1 : 0; });
    };
    Object.keys(st).forEach(function (id) {
      var s = st[id], b = s.budget; if (!b || !isSpend(db, b) || (s.period && s.period.start !== per.start)) return;
      if (!(s.left > 0.004)) return;
      // ("whatever is left" is worked out from all the pay month's money, the money still to come in before payday too: the
      // part of it that money pays for is only needed once it has landed, so it never makes the pay month look short)
      var acc = b.account || main, rest = s.left;
      if (b.mode === "remainder") laterIn(acc).forEach(function (o) { var part = round(Math.min(rest, o.amount)); if (!(part > 0.004)) return; add(acc, b.name + " left to spend", part, {kind: "budget", item: b.id, date: o.date, lands: true}); rest = round(rest - part); });
      add(acc, b.name + " left to spend", rest, {kind: "budget", item: b.id});
    });
    // a payment logged for a day still to come before payday: what's left in its budget already has it taken off, but
    // the money hasn't gone yet, so it waits where it's paid from (with what's owed on a card, for a card), and the pot
    // check never asks for it back
    db.transactions.forEach(function (x) {
      if (x.person !== p || x.isBillPayment || x.incomeReceipt || !(+x.amount > 0) || !(x.date > date) || x.date >= per.next) return;
      var acc = x.account || main, ca = db.byId[acc];
      if (ca && ca.kind === "credit") { var pay0 = db.bills.filter(function (b) { return b.person === p && b.creditAccount === acc; })[0]; acc = pay0 ? pay0.account || main : main; }
      add(acc, (x.note || "A payment") + " on " + nice(x.date), +x.amount, {kind: "future", date: x.date, item: x.id});
    });
    // bills, regular payments and repayments still to go before payday (a bill's money kept in another pot until a few
    // days before it goes is needed in that pot until then)
    outgoings(db, p, per, date).forEach(function (r) {
      if (r.kind === "payment" || r.status === "paid" || r.status === "skipped" || r.date >= per.next) return;
      // (a repayment that pays off a credit card of yours, Monzo Flex say, is part of what's owed on it, which the card's
      // pot already holds below: counted once, so the Flex pot matches the Flex balance)
      var cr = r.kind === "bill" && db.byId[(db.byId[r.item] || {}).creditAccount]; if (cr && cr.kind === "credit" && cr.owner === p) return;
      var amt = r.pool ? (r.pool.closed ? 0 : Math.max(0, (+r.pool.estimate || 0) - (+r.pool.actual || 0))) : (r.left !== undefined && r.left !== null && r.left !== "" ? +r.left : +r.amount);
      if (!(amt > 0.004)) return;
      var acc = r.account || main, h = holdOf(db, acc), at = h && diff(date, r.date) > holdDays(db, acc) ? h : acc;
      // (one due by today is in the balance already, unless the bank read the account since and didn't see it go; a
      // repayment to your partner never is: balances only have it once it's recorded as paid, and then it's "paid" above)
      // (a pooled bill's estimate never is: what it still has to pay is counted as going out tomorrow until its bills month
      // is over, so it's kept whether or not its day has gone by)
      if (r.date <= date && r.kind !== "loan" && !r.pool && !(read[acc] && r.date <= read[acc])) return;
      add(at, r.name, amt, {kind: "bill", date: r.date, late: r.status === "late", item: r.item ? r.item.id || r.item : r.id, pool: r.pool ? true : undefined});
    });
    // a pooled bill's month that began before this pay month (its estimate's day was before payday) and isn't over: what
    // its estimate still has to pay stays in its pot until the month ends, as Plan keeps it (poolBook). Before, Pots let it
    // go on payday, so the pot's money for that month's last bills was taken for budgets or left short
    db.bills.forEach(function (b) {
      if (b.person !== p || !poolOn(db, b)) return;
      poolMonths(db, b, addDays(per.start, -70), addDays(date, 1)).forEach(function (m) {
        if (!m.date || m.date >= per.start || m.date < startOf(db, p) || m.closed || m.next <= date) return;
        var amt = round(Math.max(0, m.estimate - m.actual)); if (!(amt > 0.004)) return;
        add(m.account || main, b.name, amt, {kind: "bill", date: date, item: b.id, pool: true});
      });
    });
    // yearly costs being saved up for
    var pl = planFor(db, p, per);
    Object.keys(pl.setAside || {}).forEach(function (id) { var b = db.byId[id]; if (!b || b.person !== p) return; var acc = b.account || main; add(holdOf(db, acc) || acc, "Saved for " + b.name, pl.setAside[id], {kind: "setaside", item: id}); });
    // money coming in before payday that isn't pay (a rent share from your partner, money from family): it covers what goes
    // out of that account after it lands, never before (pay itself is next pay period's)
    var incoming = function (it, acc, label) {
      occurrences(db, it, date, per.next).forEach(function (o) {
        if (o.paid || o.skipped || o.date <= date) return;
        var a = acc || main; if (!row[a]) return;
        add(a, label + " on " + nice(o.date), -o.amount, {kind: "in", date: o.date});
      });
    };
    db.income.forEach(function (i) { if (i.person === p && !toBool(i.isPay) && String(i.unit || "month") !== "once") incoming(i, i.account, i.name); });
    db.transfers.forEach(function (t) { if (t.to === p && t.from !== p) incoming(t, t.toAccount, (person(db, t.from).name || "Your partner") + "'s " + (t.name || t.purpose || "payment").toLowerCase()); });
    // what's owed on a credit card waits in the pot that pays it off (the Flex pot always matches the Flex balance)
    var payerPot = dict();
    list.forEach(function (c) {
      if (c.role !== "credit") return;
      var owed = round(Math.max(0, -c.has)); c.owed = owed;
      var payer = db.bills.filter(function (b) { return b.person === p && b.creditAccount === c.id; })[0], to = payer ? payer.account || main : main;
      if (to !== main) payerPot[to] = true;
      if (owed > 0.004) add(to, "What's owed on " + c.name, owed, {kind: "credit", item: c.id});
    });
    // saving this pay period that hasn't gone yet (into a pot, an ISA or a LISA): it waits in the main account
    var savedPool = dict(), savedOf = function (acc) {
      if (savedPool[acc] === undefined) { var t = 0; db.moves.forEach(function (m) { var k = !m.dup && m.person === p && m.date >= per.start && m.date <= date ? savedFor(m, acc) : null; if (k !== null) t += k; }); savedPool[acc] = round(t); }
      return savedPool[acc];
    };
    var saves = [], keeps = function (acc) { var r = row[acc]; return !!r && (r.role === "spend" || r.role === "bills"); };
    // a pot that pays for things and has a saving budget building up in it too keeps what's been saved in it, and this pay
    // period's saving goes straight into it with the rest it needs
    Object.keys(pl.reserveOut || {}).forEach(function (acc) {
      if (!keeps(acc)) return;
      var now = 0; pl.lines.forEach(function (l) { if (l.kind === "save" && !l.setAside && l.account === acc) now += l.amount; });
      add(acc, "Saved in it", round(Math.max(0, pl.reserveOut[acc] - now)), {kind: "saved"});
    });
    // what has gone towards this pay month's saving into an account so far (shared out across its saving lines, oldest
    // first). The same however the moves were made, ticked with "I've done these" or made in the bank:
    // - a pot keeping a bills pot's money (or the bills pot it keeps it for) is one pot of money with it: its saving is
    //   what Main has put into the two this pay month, net, as far as they now have it over what their bills until payday
    //   need. So a saving netted into the bills money (the pot giving the bills pot less) counts, and so does one made
    //   on its own; the bills money passing through Main to the bills pot never counts against it
    // - any other account: what's gone into it this pay month (a ticked move that had a saving netted into it says how
    //   much). What Pots asked it to give (the fallback pot covering Main) or you took out doesn't undo it: next payday's
    //   top-up puts the fallback's money back. Only a move straight back out, the same day and amount (undone), does
    var doneAt = dict(), doneOf = function (acc) {
      if (doneAt[acc] !== undefined) return doneAt[acc];
      var h = holdOf(db, acc), kid = list.filter(function (r) { return holdOf(db, r.id) === acc; })[0], mate = h && row[h] ? h : kid ? kid.id : "";
      var t = 0;
      if (mate) {
        var g = dict(); g[acc] = g[mate] = true;
        var net = 0; db.moves.forEach(function (m) { if (m.dup || m.person !== p || m.date < per.start || m.date > date) return; if (g[m.to] && !g[m.from]) net += +m.amount || 0; else if (g[m.from] && !g[m.to]) net -= +m.amount || 0; });
        var spare = round(row[acc].has + row[mate].has - peak(row[acc].needs.concat(row[mate].needs)));
        t = Math.max(0, Math.min(round(net), spare));
        doneAt[mate] = 0;   // (one pot of money: its saving is counted once, on whichever of the two asks first)
      } else {
        t = savedOf(acc); var ins = [];
        db.moves.forEach(function (m) { if (m.dup || m.person !== p || m.date < per.start || m.date > date || m.to !== acc || m.from === acc || savedFor(m, acc) !== null) return; t += +m.amount || 0; ins.push(m); });
        db.moves.forEach(function (m) {
          if (m.dup || m.person !== p || m.date < per.start || m.date > date || m.from !== acc || m.to === acc) return;
          var back = ins.filter(function (x) { return !x.undone && x.date === m.date && x.from === m.to && Math.abs((+x.amount || 0) - (+m.amount || 0)) < 0.005; })[0];
          if (back) { back.undone = true; t -= +m.amount || 0; }
        });
        ins.forEach(function (x) { delete x.undone; });
      }
      return (doneAt[acc] = round(Math.max(0, t)));
    };
    pl.lines.forEach(function (l) {
      if (l.kind !== "save" || l.setAside || l.remainder || l.direct || !l.account || !row[l.account] || l.account === main) return;
      if (keeps(l.account)) { add(l.account, l.name, l.amount, {kind: "saved"}); return; }
      var got = Math.min(l.amount, doneOf(l.account)); doneAt[l.account] = round(doneAt[l.account] - got);
      var left = round(l.amount - Math.max(0, got));
      // (a Lifetime ISA takes no more than £4,000 a tax year: past that, the provider won't take it, so it isn't asked for)
      if ((db.byId[l.account] || {}).kind === "lisa") left = round(Math.min(left, lisa(db, l.account, date, true).allowanceLeft));
      if (left >= PC_MIN) { add(main, l.name + " (to " + row[l.account].name + ")", left, {kind: "save", to: l.account}); saves.push({to: l.account, amount: left, what: l.name}); }
    });
    // the main account: owed to your partner, and the buffer you keep
    if (partnerOf(db, p)) { var bt = between(db, p, date); if (bt.iOwe > 0.004) add(main, "What you owe " + (person(db, partnerOf(db, p)).name || "your partner"), bt.iOwe, {kind: "owe"}); }
    // and your share of shared bills still building up (this month's, to payday) that your regular payments don't cover
    if (db.byBalance && partnerOf(db, p)) { var sa = sharedAhead(db, p, date, addDays(per.next, -1)); if (sa.extra > 0.004) add(main, "Shared bills, more than your regular payments cover", sa.extra, {kind: "shared"}); }
    if (cfg && +cfg.buffer > 0) add(main, "Kept in the main account as a buffer", +cfg.buffer, {kind: "buffer"});
    // pay-sized money in, days before payday, that hasn't been said to be the pay or not: it's next pay month's, so it
    // isn't spare (Home asks whether the pay came early)
    earlyPayIn(db, p, date).forEach(function (e) { add(e.account, "Looks like next month's pay, in early on " + nice(e.x.date), e.amount, {kind: "early", item: e.x.id}); });
    // each account's need against what it has (a pot and the pot keeping its money are one pot of money)
    // (what an account needs is the most it has to have paid out by any day before payday, less what's come in by then:
    // peak, above)
    list.forEach(function (r) { r.need = peak(r.needs); r.diff = round(r.has - r.need); });
    // a pot and the pot keeping its money are one pot of money: the bills pot needs its next few days' bills (less what
    // lands in it first), the pot keeping the money needs the rest
    list.forEach(function (r) {
      var h = holdOf(db, r.id), hr = h && row[h]; if (!hr) return;
      var both = peak(r.needs.concat(hr.needs)), near = peak(r.needs);
      r.need = near; r.diff = round(r.has - near); hr.need = round(Math.max(0, both - near)); hr.diff = round(hr.has - hr.need);
      r.group = hr.group = round(r.has + hr.has - both); r.holder = h; hr.holds = r.id;
    });
    var change = dict(), why = dict(), note = function (acc, what, amount) { (why[acc] = why[acc] || []).push({what: what, amount: round(amount)}); };
    var bump = function (acc, amt) { change[acc] = round((change[acc] || 0) + amt); };
    var grouped = dict(), selfIn = dict();
    list.forEach(function (r) {
      if (grouped[r.id] || r.holds || r.role === "main" || r.role === "credit" || r.role === "elsewhere" || r.role === "saving") return;
      var h = holdOf(db, r.id), hr = h && row[h];
      if (hr) {
        grouped[r.id] = grouped[h] = true;
        // the bills pot needs its near bills now; the pot keeping the money needs the rest
        // (what the keeping pot has moved to Main for the bills pot since Main last moved money on to either of them, the
        // first of the two moves made and the second not yet, is the bills pot's money on its way: it's moved on from Main,
        // not asked for from the keeping pot again. Before, it was, and the keeping pot gave the same bills money twice)
        var onway = 0;
        if (r.diff < -PC_MIN) {
          var byDay = dict(); db.moves.forEach(function (m) { if (m.dup || m.person !== p || m.date > date || m.date < per.start) return; var a = +m.amount || 0; if (m.from === h && m.to === main) byDay[m.date] = (byDay[m.date] || 0) + a; else if (m.from === main && (m.to === h || m.to === r.id)) byDay[m.date] = (byDay[m.date] || 0) - a; });
          Object.keys(byDay).sort().reverse().some(function (d) { if (!(byDay[d] > 0.004)) return true; onway += byDay[d]; return false; });
          // (as far as Main still has it: what it has spent since is Main's to make good)
          onway = round(Math.max(0, Math.min(onway, -r.diff, row[main] ? row[main].has : 0)));
        }
        var gd = round(r.group + onway);
        if (r.diff < -PC_MIN) {
          var take = round(Math.min(-r.diff, Math.max(0, hr.has) + onway)), fromKeep = round(Math.max(0, take - onway));
          // (only what the keeping pot gives now passes straight through Main; what's on its way is in Main already)
          if (take >= PC_MIN) { if (fromKeep > 0.004) { bump(h, -fromKeep); note(h, "Bills due in the next few days, to " + r.name, -fromKeep); } bump(r.id, take); selfIn[h] = -fromKeep; selfIn[r.id] = fromKeep; note(r.id, "Bills due in the next few days", take); }
        }
        // (together they're short: Main fills the bills pot to its next few days' bills, and the rest goes to the pot keeping
        // the money, where it waits until a few days before each bill. Before, all of it went to the bills pot whenever that
        // was short after what the keeping pot gave, so on payday the keeping pot was emptied and kept nothing)
        if (gd < -PC_MIN) {
          var nearGap = round(Math.max(0, -(r.diff + (change[r.id] || 0)))), toNear = round(Math.min(nearGap, -gd)), toKeep = round(-gd - toNear);
          if (toKeep < PC_MIN) { toNear = round(toNear + toKeep); toKeep = 0; } else if (toNear > 0.004 && toNear < PC_MIN) { toKeep = round(toKeep + toNear); toNear = 0; }
          if (toNear > 0.004) { bump(r.id, toNear); note(r.id, "Bills due in the next few days", toNear); }
          if (toKeep > 0.004) { bump(h, toKeep); note(h, "Bills before payday", toKeep); }
          // (what's left to move into or out of the keeping pot that's under £1 isn't a move: the bills pot's move takes it)
          if (change[h] && Math.abs(change[h]) < PC_MIN) { var res = change[h]; bump(r.id, res); change[h] = 0; if (selfIn[h]) { selfIn[r.id] = round(selfIn[r.id] + res); selfIn[h] = 0; } }
          // (money into the keeping pot, net of what it passes on: that's all it says)
          if (change[h] > 0.004) why[h] = [{what: "Bills before payday", amount: change[h]}];
        }
        return;
      }
      if (r.diff < -PC_MIN) { bump(r.id, -r.diff); note(r.id, r.needs.length ? r.needs[0].what + (r.needs.length > 1 ? " and more" : "") : "Short", -r.diff); }
    });
    // the main account pays for those, then anything still short
    var mainRow = row[main], mainNeed = mainRow ? mainRow.need : 0, mainHas = mainRow ? mainRow.has : 0;
    // (what Main pays out for the pots, net: money a bills pot takes from the pot keeping it only passes through Main, in and
    // straight out again, and what Main puts back into that keeping pot is Main's, even when the pot gives more than it gets)
    var netOut = 0; Object.keys(change).forEach(function (a) { if (a !== main) netOut += change[a]; });
    var avail = round(mainHas - mainNeed - netOut);
    // a spending pot (or a card's pot) holding more than it needs gives the rest back: something it was for was paid from
    // somewhere else. Then, if the main account still can't cover everything, the fallback pot
    // (when Main has everything it needs without it, a spending pot's give-back is only tidying up: nothing is short
    // without it, and the next payday's top-up takes it into account anyway, so it's marked tidy and can wait for the
    // weekly check-in. A card's pot always gives back what's more than owed: it should hold what's owed)
    var availBefore = avail, giveBack = dict();
    list.filter(function (r) { return (r.role === "spend" || payerPot[r.id]) && r.group === undefined && r.diff >= PC_MIN; })
      .forEach(function (r) { bump(r.id, -r.diff); note(r.id, payerPot[r.id] ? "More than what's owed" : "Paid from somewhere else", -r.diff); avail = round(avail + r.diff); if (!payerPot[r.id]) giveBack[r.id] = true; });
    // (only what it still has once it's given what it keeps for a bills pot, and kept what it needs for its own bills or the
    // later bills it keeps money for, when it's that pot's keeper too)
    var fbLeft = fb && row[fb] ? round(row[fb].has + Math.min(0, change[fb] || 0) - Math.max(0, row[fb].need || 0)) : 0;
    // (the fallback pot isn't asked to pay for the saving into itself: when Main hasn't enough and the fallback pot would
    // cover it, the saving into that pot waits, as far as that puts Main right, until Main has the money. Before, the two
    // were netted into one move out of it, and with a bank feed the saving was then asked for again)
    if (avail < -5 && fb && row[fb] && fbLeft >= PC_MIN && mainRow) saves.forEach(function (sv) {
      if (sv.to !== fb || !(avail < -0.004)) return;
      var c = round(Math.min(sv.amount, -avail)); if (sv.amount - c < PC_MIN) c = sv.amount;
      var n = mainRow.needs.filter(function (x) { return x.kind === "save" && x.to === fb && x.amount > 0.004; })[0]; if (!n) return;
      var was = mainRow.need; sv.amount = round(sv.amount - c); n.amount = round(n.amount - c);
      if (!(n.amount > 0.004)) mainRow.needs.splice(mainRow.needs.indexOf(n), 1);
      mainRow.need = peak(mainRow.needs); mainRow.diff = round(mainRow.has - mainRow.need); avail = round(avail + was - mainRow.need);
    });
    if (avail < -5 && fb && row[fb] && fbLeft >= PC_MIN) {
      var tk = round(Math.min(fbLeft, -avail)); bump(fb, -tk); note(fb, "Main doesn't have enough for everything until payday", -tk); avail = round(avail + tk);
    }
    // money lent by someone outside Budgie stays in Main for what it was lent for, as far as Main has it spare: it's never
    // swept to savings as spare, and it can't make anything short
    out.lent = 0;
    lentFor(db, p, date).forEach(function (x) {
      var k = round(Math.min(x.amount, Math.max(0, avail))); if (k < PC_MIN || !mainRow) return;
      mainRow.needs.push({what: "Lent by " + x.who + " for " + x.loan.name + ", kept for it", amount: k, kind: "lent", item: x.loan.id});
      mainRow.need = round(mainRow.need + k); mainRow.diff = round(mainRow.has - mainRow.need); avail = round(avail - k); out.lent = round(out.lent + k);
    });
    // (a few pounds short isn't worth raiding the fallback pot for, but it's still said)
    out.short = avail < -PC_MIN ? round(-avail) : 0;
    // Main can't pay out more than it has: when it's short, the moves out of it stop at what it has once the money coming
    // into it is in. Bills come first, then a card's pot, then spending pots; the rest is the shortfall that's said.
    // (money a bills pot takes from the pot keeping its money only passes through Main: it's that pot's, and always goes)
    if (out.short) {
      var into = 0, outs = [], want = 0, eff = function (a) { return round((change[a] || 0) - (selfIn[a] || 0)); };
      Object.keys(change).forEach(function (a) { if (a === main) return; var e = eff(a); if (e < 0) into -= e; else if (e > 0) { outs.push(a); want += e; } });
      var room = round(Math.max(0, mainHas) + into), cut = round(want - room);
      if (cut > 0.004) {
        // (the pot keeping a bills pot's money gives up its share for later bills before the bills pot its next few days')
        var rank = function (a) { var r = row[a] || {}; return r.holds ? 0.5 : r.role === "bills" || r.holder || payerPot[a] ? 0 : 1; };
        outs.sort(function (x, y) { return rank(y) - rank(x) || eff(x) - eff(y); }).forEach(function (a) {
          if (!(cut > 0.004)) return;
          var c = round(Math.min(cut, eff(a))); change[a] = round(change[a] - c); cut = round(cut - c);
          // (what's left of it after the cut is what Main pays into it; a pot keeping a bills pot's money still gives that)
          if (eff(a) < PC_MIN) { change[a] = round(selfIn[a] || 0); if (!selfIn[a]) delete why[a]; } else note(a, "All Main has for it for now", -c);
        });
      }
    }
    // saving that hasn't gone yet, and what's spare after everything (to savings, if you save what's spare as it comes)
    var savedInto = dict();
    if (!out.short) saves.forEach(function (s) { if (!(s.amount > 0.004)) return; bump(s.to, s.amount); note(s.to, s.what, s.amount); savedInto[s.to] = round((savedInto[s.to] || 0) + s.amount); });
    out.spare = round(Math.max(0, avail));
    if (cfg && out.spare >= 5 && !out.short && (cfg.when !== "payday" || (date === per.start && per.pay))) {
      var left = out.spare;
      if (cfg.emergency && cfg.emergency !== cfg.savings && +cfg.target > 0 && row[cfg.emergency]) {
        var need = round(Math.max(0, +cfg.target - row[cfg.emergency].has)), e = round(Math.min(left, need));
        if (e >= PC_MIN) { bump(cfg.emergency, e); note(cfg.emergency, "Building your emergency fund", e); left = round(left - e); }
      }
      if (cfg.savings && row[cfg.savings] && left >= 5) { bump(cfg.savings, left); note(cfg.savings, "Spare money, saved", left); left = 0; }
      out.saved = round(out.spare - left);
    }
    // one move for each account, through the main account (pots can't pay each other); money into it first
    var mv = [], lost = [];
    Object.keys(change).forEach(function (a) {
      // (a saving netted with what the same pot gives can come to less than a move is worth: none is asked for, and the
      // saving rides on another move, so it still counts as made when they're ticked)
      if (a !== main && Math.abs(change[a]) < PC_MIN && savedInto[a] > 0.004) { lost.push(a); return; }
      if (a === main || Math.abs(change[a]) < 0.005) return;
      var amt = round(Math.abs(change[a]));
      if (change[a] > 0) mv.push({from: main, to: a, amount: amt, kind: "out", why: why[a] || []});
      else mv.push({from: a, to: main, amount: amt, kind: "in", why: why[a] || []});
      // (the saving in it, for when it's ticked: netted with money it gives, the move alone doesn't say it went in)
      if (savedInto[a] > 0.004) mv[mv.length - 1].saved = savedInto[a];
      // (tidy: Main covers everything without it, and no spare money is being saved out of Main that it would pay for)
      if (change[a] < 0 && giveBack[a] && availBefore >= -0.004 && !out.saved) mv[mv.length - 1].tidy = true;
    });
    mv.sort(function (a, b) { return (a.tidy ? 1 : 0) - (b.tidy ? 1 : 0) || (a.kind === "in" ? 0 : 1) - (b.kind === "in" ? 0 : 1) || b.amount - a.amount; });
    if (lost.length && mv.length && !mv[0].tidy) mv[0].savedFor = lost.map(function (a) { return {acc: a, amount: savedInto[a]}; });
    out.moves = mv;
    list.forEach(function (r) {
      var c = change[r.id] || 0;
      if (r.role === "main") r.status = out.short ? "short" : "ok";
      else if (r.role === "elsewhere" || r.role === "saving") r.status = "";
      else if (r.role === "credit") r.status = "";
      else if (r.group !== undefined) r.status = r.group < -PC_MIN || (r.holder && r.diff < -PC_MIN) ? "short" : "ok";
      else r.status = r.diff < -PC_MIN ? "short" : r.diff >= PC_MIN && (r.role === "spend" || payerPot[r.id]) ? "extra" : "ok";
      r.payer = !!payerPot[r.id];
      // after: what it has once the moves are made. keep: what it needs for itself (Main's need counts the saving that
      // waits in it before going out in the moves; keep doesn't, so has-after and keep can be compared directly)
      r.after = round(r.has + (r.id === main ? -mv.reduce(function (s, m) { return s + (m.kind === "out" ? m.amount : -m.amount); }, 0) : c));
      r.keep = r.role === "main" ? peak(r.needs.filter(function (n) { return n.kind !== "save"; })) : r.need;
    });
    return out;
  }

  // ---------- months and the year ----------
  function monthView(db, p, per) {
    var pl = planFor(db, p, per), st = budgetState(db, p, per);
    var spentFor = function (l) { var s = st[l.id]; return s && s.period.start === per.start ? s : null; };
    return {period: per, plan: pl, lines: pl.lines.map(function (l) { var s = (l.kind === "spend") ? spentFor(l) : null; return Object.assign({}, l, s ? {spent: s.spent, avail: s.avail, left: s.left} : {}); })};
  }
  function year(db, p, date) {
    var cur = periodAt(db, p, date), list = [], per = cur;
    for (var i = 0; i < 6; i++) { var pv = prevPeriod(db, p, per); if (!pv || pv.start >= per.start || pv.next <= startOf(db, p)) break; per = pv; }
    for (var k = 0; k < 12; k++) {
      var pl = planFor(db, p, per), st = budgetState(db, p, per), spent = 0;
      Object.keys(st).forEach(function (id) { if (st[id].period.start === per.start) spent += st[id].spent; });
      // in: everything the plan has coming in (money carried over too, so the month adds up); fresh: new money in,
      // pay and money paid to you; saved: real saving (not money put by for a yearly bill), as the Money tab counts it
      var kt = kinds(pl.lines);
      list.push({period: per, in: pl.totals.in, fresh: kt.fresh, bills: pl.totals.bills, spendPlan: pl.totals.spend, spent: round(spent), save: pl.totals.save, saved: per.start <= date ? recordedSaving(db,p,per.start,minS(date,addDays(per.next,-1))) : kt.save, past: per.next <= date, current: per.start === cur.start});
      per = nextPeriod(db, p, per);
    }
    return list;
  }

  // ---------- kinds of money ----------
  // The four kinds the Money tab (and the budget tab in the sheet) sorts a plan into, one colour each in the app:
  // in (coming in), bill (bills to pay), spend (what you can spend) and save (what's saved). Money put by for a yearly
  // bill is bills money; a top-up of the pot that covers going over is saving.
  function kindOf(l) { return l.kind === "topup" ? "save" : l.kind === "save" && l.setAside ? "bill" : l.kind; }
  // new money: pay, other income and what your partner or a loan pays you; not money carried over from last month,
  // already sitting in a pot, saved up for a yearly bill, or what you had when you started
  function newMoney(l) { return l.kind === "in" && !l.already && !l.leftover && !l.setAside && l.id !== "opening"; }
  // totals by kind, and what's left over (carried into next month) or short (below 0). It always adds up.
  function kinds(lines) {
    var t = {in: 0, bill: 0, spend: 0, save: 0, fresh: 0};
    (lines || []).forEach(function (l) { var k = kindOf(l); if (k === "fresh" || t[k] === undefined) return; t[k] += +l.amount || 0; if (newMoney(l)) t.fresh += +l.amount || 0; });
    Object.keys(t).forEach(function (k) { t[k] = round(t[k]); });
    t.left = round(t.in - t.bill - t.spend - t.save);
    return t;
  }

  // ---------- insights ----------
  // Each counts from when you started Budgie (the first pay period is short: it starts that day). Anything compared
  // with a "usual" uses full pay periods only.
  var EARLY_DAYS = 7;   // a forecast waits for a week of spending; until then it would only be a guess
  function fromOf(db, p, per) { return maxS(per.start, startOf(db, p)); }
  function spendBudgetsOf(db, p) { return db.budgets.filter(function (b) { return b.person === p && isSpend(db, b); }); }
  // the full pay periods before this one (up to n), newest first
  function fullBefore(db, p, per, n) {
    var st = startOf(db, p), out = [], pk = per;
    for (var i = 0; i < 24 && out.length < n; i++) {
      var pv = prevPeriod(db, p, pk); if (!pv || pv.start >= pk.start || pv.next <= st) break;
      if (!pv.opening && pv.start >= st) out.push(pv);
      pk = pv;
    }
    return out;
  }

  // Spending this week against the same point last month. Weeks are counted from payday, as weekly budgets are
  // paced: this week is days 8 to 14 of the pay period, say, and it's compared with the same days of the last pay
  // period, up to the same day of the week (so day 10 against day 10). There's nothing to compare with when those
  // days were before you started Budgie, or the last pay period was too short to have them.
  // {period, week, day, from, to, total, prev: {from, to, total} | null, budgets: [{id, name, now, before, change}]}
  // budgets: each one spent from this week or the same days last month, the biggest change first
  function spendWeek(db, p, date) {
    var st = startOf(db, p), per = periodAt(db, p, date);
    var n = Math.max(0, Math.floor(diff(per.start, date) / 7)), ws = addDays(per.start, 7 * n), day = diff(ws, date) + 1, from = maxS(ws, st);
    var pv = prevPeriod(db, p, per), prev = null;
    if (ws >= st && pv && pv.start < per.start) {
      var ps = addDays(pv.start, 7 * n), pe = addDays(ps, day);
      if (ps >= st && pe <= pv.next) prev = {from: ps, to: addDays(pe, -1)};
    }
    var rows = [], tot = 0, ptot = 0, live = date >= st;
    spendBudgetsOf(db, p).forEach(function (b) {
      var now = live ? spentOn(db, p, b, from, addDays(date, 1)) : 0, was = prev ? spentOn(db, p, b, prev.from, addDays(prev.to, 1)) : 0;
      tot += now; ptot += was;
      if (Math.abs(now) > 0.004 || Math.abs(was) > 0.004) rows.push({id: b.id, name: b.name, now: now, before: prev ? was : null, change: prev ? round(now - was) : null});
    });
    rows.sort(prev ? function (a, c) { return Math.abs(c.change) - Math.abs(a.change) || c.now - a.now; } : function (a, c) { return c.now - a.now; });
    return {period: per, week: n + 1, day: day, from: live ? from : date, to: date, total: round(tot), prev: prev ? {from: prev.from, to: prev.to, total: round(ptot)} : null, budgets: rows};
  }

  // No-spend days: days you logged no spending (a refund isn't spending), from when you started Budgie up to and
  // including the day asked about. {from, days, count, total, longest: {days, from, to}, current, list: [{date, spent}]}
  // count and list: this pay period (from when you started, in the first one); total, longest and current: since
  // you started
  function noSpend(db, p, date) {
    var st = startOf(db, p), per = periodAt(db, p, date), from = fromOf(db, p, per), spent = dict();
    db.transactions.forEach(function (x) { if (x.person === p && +x.amount > 0 && x.date >= st && x.date <= date && !isPoolTx(db, x)) spent[x.date] = true; });
    var res = {from: from, days: 0, count: 0, total: 0, longest: {days: 0, from: "", to: ""}, current: 0, list: []}, run = 0;
    for (var d = st; d <= date; d = addDays(d, 1)) {
      if (spent[d]) run = 0;
      else { run++; res.total++; if (run > res.longest.days) res.longest = {days: run, from: addDays(d, 1 - run), to: d}; }
      if (d >= from) { res.days++; if (!spent[d]) res.count++; res.list.push({date: d, spent: !!spent[d]}); }
    }
    res.current = run;
    return res;
  }

  // Saving month by month: what's saved out of new money in (pay and money paid to you) in each full pay period up to
  // this one (the most recent n, oldest first). Money carried over from last month isn't new money in, and money put
  // by for a yearly bill isn't saving, as on the Money tab. The short first month is left out: it runs on what you
  // had when you started, so it has no saving of its own. [{period, fresh, saved, pct (null with nothing in), current}]
  function recordedSaving(db,p,from,to) {
    var ids=dict(), cfg=spareRules(db,p,to), chosen=dict();
    if(cfg){chosen[cfg.savings]=true;chosen[cfg.emergency]=true;}
    db.goals.forEach(function(g){if(String(g.owners||"").split(/[,\s]+/).indexOf(p)>=0)goalAccIds(g).forEach(function(id){chosen[id]=true;});});
    accountsOf(db,p).forEach(function(a){if(savingKind(db,a.id)||chosen[a.id]&&!/^(main|credit)$/.test(a.kind)||db.bills.some(function(b){return b.person===p&&b.toAccount===a.id;})) ids[a.id]=true;});
    var amount=0;
    db.moves.forEach(function(m){if(m.dup||m.person!==p||m.date<from||m.date>to||/^lisa:(bonus|fee)/.test(m.key||""))return;if(ids[m.to]&&!ids[m.from])amount+=m.amount;if(ids[m.from]&&!ids[m.to])amount-=m.amount;});
    db.transactions.forEach(function(x){if(x.person===p&&ids[x.account]&&x.date>=from&&x.date<=to&&!x.isBillPayment)amount-=x.amount;});
    db.income.forEach(function(i){if(i.person===p&&ids[i.account])occurrences(db,i,from,addDays(to,1)).forEach(function(o){if(o.paid)amount+=o.amount;});});
    return round(amount);
  }
  function savingRates(db, p, date, n) {
    var per = periodAt(db, p, date), list = fullBefore(db, p, per, Math.max(0, (n || 6) - 1)).reverse(), st = startOf(db, p);
    if (!per.opening && per.start >= st) list.push(per);
    return list.map(function (pk) {
      var k = kinds(planFor(db, p, pk).lines);
      var actual=recordedSaving(db,p,pk.start,minS(date,addDays(pk.next,-1)));
      return {period: pk, fresh: k.fresh, saved: actual, planned: k.save, pct: k.fresh > 0.004 ? Math.round(actual / k.fresh * 100) : null, current: pk.start === per.start};
    });
  }

  // Where each budget is heading by payday ("Fun on course to finish £12 under"): from what's there to spend (with
  // what carried over), what's spent so far and the days left in the pay period.
  // - Day to day (and "whatever is left"): the pace so far, steadied by the budget's own pace for a week's worth, so
  //   one big day doesn't run away with it.
  // - Weekly: by the week. Each week still to come costs what a week has cost so far (steadied the same way), and
  //   this week costs at least that, or what's already spent in it (a big shop on its first day isn't "over").
  // - One-offs: no pace to follow, so what's spent is what's spent.
  // In the first week of a pay period (or the short first one) it's too early to say, unless a budget is already over.
  // {period, from, day, days, daysLeft, early, sure (the first day it will say), budgets: [{id, name, mode, avail,
  //  spent, left, end (spent by payday, or null when it's too early), under (what's left then; below 0 is over),
  //  usual (spent in a full month, on average, or null)}]}
  function forecast(db, p, date) {
    var st = startOf(db, p), per = periodAt(db, p, date), from = fromOf(db, p, per), days = Math.max(1, diff(from, per.next));
    var dayNo = Math.min(days, Math.max(0, diff(from, date) + 1)), rest = days - dayNo, early = dayNo < EARLY_DAYS || date < st;
    var sure = addDays(from, EARLY_DAYS - 1); if (sure >= per.next) sure = addDays(per.next, EARLY_DAYS - 1);
    var stt = budgetState(db, p, per), past = fullBefore(db, p, per, 5), out = [];
    budgetsOf(db, p, per).forEach(function (b) {
      var s = stt[b.id]; if (!s || !isSpend(db, b) || (!(s.avail > 0.004) && !(s.spent > 0.004))) return;
      var mode = b.mode || "daily", end = null;
      if (mode === "oneoff") end = s.spent;
      else if (!early && mode === "weekly") {
        var c = Math.floor(dayNo / 7), done = spentOn(db, p, b, from, addDays(from, 7 * c)), now = s.spent - done;
        var week = (done + s.avail * 7 / days) / (c + 1), thisWeek = Math.min(7, days - 7 * c), after = Math.max(0, days - 7 * (c + 1));
        end = done + Math.max(now, week * thisWeek / 7) + week * after / 7;
      }
      else if (!early) end = s.spent + (s.spent + s.avail / days * EARLY_DAYS) / (dayNo + EARLY_DAYS) * rest;
      if (end === null && s.spent > s.avail + 0.004) end = s.spent;   // already over: that's not a guess
      // (what Unplanned has used covering going over elsewhere is gone from it too: it has what Home says is left)
      if (end !== null && s.absorbed > 0.004) end += s.absorbed;
      var used = past.map(function (pk) { var x = budgetState(db, p, pk)[b.id]; return x ? x.spent : 0; }).filter(function (v) { return v > 0.004; });
      out.push({id: b.id, name: b.name, mode: mode, avail: s.avail, spent: s.spent, left: s.left, absorbed: round(s.absorbed || 0), end: end === null ? null : round(end), under: end === null ? null : round(s.avail - end),
        usual: used.length ? round(used.reduce(function (a, v) { return a + v; }, 0) / used.length) : null});
    });
    return {period: per, from: from, day: dayNo, days: days, daysLeft: rest, early: early, sure: sure, budgets: out};
  }

  // an area's usual single payment: the middle one of its payments in the last 90 days (your share of a split one), so a
  // tank of fuel or the big weekly shop is what's usual for it, and £0 with none
  function typicalPayment(db, p, id, date) {
    return memo(db, "typ|" + p + "|" + id + "|" + date, function () {
      var from = addDays(date, -90), xs = [];
      db.transactions.forEach(function (x) { if (x.deleted || x.budget !== id || x.isBillPayment || x.refundOf || x.date < from || x.date > date) return; var a = myShare(db, p, x); if (a > 0.004) xs.push(a); });
      if (!xs.length) return 0;
      xs.sort(function (a, b) { return a - b; }); var m = Math.floor(xs.length / 2);
      return round(xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2);
    });
  }
  // spending fast, as Home says it: an area is "a bit fast" only when it's ahead of spending evenly by more than its usual
  // single payment (one tank of fuel, or one big shop, is never fast on its own) and, at this pace, it would run out
  // before payday (once the forecast can say: in the first days of a pay month it can't yet, and being ahead by more
  // than a usual payment is enough). The one heading furthest over comes first.
  function fastAreas(db, p, date) {
    return memo(db, "fast|" + p + "|" + date, function () {
      var fc = null; try { fc = forecast(db, p, date); } catch (e) { fc = null; }
      var f = dict(); if (fc) fc.budgets.forEach(function (b) { f[b.id] = b; });
      var out = [];
      today(db, p, date).tiles.forEach(function (x) {
        if (!(x.mode === "daily" || x.mode === "weekly" || x.mode === "remainder") || !(x.pace < -1) || !(x.left > 0.004)) return;
        var ahead = round(-x.pace), typical = typicalPayment(db, p, x.id, date); if (ahead <= typical + 0.004) return;
        var g = f[x.id], end = g && g.end !== null ? g.end : null; if (end !== null && !(end > g.avail + 0.004)) return;
        out.push({id: x.id, name: x.name, ahead: ahead, typical: typical, end: end, over: end === null ? null : round(end - g.avail), pace: x.pace});
      });
      return out.sort(function (a, b) { return (b.over === null ? -1 : b.over) - (a.over === null ? -1 : a.over) || a.pace - b.pace; });
    });
  }

  // ---------- goals, LISA, net worth ----------
  // ---------- goals: where the money comes from ----------
  function goalAccIds(g) { return String(g.accounts || "").split(/[,\s]+/).filter(Boolean); }
  // "Send one-off money and repayments here straight away": a setting of each person for each goal (goal.direct.<goal id>)
  // holding the day it was turned on (blank or "off": off). The goal's first account of theirs (not the main account) gets it.
  function goalDirect(db, p) {
    return memo(db, "gd|" + p, function () {
      var out = [];
      db.goals.forEach(function (g) {
        if (String(g.owners || p).split(/[,\s]+/).indexOf(p) < 0) return;
        var since = parseDate(setting(db, p, "goal.direct." + g.id, "")); if (!since) return;
        var acc = goalAccIds(g).filter(function (id) { var a = db.byId[id]; return a && a.owner === p && a.kind !== "main" && a.kind !== "credit"; })[0];
        if (acc) out.push({goal: g, since: since, account: acc});
      });
      return out;
    });
  }
  // what has landed since a goal was set to take it straight away and is still for it: one-off money in (a payment of less than
  // nothing with no budget, as the bank feed keeps it, not one still to check) and repayments paid to you. Each is one item
  // (key goal:<goal>:<its id>) that To do moves from where it landed to the goal's account.
  function directItems(db, p, upTo) {
    var gd = goalDirect(db, p); if (!gd.length) return [];
    return memo(db, "di|" + p + "|" + upTo, function () {
      var out = [], main = mainOf(db, p), st = startOf(db, p);
      var pick = function (date) { for (var i = 0; i < gd.length; i++) if (date >= gd[i].since) return gd[i]; return null; };
      var add = function (g, kind, id, from, amount, date, name) { if (from && from !== g.account && amount > 0.004) out.push({key: "goal:" + g.goal.id + ":" + id, goal: g.goal.id, goalName: g.goal.name, kind: kind, from: from, to: g.account, amount: round(amount), date: date, name: name}); };
      db.transactions.forEach(function (x) {
        if (x.person !== p || !(+x.amount < 0) || x.budget || x.incomeReceipt || x.refundOf || x.review || x.date > upTo || x.date < st || spareRules(db, p, x.date)) return;
        var g = pick(x.date); if (g) add(g, "oneoff", x.id, x.account || main, -x.amount, x.date, x.note || "");
      });
      db.settlements.forEach(function (s) {
        if (!s.loan || payout(s) || s.to !== p || !(+s.amount > 0) || s.date > upTo || s.date < st || spareRules(db, p, s.date)) return;
        var l = db.byId[s.loan], g = l && l.lender === p ? pick(s.date) : null; if (g) add(g, "repay", s.id, s.toAccount || main, +s.amount, s.date, person(db, s.from).name + " paid back " + l.name);
      });
      return out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.key < b.key ? -1 : 1; });
    });
  }
  // Where this pay period's money for a goal comes from, as far as the plan can tell, for the accounts of the goal that are
  // yours: saving budgets into them, what's left on payday (when what's left goes into one of them) and what that is made of
  // (paid back to you, one-off money in, left over from last month, bills that ended), and what was sent there straight away.
  function goalFlow(db, p, goalId, date) {
    var g = db.byId[goalId]; if (!g || db.goals.indexOf(g) < 0) return null;
    var per = periodAt(db, p, date), pl = planFor(db, p, per), st = startOf(db, p);
    var accs = goalAccIds(g).filter(function (id) { return (db.byId[id] || {}).owner === p; }), mine = function (a) { return accs.indexOf(a) >= 0; };
    var lines = [], dg = goalDirect(db, p).filter(function (x) { return x.goal.id === goalId; })[0] || null;
    pl.lines.forEach(function (l) {
      if (l.kind !== "save" || l.setAside || l.remainder || !mine(l.account)) return;
      var b = db.byId[l.id]; lines.push({kind: l.direct ? "income" : "saving", label: l.direct ? l.name : (b && db.budgets.indexOf(b) >= 0 ? b.name : l.name), amount: round(l.amount)});
    });
    db.bills.forEach(function (b) { if (b.person === p && mine(b.toAccount)) occurrences(db, b, per.start, per.next).forEach(function (o) { lines.push({kind:"challenge", label:b.name, amount:o.amount, date:o.date, done:!!o.moveId || !!o.paid}); }); });
    var rb = pl.remainderBudget;
    if (rb && mine(rb.account || mainOf(db, p)) && pl.remainder > 0.004) {
      var R = pl.remainder, used = 0, part = function (kind, label, amt, extra) { amt = round(Math.min(amt, R - used)); if (!(amt > 0.004)) return; used = round(used + amt); lines.push(Object.assign({kind: kind, label: label, amount: amt}, extra || {})); };
      var repaid = 0; pl.lines.forEach(function (l) { if (l.kind === "in" && l.loan) repaid += l.amount; });
      part("repaid", "Paid back to you", repaid);
      var lo = pl.lines.filter(function (l) { return l.leftover; })[0], loAmt = lo ? lo.amount : 0, prev = prevPeriod(db, p, per), oneoff = 0;
      if (prev && prev.start < per.start) db.transactions.forEach(function (x) {
        if (x.person !== p || !(+x.amount < 0) || x.budget || x.incomeReceipt || x.review || x.date < maxS(prev.start, st) || x.date >= per.start || (x.account || mainOf(db, p)) !== mainOf(db, p)) return;
        if (goalDirect(db, p).some(function (y) { return x.date >= y.since; })) return;   // (taken straight to a goal: not left over)
        oneoff += -x.amount;
      });
      oneoff = Math.min(oneoff, loAmt);
      part("oneoff", "One-off money in", oneoff);
      part("leftover", "Left over from last month", loAmt - oneoff);
      var freed = 0, names = [];
      if (prev && prev.start < per.start) db.bills.forEach(function (b) {
        if (b.person !== p || !b.end || b.end >= per.next || String(b.unit || "month") === "once" || poolOn(db, b)) return;
        var before = occurrences(db, b, prev.start, per.start), now = occurrences(db, b, per.start, per.next);
        if (before.length && !now.length) { freed += before[before.length - 1].amount; names.push(b.name); }
      });
      part("freed", "Bills that ended", freed, {names: names});
      part("left", "What's left on payday", R - used);
    }
    var to = addDays(per.next, -1);
    directItems(db, p, to).forEach(function (it) {
      if (it.goal !== goalId || it.date < per.start || it.date >= per.next) return;
      var done = ticked(db, p, it.key) >= it.amount - 0.004;
      lines.push({kind: it.kind === "repay" ? "direct-repaid" : "direct-oneoff", label: it.kind === "repay" ? "Paid back to you, sent straight here" : "One-off money in, sent straight here", amount: it.amount, done: done, date: it.date, name: it.name});
    });
    db.moves.forEach(function (m) { if (!m.dup && m.person === p && /^sweep:/.test(String(m.key || "")) && mine(m.to) && m.date >= per.start && m.date <= minS(date, to)) lines.push({kind: "spare", label: "Spare money saved by your priorities", amount: round(+m.amount || 0), done: true, date: m.date}); });
    var total = 0; lines.forEach(function (l) { total += l.amount; });
    return {period: per, lines: lines, total: round(total), direct: dg ? {since: dg.since, account: dg.account} : null, eligible: goalAccIds(g).some(function (id) { var a = db.byId[id]; return a && a.owner === p && a.kind !== "main" && a.kind !== "credit"; }), accounts: accs};
  }
  // Progress to a goal's target and the date it is on course for at the current pace. The pace is how much the goal's accounts
  // grew a month over the last (up to three) whole pay periods; with less than four weeks of history it is what this pay period
  // plans to put in. basis says which. No pace means no date.
  function goalProgress(db, p, goalId, date) {
    var g = db.byId[goalId], gs = g ? goals(db, p, date).filter(function (x) { return x.id === goalId; })[0] : null; if (!gs) return null;
    var accs = goalAccIds(g), st = startOf(db, p), bal = function (d) { var b = balances(db, d), t = 0; accs.forEach(function (a) { t += b[a] || 0; }); return t; };
    var done = trackedBefore(db, p, date).filter(function (pk) { return pk.next <= date && !pk.opening; }).slice(-3), perMonth = 0, basis = "none";
    if (done.length) {
      var f = maxS(addDays(done[0].start, -1), st), t = addDays(done[done.length - 1].next, -1), days = diff(f, t);
      if (days >= 28) { perMonth = (bal(t) - bal(f)) / days * 30.44; basis = "history"; }
    }
    if (basis === "none") { var fl = goalFlow(db, p, goalId, date); if (fl && fl.total > 0.004) { perMonth = fl.total; basis = "plan"; } }
    perMonth = round(perMonth);
    var left = gs.target - gs.saved, out = {saved: gs.saved, target: gs.target, pct: gs.pct, due: gs.due, perMonth: perMonth, basis: basis, reached: gs.target > 0 && left <= 0.004, eta: "", dueGap: null, needed: null};
    if (!out.reached && gs.target > 0 && perMonth > 0.5) { var d2 = Math.ceil(left / perMonth * 30.44); if (d2 < 36500) out.eta = addDays(date, d2); }
    if (!out.reached && gs.due && gs.due > date && gs.target > 0) out.needed = round(left / (diff(date, gs.due) / 30.44));
    if (out.eta && gs.due) out.dueGap = diff(gs.due, out.eta);
    return out;
  }
  // A dated scenario, separate from actual balances. Full period commitments are reserved before
  // saving a surplus; no interest, unspent-budget windfalls, possible sales or unconfirmed loans.
  function goalForecast(db, p, goalId, date, deadline, accessibleOnly) {
    var g = db.byId[goalId], actual = goals(db, p, date).filter(function (x) { return x.id === goalId; })[0];
    if (!g || !actual || !isIso(deadline) || deadline < date || diff(date, deadline) > 730) return null;
    var accs = goalAccIds(g).filter(function(id){var a=db.byId[id]||{};return !accessibleOnly||(a.owner===p&&!/^(lisa|pension|credit)$/.test(a.kind));}), mine = function (a) { return accs.indexOf(a) >= 0 && (db.byId[a] || {}).owner === p; }, rows = [], warnings = [], saved=accessibleOnly?round(accs.reduce(function(n,id){return n+Math.max(0,accountValue(db,id,date));},0)):actual.saved,total=saved;
    var cfg = spareRules(db, p, date), routed = !cfg || mine(cfg.savings), bufferNeed=cfg?Math.max(0,+cfg.buffer||0):0, emergencyNeed=cfg&&cfg.emergency?Math.max(0,(+cfg.target||0)-accountValue(db,cfg.emergency,date)):0;
    if (cfg && !routed) warnings.push("Spare money goes to " + accName(db, cfg.savings) + ", outside this goal.");
    if (String(g.owners || "").split(/[,\s]+/).filter(Boolean).length > 1) warnings.push("Only your future contributions are included.");
    // Scheduled direct income, saving transfers and withdrawals have their own dates. Each bank
    // move suppresses its corresponding scheduled transfer in flows(), so it cannot count twice.
    flows(db, date, deadline).forEach(function (f) { if (mine(f.account)) rows.push({date:f.date, name:f.what, amount:f.amount, kind:"scheduled"}); });
    var current = periodAt(db,p,date), currentPlan=planFor(db,p,current);
    if(currentPlan.shortfall>0.004) { warnings.push("Current pay period is short; its remaining scheduled additions are excluded."); rows=rows.filter(function(r){return !(r.amount>0&&r.date<current.next);}); }
    if(current.pay&&!current.opening&&currentPlan.shortfall<=0.004){
      var currentPD=payday(db,p,current);
      var gTaken=dict();currentPD.moves.forEach(function(m){if(!mine(m.to))return;var tb=ticked(db,p,"pay:"+current.start+":"+m.to),left=round(Math.max(0,m.amount-Math.max(tb,payMadeFor(db,p,m.from,m.to,current.start,date,gTaken))));if(left>0.004)rows.push({date:date,name:"Remaining allocation from this payday",amount:left,kind:"current-contribution"});});
      (currentPD.later||[]).forEach(function(m){if(!mine(m.to)||m.date>deadline)return;var left=round(Math.max(0,m.amount-ticked(db,p,m.key)));if(left>0.004&&takeLoose(db,p,gTaken,m.from,m.to,left,current.start,date))left=0;if(left>0.004)rows.push({date:maxS(date,m.date),name:"Saving from later income",amount:left,kind:"current-contribution"});});
    }
    var per = nextPeriod(db, p, current), firstFuture=per.start, loops = 0;
    while (per.start <= deadline && loops++ < 50) {
      var pl = planFor(db, p, per), incoming = 0, outgoing = 0, ready = per.start, late = 0, contribution = 0;
      pl.lines.forEach(function (l) {
        if (l.remainder || l.id === "opening") return;
        // Existing money earmarked in non-goal pots funds the next period once. Ignoring
        // it would charge salary again for an already-funded credit statement or rent.
        if (l.already || l.leftover) { if(per.start===firstFuture && !mine(l.account)) incoming+=l.amount; return; }
        if (l.kind === "in") { incoming += l.amount; if (l.account === mainOf(db,p) && l.date > per.start) { late += l.amount; if (l.date > ready) ready = l.date; } }
        else outgoing += l.amount;
        if (l.kind === "save" && !l.direct && !l.setAside && mine(l.account)) contribution += l.amount;
      });
      if(per.start===firstFuture) unseenBills(db,p,date).forEach(function(r){outgoing+=r.amount;});
      var gap = round(Math.max(0, outgoing - incoming));
      if (gap > 0.004) { warnings.push(per.name + " is " + money(gap) + " short before savings cover; contributions are excluded."); rows = rows.filter(function (r) { return !(r.amount > 0 && r.kind === "scheduled" && r.date >= per.start && r.date < per.next); }); }
      if (gap <= 0.004) {
        var rb = pl.remainderBudget, useRules=cfg && per.start >= (cfg.replaceFrom || cfg.since), spare=Math.max(0,incoming-outgoing);
        if(useRules) {
          if(!cfg.repayments) pl.lines.forEach(function(l){if(l.kind==="in"&&l.loan)spare=Math.max(0,spare-l.amount);});
          var hold=Math.min(spare,bufferNeed);bufferNeed=round(bufferNeed-hold);spare=round(spare-hold);
          var emergency=Math.min(spare,emergencyNeed);emergencyNeed=round(emergencyNeed-emergency);spare=round(spare-emergency);
          if(mine(cfg.emergency))contribution+=emergency;
          if(mine(cfg.savings))contribution+=spare;
        } else if(rb && mine(rb.account)) contribution+=spare;
        // Already recorded future payday allocations are present in flows above.
        db.moves.forEach(function(m){if(!m.dup&&m.person===p&&m.from===mainOf(db,p)&&mine(m.to)&&m.date>=per.start&&m.date<per.next&&/^pay:/.test(m.key||""))contribution-=m.amount;});
        contribution = round(Math.max(0,contribution));
        var initial = round(Math.max(0, contribution - late)), later = round(contribution - initial);
        if (initial > 0.004) rows.push({date:per.start, name:"Funded saving plan", amount:initial, kind:"contribution"});
        if (later > 0.004 && ready <= deadline) rows.push({date:ready, name:"Saving from later income", amount:later, kind:"surplus"});
      }
      var next = nextPeriod(db, p, per); if (next.start <= per.start) break; per = next;
    }
    rows.sort(function (a,b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    rows.forEach(function (r) { total = round(total + r.amount); });
    return {date:date, deadline:deadline, saved:saved, projected:total, target:actual.target, gap:round(Math.max(0, actual.target - total)), rows:rows, warnings:warnings, routed:routed, onTrack:actual.target > 0 && total >= actual.target - 0.004};
  }
  function purchaseCheck(db,p,date,budgetId,amount,goalId,funding) {
    amount=round(+amount||0);var per=periodAt(db,p,date),state=budgetState(db,p,per),s=state[budgetId],t=today(db,p,date),g=goals(db,p,date).filter(function(x){return x.id===goalId;})[0],forecast=g&&g.due?goalForecast(db,p,g.id,date,g.due):null;
    if(!(amount>0)||amount>1000000||(!s&&funding!=='goal')||(funding==='goal'&&!g))return null;
    // (what's left is the same figure Today and Money show: no more than is really there)
    var tlP=(t.tiles||[]).filter(function(x){return x.id===budgetId;})[0],left=s?Math.max(0,tlP&&tlP.notThere?Math.min(s.left,tlP.left):s.left):0,home=s?s.budget.account||mainOf(db,p):'',other=0,homeOther=0,bal=balances(db,date),committed=0;
    Object.keys(state).forEach(function(id){var q=state[id];if(id!==budgetId&&isSpend(db,q.budget)){other+=Math.max(0,q.left);if((q.budget.account||mainOf(db,p))===home)homeOther+=Math.max(0,q.left);}});
    flows(db,date,addDays(per.next,-1)).forEach(function(f){if(f.account===home&&f.amount<0)committed-=f.amount;});
    unseenBills(db,p,date).forEach(function(r){if(r.account===home)committed+=r.amount;});
    Object.keys(t.plan.setAside||{}).forEach(function(id){if((db.byId[id]||{}).account===home)committed+=t.plan.setAside[id];});
    var cfg=spareRules(db,p,date),buffer=home===mainOf(db,p)&&cfg?Math.max(0,+cfg.buffer||0):0;
    var ownCash=Math.max(0,(bal[home]||0)-homeOther-committed-buffer),cash=round(Math.min(left,Math.max(ownCash,t.cashFree-other,0))),excess=round(Math.max(0,amount-left));
    var accessible=0;if(g)goalAccIds(g).forEach(function(id){var a=db.byId[id];if(a&&a.owner===p&&!/^(lisa|pension|credit)$/.test(a.kind))accessible+=Math.max(0,bal[id]||0);});
    var fromGoal=funding==='goal',impact=fromGoal?amount:excess;
    var accrued=dailyAllowances(db,p,date,t).parts.filter(function(x){return x.id===budgetId;})[0];
    return {amount:amount,budget:budgetId,budgetLeft:left,leftAfter:round(left-amount),cashAvailable:cash,budgetFits:amount<=left+.004,cashFits:amount<=cash+.004,accrued:accrued?{available:accrued.available,after:round(Math.max(0,accrued.balance-amount)),earlyAfter:round(Math.max(0,amount-accrued.balance)),usesFuture:amount>accrued.available+.004}:null,excess:excess,funding:fromGoal?'goal':'budget',goal:g?{id:g.id,name:g.name,saved:g.saved,accessible:round(accessible),projected:forecast?forecast.projected:null,after:forecast?round(forecast.projected-impact):null,target:g.target,due:g.due,impact:impact}:null,unknown:t.todo.some(function(x){return x.type==='warn';})||db.transactions.some(function(x){return x.person===p&&x.review&&x.date<=date;})};
  }
  function financeQuote(principal,apr,months) {
    principal=round(+principal||0);apr=+apr||0;months=Math.floor(+months||0);
    if(principal<0||principal>1000000||apr<0||apr>100||months<1||months>120)return null;
    var r=Math.pow(1+apr/100,1/12)-1,payment=r?principal*r/(1-Math.pow(1+r,-months)):principal/months;
    return {principal:principal,apr:apr,months:months,payment:round(payment),total:round(payment*months),interest:round(payment*months-principal),rate:r};
  }
  function goalScenario(db,p,goalId,date,input) {
    input=input||{};var g=goals(db,p,date).filter(function(x){return x.id===goalId;})[0],deadline=parseDate(input.deadline||g&&g.due),buy=parseDate(input.buyDate||deadline),base=g&&goalForecast(db,p,goalId,date,deadline,true);
    if(!g||!base||!buy||buy<date||buy>deadline)return null;
    function moneyInput(k){var v=+input[k]||0;return isFinite(v)&&v>=0&&v<=1000000?round(v):null;}
    var price=moneyInput('price'),deposit=moneyInput('deposit'),extra=moneyInput('extra'),running=moneyInput('running'),sale=moneyInput('sale'),loan=moneyInput('loan'),repay=moneyInput('repay'),fees=moneyInput('fees');
    if([price,deposit,extra,running,sale,loan,repay,fees].some(function(v){return v===null;})||!(price>0)||repay>loan)return null;
    var financed=input.mode==='finance',quote=financed?financeQuote(Math.max(0,price-deposit),input.apr,input.months):null;if(financed&&(!quote||deposit>price))return null;
    var saleDate=sale?parseDate(input.saleDate):'',loanDate=loan?parseDate(input.loanDate):'',repayDate=repay?parseDate(input.repayDate):'';
    if(sale&&(!saleDate||saleDate<date)||loan&&(!loanDate||loanDate<date)||repay&&(!repayDate||repayDate<loanDate))return null;
    var rows=[],upfront=financed?deposit:price,atBuy=goalForecast(db,p,goalId,date,buy,true),paydays=payDates(db,p,addDays(date,1),addDays(deadline,1));
    paydays.forEach(function(d){if(extra)rows.push({date:d,name:'Extra saving per future payday',amount:extra});});
    if(sale)rows.push({date:saleDate,name:'Possible sale proceeds',amount:sale});if(loan)rows.push({date:loanDate,name:'Possible family loan received',amount:loan});if(repay)rows.push({date:repayDate,name:'Family loan repaid',amount:-repay});
    rows.push({date:buy,name:financed?'Deposit and upfront fees':'Cash purchase and upfront costs',amount:-round(upfront+fees)});
    var dates=scheduleDates({unit:'month',on:String(+buy.slice(8)),start:addDays(buy,1)},addDays(buy,1),addDays(deadline,1)).filter(function(d){return d>buy;}),first=addMonthsDay(buy,1);
    dates=dates.filter(function(d){return d>=first;});
    var payments=0,balance=quote?quote.principal:0,interest=0;
    dates.forEach(function(d){if(quote&&payments<quote.months){var charge=balance*quote.rate,paid=payments===quote.months-1?balance+charge:Math.min(balance+charge,quote.payment);balance=Math.max(0,balance+charge-paid);interest+=charge;payments++;rows.push({date:d,name:'Finance payment',amount:-round(paid)});}if(running)rows.push({date:d,name:'Additional running costs above current budget',amount:-running});});
    var delta=rows.filter(function(r){return r.date<=deadline;}).reduce(function(n,r){return n+r.amount;},0),beforeBuy=rows.filter(function(r){return r.date<=buy&&r.amount>0||r.date<buy&&r.amount<0;}).reduce(function(n,r){return n+r.amount;},0),available=round(atBuy.projected+beforeBuy),required=round(upfront+fees);
    var shortfalls=[],runningDelta=0,dated=rows.filter(function(r){return r.date<=deadline;}).sort(function(a,b){return a.date.localeCompare(b.date);}),byDay=dict();dated.forEach(function(r){byDay[r.date]=(byDay[r.date]||0)+r.amount;});
    Object.keys(byDay).sort().forEach(function(day){runningDelta=round(runningDelta+byDay[day]);var f=goalForecast(db,p,goalId,date,day,true),cash=round(f.projected+runningDelta);if(cash<-.004)shortfalls.push({date:day,amount:-cash});});
    return {baseline:base.projected,after:round(base.projected+delta),excluded:round(Math.max(0,g.saved-base.saved)),warnings:base.warnings,deadline:deadline,buyDate:buy,available:available,required:required,gap:round(Math.max(0,required-available)),price:price,quote:quote,financeRemaining:round(balance),payments:payments,interestByDate:round(interest),familyRemaining:loanDate&&loanDate<=deadline?round(loan-(repayDate&&repayDate<=deadline?repay:0)):0,rows:dated,shortfalls:shortfalls,conditional:!!(sale||loan),extraPaydays:paydays.length};
  }
  function addMonthsDay(day,n){var y=+day.slice(0,4),m=+day.slice(5,7)-1+n;return dayInMonth(y+Math.floor(m/12),((m%12)+12)%12,+day.slice(8));}
  function reconcile(db,p,date,per) {
    per=per||periodAt(db,p,date);var end=minS(date,addDays(per.next,-1)),issues=[],accounts=[],facts=dict(),paid=dict(),theirs=dict();
    db.transactions.forEach(function(x){if(x.person!==p||x.date> end)return;facts[x.id]=true;if(x.date>=per.start&&x.review&&!x.budget&&+x.amount>0)issues.push({text:(x.note||'Payment')+' needs checking',kind:'receipt'});});
    var ticks=dict();db.moves.forEach(function(m){if(m.person===p&&!m.dup){facts[m.id]=true;if(m.key&&!/^bank:/.test(String(m.key))&&!/^bk-/.test(String(m.id)))ticks[m.id]=true;}});db.settlements.forEach(function(s){if(s.from===p||s.to===p)facts[s.id]=true;});db.loans.forEach(function(l){if(l.lender===p)facts[l.id]=true;});
    db.income.concat(db.bills).concat(db.transfers).forEach(function(it){if(it.person!==p&&it.from!==p&&it.to!==p)return;occurrences(db,it,addDays(per.start,-400),addDays(end,1)).forEach(function(o){if(o.paid)paid[o.key]=true;else if(db.transfers.indexOf(it)>=0&&it.to===p&&it.from!==p)theirs[o.key]=true;});});
    // (a move the bank feed recorded itself, its id bk-, is the bank's own, whatever key it was saved under: pay:, net:, back:)
    // (an account the bank read at both ends: the bank's balances are the truth, so a move ticked in the app isn't counted
    // on top of the bank's own moves: only what the bank showed, and payments logged by hand, which it should have)
    // (a regular payment from your partner, a rent share say, into an account the bank reads: the bank feed takes it as
    // that payment, already in the plan, and records nothing more, so the bank's balance is what says it came. Counted
    // as expected there, it only shows as a difference when it didn't arrive.)
    accountsOf(db,p).forEach(function(a){
      var vals=db.valuations.filter(function(v){return v.account===a.id&&v.date<=end;}).sort(function(x,y){return x.date.localeCompare(y.date)||(+x.updated||0)-(+y.updated||0);}),close=vals[vals.length-1],open=close&&vals.filter(function(v){return v.date<=addDays(per.start,-1)&&v.date<close.date;}).pop(),row={id:a.id,name:a.name,kind:a.kind,close:close?{date:close.date,amount:close.amount,id:close.id,updated:close.updated||0}:null};
      if(!close||close.date<per.start){row.status='Needs a balance';issues.push({text:a.name+' needs a balance for this period',kind:'balance',account:a.id});}
      else if(a.kind==='lisa'||a.kind==='pension'||a.kind==='credit'){row.status='Provider balance confirmed';row.investment=a.kind!=='credit';}
      else if(!open){row.status='Opening balance needed';issues.push({text:a.name+' has no earlier opening balance to compare',kind:'opening',account:a.id});}
      else{row.open={date:open.date,amount:open.amount,id:open.id,updated:open.updated||0};var expected=open.amount,bankClose=/^bk-/.test(String(close.id||'')),bankBoth=bankClose&&/^bk-/.test(String(open.id||''));flows(db,open.date,close.date).forEach(function(f){if(f.account===a.id&&!(bankBoth&&ticks[f.src])&&(facts[f.src]||paid[f.src]||(bankClose&&theirs[f.src])))expected+=f.amount;});row.expected=round(expected);row.difference=round(close.amount-row.expected);row.status=Math.abs(row.difference)<.005?'Balances agree':'Difference to investigate';if(Math.abs(row.difference)>.004)issues.push({text:a.name+' differs by '+money(row.difference),kind:'difference',account:a.id});}
      if(close&&close.date>=per.start&&close.date<end){row.stale=true;issues.push({text:a.name+' needs a closing balance through '+nice(end)+' (last checked '+nice(close.date)+')',kind:'stale',account:a.id});}
      accounts.push(row);
    });
    var categories=budgetState(db,p,per),budgetRows=Object.keys(categories).map(function(k){var x=categories[k];return {id:k,name:x.budget.name,allowance:x.avail,spent:x.spent,left:x.left};}),out=outgoings(db,p,per,end);
    out.filter(function(r){return r.status==='late'&&r.date<=end&&r.kind!=='payment';}).forEach(function(r){issues.push({text:r.name+' has no confirmed payment',kind:'bill'});});
    function evidence(rows,owns){return rows.filter(function(x){return owns(x)&&x.date>=per.start&&x.date<=end;}).slice().sort(function(a,b){return String(a.id).localeCompare(String(b.id));});}
    var actual=recordedSaving(db,p,per.start,end),payload=JSON.stringify({through:end,accounts:accounts,budgets:budgetRows,issues:issues,saving:actual,receipts:evidence(db.transactions,function(x){return x.person===p;}),moves:evidence(db.moves,function(x){return x.person===p;}),settlements:evidence(db.settlements,function(x){return x.from===p||x.to===p;})}),h=2166136261;
    for(var i=0;i<payload.length;i++){h^=payload.charCodeAt(i);h=Math.imul(h,16777619);}
    var signature=(h>>>0).toString(16)+'-'+payload.length,stored=null;try{stored=JSON.parse(setting(db,p,'reconcile.'+per.start,''));}catch(e){}
    return {period:per,through:end,accounts:accounts,budgets:budgetRows,issues:issues,saved:actual,signature:signature,review:stored,current:per.next>date,changed:!!stored&&stored.signature!==signature};
  }
  function dataAudit(db, p, date) {
    var issues = [], bankIds = dict(), per = periodAt(db, p, date), add = function (kind, text, id) { issues.push({kind:kind, text:text, id:id || ""}); };
    db.transactions.forEach(function (x) {
      if (x.person !== p || x.date > date) return;
      if (x.bankId) { if (bankIds[x.bankId]) add("duplicate", "Two receipts have the same bank reference", x.id); bankIds[x.bankId] = x.id; }
      if (x.review && !x.budget && +x.amount > 0 && x.date >= startOf(db, p)) add("review", (x.note || "Payment") + " needs checking", x.id);
      if (x.budget && !db.byId[x.budget]) add("budget", (x.note || "Payment") + " refers to a missing budget", x.id);
      if (x.refundOf && !db.transactions.some(function (a) { return a.id === x.refundOf; })) add("refund", "A refund refers to a missing purchase", x.id);
    });
    unseenBills(db, p, date).filter(function (r) { return r.date >= per.start && r.date < date; }).forEach(function (r) { add("bill", r.name + " · " + nice(r.date) + " · receipt not found", r.item || r.id); });
    var pl = planFor(db, p, per);
    if (pl.shortfall > 0.004) add("shortfall", "This period's plan exceeds its funding by " + money(pl.shortfall));
    accountsOf(db, p).filter(function (a) { return /^(credit|isa|lisa)$/.test(a.kind); }).forEach(function (a) { var latest = db.valuations.filter(function (v) { return v.account === a.id && v.date <= date; }).sort(function (x,y) { return x.date < y.date ? 1 : -1; })[0]; if (!latest || diff(latest.date, date) > 31) add("balance", a.name + " needs a current balance", a.id); });
    return {issues:issues, adjustments:pl.adjustments || [], period:per};
  }
  function accountValue(db, accId, date) { return round(balances(db, date)[accId] || 0); }
  function goals(db, p, date) {
    var bal = balances(db, date);
    return db.goals.filter(function (g) { return String(g.owners || p).split(/[,\s]+/).indexOf(p) >= 0; }).map(function (g) {
      var saved = +g.extra || 0, parts = [];
      String(g.accounts || "").split(/[,\s]+/).filter(Boolean).forEach(function (a) { var v = round(bal[a] || 0); saved += v; parts.push({account: a, name: accName(db, a), owner: (db.byId[a] || {}).owner, amount: v}); });
      var target = +g.target || 0;
      return {id: g.id, name: g.name, kind: g.kind, target: target, saved: round(saved), pct: target ? Math.min(100, Math.round(saved / target * 100)) : 0, due: g.due || "", parts: parts, notes: g.notes};
    });
  }
  // ---------- Cooldown: a waiting room for things you want to buy ----------
  // One row per thing parked (table cooldown): price, where it would come from (source: a spending budget's id, a
  // savings account's id, or "next" for after payday), how long it cools (days, from date), how excited you were (hype,
  // 1 to 5), and status (cooling, bought or letgo; rehype is the score when you looked again). It turns green only once
  // its days are up and the money is really there today: the budget's allowance and the cash behind it (purchaseCheck),
  // the savings account's balance, or payday having come for "next". Nothing is stored about the money itself, so it
  // always follows the live numbers, bank feed included.
  var COOL_STEPS = [[15, 1], [50, 3], [150, 7], [400, 14]];
  function coolDays(price) { price = +price || 0; for (var i = 0; i < COOL_STEPS.length; i++) if (price < COOL_STEPS[i][0]) return COOL_STEPS[i][1]; return 30; }
  // still want it? Kept (bought) unless the new score is below the lower of the first score and 4
  function coolKeep(hype, again) { var h = Math.round(+hype || 0) || 3; return Math.round(+again || 0) >= Math.min(h, 4); }
  function coolSavings(db, p) { return accountsOf(db, p).filter(function (a) { return a.kind === "saving" || a.kind === "isa"; }); }
  function coolSources(db, p, date) {
    var per = periodAt(db, p, date), st = budgetState(db, p, per), bal = balances(db, date), out = [];
    var t = today(db, p, date), parts = dict(); dailyAllowances(db, p, date, t).parts.forEach(function (x) { parts[x.id] = x; });
    Object.keys(st).forEach(function (id) { var s = st[id]; if (s.budget.mode === "saving") return; var x = parts[id]; out.push({id: id, kind: "budget", name: s.budget.name, left: round(Math.max(0, Math.min(x ? x.available : s.left, s.left, t.cashFree)))}); });
    coolSavings(db, p).forEach(function (a) { var cs = coolState(db, p, date, {id: "", source: a.id, price: 0}); out.push({id: a.id, kind: "saving", name: a.name, left: round(cs.has === null ? bal[a.id] || 0 : cs.has)}); });
    out.push({id: "next", kind: "next", name: "Next month", payday: per.next});
    return out;
  }
  function coolCar(db, p, date) { return goals(db, p, date).filter(function (g) { return g.id === "g-car" || g.kind === "car"; })[0] || null; }
  function coolState(db, p, date, row) {
    var price = round(Math.max(0, +row.price || 0)), days = Math.max(0, Math.round(+row.days || 0)) || coolDays(price), from = isIso(row.date) ? row.date : date;
    var readyOn = addDays(from, days), src = String(row.source || ""), acc = db.byId[src], bud = acc && db.budgets.indexOf(acc) >= 0 ? acc : null;
    var r = {id: row.id, row: row, price: price, days: days, from: from, readyOn: readyOn, done: date >= readyOn, left: Math.max(0, diff(date, readyOn)), source: src, sourceName: "", kind: "", afford: false, has: null, payday: "", goals: []};
    // (after payday it still has to fit: what's free to spend, money for bills and budgets kept back)
    if (src === "next") { r.kind = "next"; r.sourceName = "Next month"; r.payday = periodAt(db, p, from).next; if (date >= r.payday) {
      // (only what's free beyond what the budgets still have left: the month's food money isn't spare for it)
      // (as Pots has it, when its moves cover everything until payday: what Main has spare once they're made)
      var pcN = potCheck(db, p, date), tdN = today(db, p, date), leftN = 0; tdN.tiles.forEach(function (tl) { if ((tl.day !== null || tl.mode === "oneoff") && tl.left > 0) leftN += tl.left; });
      r.has = !pcN.waiting && !(pcN.short > 0.004) ? round(Math.max(0, pcN.spare || 0)) : round(Math.max(0, tdN.cashFree - leftN)); r.afford = r.has >= price - 0.004; } }
    else if (bud && bud.person === p) {
      r.kind = "budget"; r.sourceName = bud.name;
      var c = price > 0 ? purchaseCheck(db, p, date, bud.id, price) : null;
      // (what's built up so far, not the whole pay period's budget: the same as the Daily guide and Can I buy this?)
      if (c) { var built = c.accrued ? c.accrued.available : c.budgetLeft; r.has = round(Math.max(0, Math.min(built, c.budgetLeft, c.cashAvailable))); r.afford = c.budgetFits && c.cashFits && !(c.accrued && c.accrued.usesFuture); }
      else { var s = budgetState(db, p, periodAt(db, p, date))[bud.id]; r.has = s ? round(Math.max(0, s.left)) : 0; r.afford = price === 0 || (!!s && price <= r.has + 0.004); }
    } else if (acc && acc.owner === p && coolSavings(db, p).indexOf(acc) >= 0) {
      // (what's free in it: less the cover payday still has to take from it, what To do moves out of it, and its own
      // payments before payday)
      // (the moves out of it are the ones Pots asks for, as Home says what savings can cover; before the pay is in, the
      // payday plan's)
      var perC = periodAt(db, p, date), out = 0, pcC = potCheck(db, p, date), pdC = perC.pay && pcC.waiting ? payday(db, p, perC) : null;
      if (!pcC.waiting) pcC.moves.forEach(function (m) { if (m.from === acc.id) out += m.amount; });
      else {
        if (pdC && pdC.cover && pdC.cover.from === acc.id) out += Math.max(0, pdC.cover.amount - ticked(db, p, pdC.cover.key || ""));
        todo(db, p, date).forEach(function (it) { if (it.type === "move" && it.from === acc.id && !(pdC && pdC.cover && it.key === pdC.cover.key)) out += Math.max(0, +it.amount || 0); });
      }
      flows(db, date, addDays(perC.next, -1)).forEach(function (f) { if (f.account === acc.id && f.amount < 0) out -= f.amount; });
      // (and the money it keeps for spending pots: that's their budgets' money)
      out += (today(db, p, date).heldUsed || {})[acc.id] || 0;
      r.kind = "saving"; r.sourceName = acc.name; r.has = round(Math.max(0, (balances(db, date)[acc.id] || 0) - out)); r.afford = r.has >= price - 0.004;
      // what it does to the goals this account counts towards, and to the car goal whichever account it's from
      var gs = goals(db, p, date), car = coolCar(db, p, date);
      gs.forEach(function (g) { if (g.parts.some(function (x) { return x.account === acc.id; }) || (car && g.id === car.id)) {
        var linked = g.parts.some(function (x) { return x.account === acc.id; });
        r.goals.push({id: g.id, name: g.name, car: !!car && g.id === car.id, linked: linked, target: g.target, saved: g.saved, after: linked ? round(g.saved - price) : g.saved, share: g.target ? Math.round(price / g.target * 100) : 0});
      } });
    } else { r.kind = "missing"; r.sourceName = "Not found"; }
    var st = String(row.status || "cooling");
    r.state = st === "bought" || st === "letgo" ? st : !r.done ? "cooling" : r.afford ? "ready" : "waiting";
    return r;
  }
  function cooldown(db, p, date) {
    var items = (db.cooldown || []).filter(function (x) { return x.person === p; }).map(function (x) { return coolState(db, p, date, x); }), n = {cooling: 0, ready: 0, waiting: 0, bought: 0, letgo: 0}, notSpent = 0;
    items.forEach(function (x) { n[x.state]++; if (x.state === "letgo") notSpent += x.price; });
    return {items: items, count: n, notSpent: round(notSpent)};
  }
  function taxYearStart(date) { var y = +date.slice(0, 4); var s = ymd(y, 3, 6); return date >= s ? s : ymd(y - 1, 3, 6); }
  function planningRule(db,p,key,date){var history;try{history=JSON.parse(setting(db,p,key+'.history',''));}catch(e){}if(Array.isArray(history)){var active=history.filter(function(x){return !!x&&isIso(x.from)&&x.from<=date;}).sort(function(a,b){return a.from.localeCompare(b.from);}).pop();return active&&active.on===true?active.from:'';}var from=setting(db,p,key,'');if(from===''&&key==='lisa.guardFrom'&&p)from=startOf(db,p);return isIso(from)&&from<=date?from:'';}
  // (the Lifetime ISA guard is on unless it's been turned off: from the day you started, planned LISA saving never goes
  // over the £4,000 a tax year the provider takes. Turning it off is kept in its history, from the payday chosen.)
  function confirmedLisa(db,p,date) {
    return memo(db,'lisa-confirmed|'+p+'|'+date,function(){
      var tys=taxYearStart(date),by=dict(),beforeStart=dict(),ids=dict(),total=0;
      accountsOf(db,p).filter(function(a){return a.kind==='lisa';}).forEach(function(a){by[a.id]=0;beforeStart[a.id]=0;});
      function add(id,day,amount){if(by[id]===undefined||day<tys||day>date||!(amount>0))return;by[id]=round(by[id]+amount);if(day<startOf(db,p))beforeStart[id]+=amount;}
      db.moves.forEach(function(m){if(m.dup||m.person!==p||/^(lisa:bonus|lisa:fee|lisa:transfer)/.test(m.key||'')||(db.byId[m.from]||{}).kind==='lisa')return;add(m.to,m.date,+m.amount||0);ids[m.id]=true;});
      db.transactions.forEach(function(x){if(x.person===p&&!x.review&&x.amount<0)add(x.account,x.date,-x.amount);});
      // (money paid in on a schedule, family topping it up say, counts once its day has come, as the balance counts it:
      // otherwise one not ticked would be neither paid in nor still to come, and the guard would allow it again)
      db.income.forEach(function(i){if(i.person===p&&by[i.account]!==undefined)occurrences(db,i,tys,addDays(date,1)).forEach(function(o){if(!o.moveId)add(i.account,o.date,o.amount);});});
      db.bills.forEach(function(b){if(b.person===p&&by[b.toAccount]!==undefined)occurrences(db,b,tys,addDays(date,1)).forEach(function(o){if(!o.moveId)add(b.toAccount,o.date,o.amount);});});
      Object.keys(by).forEach(function(id){var old=+setting(db,p,'lisa.paidBefore.'+id,0)||0;if(tys<=startOf(db,p))by[id]=round(by[id]+Math.max(0,old-beforeStart[id]));total+=by[id];});
      return {total:round(total),accounts:by,remaining:round(Math.max(0,4000-total)),taxYear:tys};
    });
  }
  function capLisaLines(db,p,per,lines) {
    var since=planningRule(db,p,'lisa.guardFrom',per.start),current=periodAt(db,p,db.today||per.start);
    if(!isIso(since)||per.start<since||per.start<current.start||per.opening)return [];
    var ty=taxYearStart(per.start),cutDate=minS(db.today||per.start,per.start),actual=confirmedLisa(db,p,cutDate<ty?ty:cutDate),paid=actual.taxYear===ty?actual.total:0,reserved=0,main=mainOf(db,p);
    var start=maxS(ty,maxS(since,current.start));
    // Earlier unperformed planned contributions still use that tax year's room.
    payDates(db,p,start,per.start).forEach(function(day){var pk=periodAt(db,p,day),by=dict();budgetsOf(db,p,pk).forEach(function(b){if(b.mode==='saving'&&(db.byId[b.account]||{}).kind==='lisa')by[b.account]=(by[b.account]||0)+budgetAmount(db,b,pk);});Object.keys(by).forEach(function(id){reserved+=Math.max(0,by[id]-ticked(db,p,'pay:'+day+':'+id));});});
    var tyNext=ymd(+ty.slice(0,4)+1,3,6),directFrom=maxS(addDays(cutDate,1),ty);
    db.income.forEach(function(i){if(i.person===p&&(db.byId[i.account]||{}).kind==='lisa')occurrences(db,i,directFrom,tyNext).forEach(function(o){if(!o.paid)reserved+=o.amount;});});
    db.bills.forEach(function(b){if(b.person===p&&(db.byId[b.toAccount]||{}).kind==='lisa')occurrences(db,b,directFrom,tyNext).forEach(function(o){if(!o.moveId&&!o.paid)reserved+=o.amount;});});
    var room=round(Math.max(0,4000-paid-reserved)),floors=dict(),changes=[];
    // (what's already gone in this pay period counts on top of the room left, as long as it went in in that same tax year: a
    // pay month that starts before 6 April and has its move made after it puts it in the next tax year, not in this room)
    db.moves.forEach(function(m){if(!m.dup&&m.person===p&&m.from===main&&m.date>=per.start&&m.date<per.next&&m.date<tyNext&&(db.byId[m.to]||{}).kind==='lisa'&&!/^lisa:/.test(m.key||''))floors[m.to]=(floors[m.to]||0)+m.amount;});
    // (money paid straight in, family topping it up say, isn't yours to plan: it's counted above, paid in or still to
    // come, and only your own saving is kept within what's left)
    lines.forEach(function(l){if(l.kind!=='save'||l.setAside||l.direct||(db.byId[l.account]||{}).kind!=='lisa')return;var floor=Math.min(l.amount,floors[l.account]||0);floors[l.account]=Math.max(0,(floors[l.account]||0)-floor);var allowed=round(Math.min(l.amount,floor+room));room=round(Math.max(0,room-(allowed-floor)));if(allowed<l.amount-.004){var requested=l.amount;l.amount=allowed;changes.push({id:l.id,name:l.name,requested:requested,amount:allowed,reduction:round(requested-allowed),reason:'lisa-limit'});}});
    return changes;
  }
  function lisa(db, accId, date, paidOnly) {
    var tys = taxYearStart(date), paid = 0, all = 0;
    // history copied from the provider's statement lives in moves with keys lisa:in / lisa:bonus / lisa:fee
    var bonusIds = dict(), feeIds = dict(), bonusIn = 0, fees = 0;
    db.moves.forEach(function (m) {
      if (/^lisa:bonus/.test(m.key || "") && m.to === accId) { bonusIds[m.id] = 1; if (m.date >= tys && m.date <= date) bonusIn += +m.amount || 0; }
      if (/^lisa:fee/.test(m.key || "") && m.from === accId) { feeIds[m.id] = 1; if (m.date >= tys && m.date <= date) fees += +m.amount || 0; }
    });
    var months = {}, mk = function (d) { return d.slice(0, 7); }, from12 = ymd(+date.slice(0, 4), +date.slice(5, 7) - 12, 1);
    var acc = db.byId[accId], ownerStart = acc ? startOf(db, acc.owner) : "", inBeforeStart = 0;
    flows(db, "2000-01-01", date).forEach(function (f) {
      if (f.account !== accId || !f.src || /^val/.test(f.src)) return;
      if (f.date >= from12) { var b = months[mk(f.date)] = months[mk(f.date)] || {paid: 0, bonus: 0, fees: 0}; if (bonusIds[f.src]) b.bonus += f.amount; else if (feeIds[f.src] || f.amount < 0) b.fees += -f.amount; else b.paid += f.amount; }
      if (f.amount > 0 && !bonusIds[f.src]) { if (f.date >= tys) { paid += f.amount; if (f.date < ownerStart) inBeforeStart += f.amount; } all += f.amount; }
    });
    var monthList = [];
    for (var mi = 11; mi >= 0; mi--) { var key = ymd(+date.slice(0, 4), +date.slice(5, 7) - 1 - mi, 1).slice(0, 7), bk = months[key] || {paid: 0, bonus: 0, fees: 0}; monthList.push({month: key, paid: round(bk.paid), bonus: round(bk.bonus), fees: round(bk.fees)}); }
    paid = round(Math.min(paid, 1e9));
    var bal = accountValue(db, accId, date), bonus = round(Math.min(1000, paid * 0.25));
    var series = [], first = "9999";
    db.valuations.forEach(function (v) { if (v.account === accId && v.date < first) first = v.date; });
    if (first === "9999" && acc) first = startOf(db, acc.owner);
    for (var i = 23; i >= 0; i--) { var d = ymd(+date.slice(0, 4), +date.slice(5, 7) - 1 - i, 1); if (i === 0) d = date; if (d >= first) series.push({date: d, amount: accountValue(db, accId, d)}); }
    // paid in before Budgie started tracking (from the person's Moneybox app), so the £4,000 limit is right;
    // statement rows copied in for the same months are the same money, so only the rest counts
    var before = acc ? +setting(db, acc.owner, "lisa.paidBefore." + accId, 0) || 0 : 0;
    if (before && tys <= ownerStart) paid = round(paid + Math.max(0, before - inBeforeStart));
    var guard=planningRule(db,acc?acc.owner:'','lisa.guardFrom',date);
    if(isIso(guard)&&date>=guard)paid=confirmedLisa(db,acc.owner,date).accounts[accId]||0;
    bonus = round(Math.min(1000, paid * 0.25));
    // (only what's gone in so far, for the pot check's cap: what's planned to go in comes from the plans, which count the
    // moves the pot check asks for)
    if (paidOnly) return {account: accId, paidThisYear: paid, allowanceLeft: round(Math.max(0, 4000 - paid)), bonusThisYear: bonus};
    // what's still planned to go in before the tax year ends: savings on each payday (including this period's,
    // until its move is ticked) and money paid straight in
    var tyEnd = addDays(ymd(+tys.slice(0, 4) + 1, 3, 6), -1), planned = 0, owner = acc ? acc.owner : "";
    if (owner) {
      var cur = periodAt(db, owner, date);
      payDates(db, owner, maxS(cur.start, tys), addDays(tyEnd, 1)).forEach(function (d) {
        var pk = periodAt(db, owner, d); if (pk.start !== d || pk.opening) return;
        var allocation=0;
        // (a plan's line for money paid straight in is the schedule counted below: not twice)
        if(isIso(guard)&&d>=guard)planFor(db,owner,pk).lines.forEach(function(l){if(l.kind==='save'&&!l.setAside&&!l.direct&&l.account===accId)allocation+=l.amount;});
        else db.budgets.forEach(function (b) { if (b.person === owner && b.mode === "saving" && b.account === accId && activeIn(b, pk)) allocation += budgetAmount(db, b, pk); });
        planned+=Math.max(0,allocation-ticked(db,owner,'pay:'+d+':'+accId));
      });
      db.income.forEach(function (i) { if (i.account === accId) occurrences(db, i, addDays(date, 1), addDays(tyEnd, 1)).forEach(function (o) { planned += o.amount; }); });
      if(isIso(guard))db.bills.forEach(function(b){if(b.person===owner&&b.toAccount===accId)occurrences(db,b,addDays(date,1),addDays(tyEnd,1)).forEach(function(o){if(!o.moveId)planned+=o.amount;});});
    }
    var onCourse = round(paid + planned), exp = expectedBonus(db, accId, date, before, ownerStart), expTot = 0;
    exp.forEach(function (x) { expTot += x.amount; });
    return {account: accId, name: accName(db, accId), balance: bal, paidThisYear: paid, paidBefore: before, allowanceLeft: round(Math.max(0, 4000 - paid)), bonusThisYear: bonus, taxYearStart: tys, taxYearEnd: tyEnd,
      planned: round(planned), onCourse: onCourse, overBy: round(Math.max(0, onCourse - 4000)), series: series,
      bonusReceived: round(bonusIn), feesThisYear: round(fees), months: monthList, checks: db.valuations.filter(function (v) { return v.account === accId; }).length,
      expectedBonus: exp, expectedBonusTotal: round(expTot)};
  }
  // the government bonus still to come: 25% of each payment in that hasn't had its bonus yet, by the month it was
  // paid in: [{amount, due, for: "YYYY-MM"}]. Not part of the balance until it lands.
  // Payments in: statement rows (lisa:in, not the ones that are the same money as a ticked move), payday ticks
  // (pay:<date>:<acc>) and bank feed rows (bank:…) into the LISA. Bonuses: lisa:bonus moves.
  // Moneybox claims the bonus monthly and it lands 4 to 6 weeks after the payment, so due = payment + 6 weeks.
  // Matching: bonuses are taken in date order, and each one settles the oldest payments still waiting that were made
  // before it landed (a bonus is never for money paid later). So one bonus can settle two payments (167 on 30 Jul for
  // 11 May and 9 Jul), and later ones go to the next in line (83.50 on 3 Sep for 7 Aug, 1 Oct for 9 Sep, 26 Oct for
  // 30 Sep). Whatever a bonus has left over is for money paid in before the history Budgie has, and is dropped.
  // Payments over the £4,000 a tax year get no bonus.
  function expectedBonus(db, accId, date, before, ownerStart) {
    var pays = [], bons = [],owner=(db.byId[accId]||{}).owner,guard=planningRule(db,owner,'lisa.guardFrom',date);
    db.moves.forEach(function (m) {
      var k = String(m.key || ""), a = +m.amount || 0;
      if (m.to !== accId || !(a > 0) || m.date > date) return;
      if (/^lisa:bonus/.test(k)) bons.push({date: m.date, amount: a});
      else if (!m.dup && (guard?!/^lisa:(bonus|fee|transfer)/.test(k)&&(db.byId[m.from]||{}).kind!=='lisa':/^lisa:in/.test(k) || /^pay:\d{4}-\d{2}-\d{2}:/.test(k) || /^(bank|net):/.test(k))) pays.push({date: m.date, amount: a});
    });
    // money paid straight in on a schedule (family topping it up) earns the bonus too, as the balance counts it
    db.income.forEach(function (i) {
      if (i.account !== accId) return;
      occurrences(db, i, startOf(db, i.person), addDays(date, 1)).forEach(function (o) { if (o.amount > 0&&(!guard||!o.moveId)) pays.push({date: o.date, amount: o.amount}); });
    });
    if(guard){db.transactions.forEach(function(x){if(x.person===owner&&x.account===accId&&!x.review&&x.amount<0&&x.date<=date)pays.push({date:x.date,amount:-x.amount});});db.bills.forEach(function(b){if(b.person===owner&&b.toAccount===accId)occurrences(db,b,startOf(db,owner),addDays(date,1)).forEach(function(o){if(!o.moveId)pays.push({date:o.date,amount:o.amount});});});}
    var byDate = function (x, y) { return x.date < y.date ? -1 : x.date > y.date ? 1 : 0; };
    pays.sort(byDate); bons.sort(byDate);
    // what's been paid in each tax year so far (money paid before Budgie's history counts towards the £4,000)
    var cum = {}, early = 0, sty = ownerStart ? taxYearStart(ownerStart) : "";
    pays.forEach(function (x) { if (sty && x.date >= sty && x.date < ownerStart) early += x.amount; });
    if (sty && before) cum[sty] = Math.max(0, before - early);
    pays.forEach(function (x) { var ty = taxYearStart(x.date), c = cum[ty] || 0; x.want = 0.25 * Math.min(x.amount, Math.max(0, 4000 - c)); cum[ty] = c + x.amount; });
    var i0 = 0;
    bons.forEach(function (bn) {
      var credit = bn.amount;
      for (var i = i0; i < pays.length && credit > 0.004 && pays[i].date < bn.date; i++) {
        var take = Math.min(credit, pays[i].want); pays[i].want -= take; credit -= take;
      }
      while (i0 < pays.length && pays[i0].want <= 0.004) i0++;
    });
    var months = {}, out = [];
    pays.forEach(function (x) {
      if (!(x.want > 0.004)) return;
      var k = x.date.slice(0, 7), m = months[k];
      if (!m) { m = months[k] = {amount: 0, due: "", "for": k}; out.push(m); }
      m.amount += x.want; m.due = maxS(m.due, addDays(x.date, 42));
    });
    out.forEach(function (m) { m.amount = round(m.amount); });
    return out;
  }

  // ---------- yearly costs, for the Bills screen ----------
  // [{id, name, amount, next, monthly, saved, account, accountName, periods, onTrack}], soonest first
  // next/amount: the next time it's due on or after date. monthly: what this pay period sets aside for it (when it's
  // due this pay period: the part this pay covers, after what was saved). saved: what's put by for it now (once this
  // period's set-aside is in). periods: pay periods left until it's due, this one included. onTrack: the pot really
  // holds what was set aside, and this pay stretches to it.
  function yearly(db, p, date) {
    var per = periodAt(db, p, date), pl = planFor(db, p, per), pd = payday(db, p, per), main = mainOf(db, p);
    return setAsideBills(db, p).map(function (b) {
      var o = nextOcc(db, b, date), acc = b.account || main, line = null, used = null;
      pl.lines.forEach(function (l) { if (l.setAside && l.bill === b.id) { if (l.kind === "save") line = l; else used = l; } });
      var dueNow = !!o && o.date < per.next, saved = dueNow ? (used ? used.amount : 0) : (pl.setAside[b.id] || 0);
      var monthly = dueNow ? Math.max(0, o.amount - saved) : (line ? line.amount : 0);
      return {id: b.id, name: b.name, amount: o ? o.amount : amountAt(db, b, date), next: o ? o.date : "", monthly: round(monthly), saved: round(saved), account: acc, accountName: accName(db, acc),
        periods: o ? Math.max(1, periodsUntil(db, p, per, o.date) - (per.opening && o.date >= per.next ? 1 : 0)) : 0, onTrack: !(pl.setAsideShort[b.id] > 0.004) && !(pd.uncovered > 0.004)};
    }).sort(function (a, b) { return (a.next || "9999") < (b.next || "9999") ? -1 : (a.next || "9999") > (b.next || "9999") ? 1 : 0; });
  }

  // ---------- the tax year round-up ----------
  // yearReview(db, p, "YYYY-04-06"): the tax year so far (to the day the data was loaded for), or the whole of it.
  // {from, to, until, in, bills, billsBy: [{id, name, amount, count}], saved, savedPct, spent: [{budget, name, amount}],
  //  lisa: {paidIn, bonus, fees, value, expectedBonus}, goals: [{id, name, start, end, target}],
  //  biggestMonth: {month: "YYYY-MM", name, amount} or null, noSpendDays}
  // in and bills are what the plan counts: pay and other income, your partner's transfers and loan repayments to you;
  // bills, transfers to your partner and loan repayments you make. saved is what went into savings, ISAs and the LISA
  // (planned savings, what's left, top-ups and money paid straight in), less what came back out of them.
  // spent is your share of logged payments by budget. Only days from when tracking started count.
  function yearReview(db, p, tys) {
    var from = taxYearStart(parseDate(tys) || db.today || startOf(db, p)), to = addDays(ymd(+from.slice(0, 4) + 1, 3, 6), -1), st = startOf(db, p);
    var until = db.today && db.today < to ? db.today : to, lo = maxS(from, st), end = addDays(until, 1), live = lo <= until;
    var main = mainOf(db, p), tin = 0, tbill = 0, billsBy = dict(), billList = [];
    var addBill = function (id, name, amt) { var x = billsBy[id]; if (!x) { x = billsBy[id] = {id: id, name: name, amount: 0, count: 0}; billList.push(x); } x.amount += amt; x.count++; tbill += amt; };
    if (live) {
      db.income.forEach(function (i) { if (i.person === p) occurrences(db, i, lo, end).forEach(function (o) { tin += o.amount; }); });
      db.transfers.forEach(function (t) {
        if (t.to !== p && t.from !== p) return;
        occurrences(db, t, maxS(lo, startOf(db, t.from)), end).forEach(function (o) { if (t.to === p) tin += o.amount; else addBill(t.id, (t.name || t.purpose || "Transfer") + " (to " + person(db, t.to).name + ")", o.amount); });
      });
      // (a pooled estimate as its money really went: its real payments, and what's still to go of a month not over)
      db.bills.forEach(function (b) {
        if (b.person !== p) return;
        var on = poolOn(db, b);
        occurrences(db, b, lo, end).forEach(function (o) { if (!on || !pooledOn(db, b, o.sched)) addBill(b.id, b.name, o.amount); });
        if (on) { var po = poolOut(db, b, lo, end); if (po > 0.004) addBill(b.id, b.name, po); }
      });
      db.loans.forEach(function (l) {
        if (l.lender !== p && l.borrower !== p) return;
        loanDue(db, l, lo, end).forEach(function (r) { if (l.lender === p) tin += r.amount; else addBill(l.id, "Pay " + person(db, l.lender).name + " back: " + l.name, r.amount); });
      });
    }
    // Saving actually recorded, including withdrawals; unperformed payday allocations are not assets.
    var saved = live ? recordedSaving(db,p,lo,until) : 0;
    // spending by budget and by calendar month, and the days you spent nothing
    var spentBy = dict(), spentList = [], months = {}, spendDay = {}, byName = dict();
    db.budgets.forEach(function (b) { if (b.person === p) byName[String(b.name).toLowerCase()] = b; });
    if (live) db.transactions.forEach(function (x) {
      if (x.date < lo || x.date > until || isPoolTx(db, x)) return;   // (a pooled bill's real payments are bills)
      if (x.person === p && +x.amount > 0) spendDay[x.date] = true;
      var sh = myShare(db, p, x); if (!sh) return;
      var b = db.byId[x.budget], mine = b && b.person === p ? b : (b && byName[String(b.name).toLowerCase()]) || null, k = mine ? mine.id : b ? b.id : "";
      var g = spentBy[k]; if (!g) { g = spentBy[k] = {budget: k, name: mine ? mine.name : b ? b.name : "Other", amount: 0}; spentList.push(g); }
      g.amount += sh; months[x.date.slice(0, 7)] = (months[x.date.slice(0, 7)] || 0) + sh;
    });
    spentList.forEach(function (g) { g.amount = round(g.amount); });
    spentList = spentList.filter(function (g) { return Math.abs(g.amount) > 0.004; }).sort(function (a, b) { return b.amount - a.amount; });
    var big = null; Object.keys(months).sort().forEach(function (k) { if (!big || months[k] > big.amount + 0.004) big = {month: k, name: MONTHS[+k.slice(5, 7) - 1] + " " + k.slice(0, 4), amount: months[k]}; });
    if (big) big.amount = round(big.amount);
    var noSpend = 0; if (live) for (var d = lo; d <= until; d = addDays(d, 1)) if (!spendDay[d]) noSpend++;
    // the LISA over the year (added up if there's more than one)
    var L = {paidIn: 0, bonus: 0, fees: 0, value: 0, expectedBonus: 0};
    accountsOf(db, p).forEach(function (a) {
      if (a.kind !== "lisa") return;
      var x = lisa(db, a.id, until); L.paidIn += x.paidThisYear; L.bonus += x.bonusReceived; L.fees += x.feesThisYear; L.value += x.balance; L.expectedBonus += x.expectedBonusTotal;
    });
    Object.keys(L).forEach(function (k) { L[k] = round(L[k]); });
    // goals at the start: the day before the tax year, or, when tracking started during it, the balances you started with
    var gStart = lo > st ? addDays(lo, -1) : lo, g0 = dict(); goals(db, p, gStart).forEach(function (g) { g0[g.id] = g.saved; });
    billList.forEach(function (x) { x.amount = round(x.amount); });
    saved = round(saved); tin = round(tin);
    return {from: from, to: to, until: until, "in": tin, bills: round(tbill), billsBy: billList.sort(function (a, b) { return b.amount - a.amount; }),
      saved: saved, savedPct: tin > 0 ? Math.round(saved / tin * 100) : 0, spent: spentList, lisa: L,
      goals: goals(db, p, live ? until : gStart).map(function (g) { return {id: g.id, name: g.name, start: round(g0[g.id] || 0), end: g.saved, target: g.target}; }),
      biggestMonth: big, noSpendDays: noSpend};
  }

  // ---------- money your partner owes you back ----------
  // what your partner owes you for split payments you paid, and for an IOU you paid back over: it isn't counted as coming
  // in, so it can be the very reason you're short before payday. Home and the Sunday email both say so, from this.
  function owedBack(db, p, date) {
    var q = partnerOf(db, p); if (!q) return 0;
    var back = +between(db, p, date).owedToMe || 0;
    loans(db, p, date).forEach(function (l) { if (l.left < -0.004 && l.borrower === p && l.lender === q) back += -l.left; });
    return round(back);
  }

  // ---------- needs you ----------
  // Everything else that wants a decision, as Home's Needs you lists it and the Sunday email lists it too, from one place so
  // the two always say the same. Each item: {kind, text (one plain sentence), bold (the parts Home shows in bold), short
  // (the sentence without its amount, for a row with the amount beside it), amount, item}. The phone and the sheet know
  // different things, so they're passed in:
  //   ctx.money(n), ctx.day(iso): how amounts and dates are written (Easy read writes dates out in full)
  //   ctx.unplaced: how many payments Budgie couldn't place; ctx.loose: bank accounts not matched [{name, balance}]
  //   ctx.sheet: how many things in the Google Sheet to put right; ctx.banked: the bank reads the main account
  //   ctx.pc: the pot check, if worked out already; ctx.demo: Show and tell (no guesses, no bank, no sheet)
  function needsYou(db, p, date, ctx) {
    ctx = ctx || {}; var out = [], mo = ctx.money || money, dy = ctx.day || nice;
    var add = function (kind, text, bold, more) { out.push(Object.assign({kind: kind, text: text, bold: bold || [], short: text}, more || {})); };
    var n = +ctx.unplaced || 0;
    if (n) { var np = n + (n === 1 ? " payment" : " payments"); add("unplaced", np + " Budgie couldn't place", [np], {count: n}); }
    // (the figures Budgie guessed when it was set up: one quiet line; a Lifetime ISA or cash ISA due its monthly look is its
    // own line, by name: it's no guess from setting up)
    var guessed = []; try { guessed = (checks(db, p, date) || []).filter(function (c) { return c && c.text; }); } catch (e) { guessed = []; }
    var monthly = guessed.filter(function (c) { return /^(lisa|isa)-month-/.test(String(c.id)); }), worth = [];
    guessed = guessed.filter(function (c) { return monthly.indexOf(c) < 0; });
    monthly.forEach(function (c) { var nm = accName(db, c.value); if (nm && worth.indexOf(nm) < 0) worth.push(nm); });
    if (guessed.length && !ctx.demo) { var g = guessed.length === 1 ? "One figure" : guessed.length + " figures"; add("guessed", g + " Budgie guessed when it was set up", [g], {count: guessed.length}); }
    if (worth.length && !ctx.demo) add("update", "Time to update what's in " + worth.map(function (nm, i) { return (i ? (i === worth.length - 1 ? " and " : ", ") : "") + nm; }).join(""), worth);
    // (a bill or repayment that was due and hasn't gone: Pots still keeps its money)
    var pc = ctx.pc !== undefined ? ctx.pc : null; if (ctx.pc === undefined) { try { pc = potCheck(db, p, date); } catch (e) { pc = null; } }
    var loanIds = dict(); db.loans.forEach(function (l) { loanIds[l.id] = true; });
    if (pc && !pc.waiting) pc.accounts.forEach(function (r) { r.needs.forEach(function (x) {
      // (a repayment of an IOU isn't listed here: Home's card for that IOU, and the email's Things to do, already say it's
      // due and not in, so it was said twice)
      if (!x.late || loanIds[x.item]) return;
      var tail = " was due " + dy(x.date) + " and " + (ctx.banked ? "your bank hasn't shown it" : "it isn't marked as paid") + ". Still to pay?";
      add("late", x.what + " (" + mo(x.amount) + ")" + tail, [x.what], {short: x.what + tail, amount: x.amount, item: x.item, loan: !!loanIds[x.item]});
    }); });
    // (an account at the bank with money in it that isn't matched to one in Budgie: its money and the moves in and out of it
    // are counted nowhere until it's matched)
    if (!ctx.demo) (ctx.loose || []).forEach(function (x) { var amt = Math.abs(+x.balance || 0); add("loose", x.name + " (" + mo(amt) + ") is at your bank but not in Budgie", [x.name], {short: x.name + " is at your bank but not in Budgie", amount: amt}); });
    // (something in the Google Sheet itself to put right by hand, a row pasted in twice say: the sheet says what each is)
    var ns = +ctx.sheet || 0;
    if (ns && !ctx.demo) add("sheet", "Your Google Sheet has " + (ns === 1 ? "one thing" : ns + " things") + " to put right", ["Your Google Sheet"], {count: ns});
    // (an IOU paid back over, the last standing order at the usual amount say: what's to give back, once)
    loans(db, p, date).forEach(function (l) {
      if (!(l.left < -0.004)) return; var other = person(db, l.lender === p ? l.borrower : l.lender).name || "your partner", amt = round(-l.left);
      var head = l.lender === p ? "Give " + mo(amt) + " back to " + other : other + " gives you " + mo(amt) + " back";
      add("iouBack", head + ": " + l.name + " was paid back " + mo(amt) + " over", [l.lender === p ? mo(amt) : other], {amount: amt, item: l.id});
    });
    return out;
  }

  // ---------- things to check ----------
  // settings rows "check:<id>" hold {t: what to check, a: action, v: what it opens}; "done" once confirmed
  // date (optional, default the day the data was loaded for): adds a monthly reminder to check each Lifetime ISA
  // that hasn't had its value checked in the last 30 days. It isn't stored: a new valuation clears it, and
  // "It's right" (settings check:<id> = done) hides it for that month only, as the id carries the month.
  function checks(db, p, date) {
    var s = db.set[p] || NO_SETTINGS, out = [];
    Object.keys(s).forEach(function (k) {
      if (!/^check:/.test(k) || !s[k] || /^done$/i.test(String(s[k]))) return;
      var c; try { c = JSON.parse(s[k]); } catch (e) { c = {t: String(s[k])}; }
      out.push({id: k.slice(6), key: k, text: c.t || "", action: c.a || "", value: c.v || "", order: +c.o || 50});
    });
    date = date || db.today;
    if (isIso(date)) accountsOf(db, p).forEach(function (a) {
      if (a.kind !== "lisa") return;
      var id = "lisa-month-" + date.slice(0, 7) + "-" + a.id, since = addDays(date, -30);
      if (s["check:" + id] !== undefined && s["check:" + id] !== "") return;   // dismissed (or stored) for this month
      if (db.valuations.some(function (v) { return v.account === a.id && v.date >= since && v.date <= date; })) return;
      out.push({id: id, key: "check:" + id, text: "Check your Lifetime ISA in its app and update its value", action: "potcheck", value: a.id, order: 40});
    });
    // and a Cash ISA the same way (it earns interest Budgie can't see). One that's never been checked is first asked
    // about a month after you started, not on your first day.
    if (isIso(date)) accountsOf(db, p).forEach(function (a) {
      if (a.kind !== "isa") return;
      var id = "isa-month-" + date.slice(0, 7) + "-" + a.id, since = addDays(date, -30);
      if (s["check:" + id] !== undefined && s["check:" + id] !== "") return;
      if (startOf(db, p) > since || db.valuations.some(function (v) { return v.account === a.id && v.date >= since && v.date <= date; })) return;
      out.push({id: id, key: "check:" + id, text: "Check your " + a.name + " and update its value", action: "potcheck", value: a.id, order: 41});
    });
    return out.sort(function (a, b) { return a.order - b.order; });
  }
  function netWorth(db, p, date) {
    var bal = balances(db, date), own = 0, owe = 0, rows = [];
    accountsOf(db, p).forEach(function (a) { var v = round(bal[a.id] || 0); if (a.kind === "credit") { owe += -v; rows.push({name: a.name, amount: v, owe: true}); } else { own += v; rows.push({name: a.name, amount: v}); } });
    db.loans.forEach(function (l) {
      var left = round((+l.amount || 0) - loanPaid(db, l, date)); if (left === 0) return;
      if (left < 0) { if (l.lender === p) { owe -= left; rows.push({name: "Return to " + person(db, l.borrower).name + ": " + l.name, amount: left, owe: true}); } else if (l.borrower === p) { own -= left; rows.push({name: person(db, l.lender).name + " returns: " + l.name, amount: -left}); } return; }
      if (l.lender === p) { own += left; rows.push({name: person(db, l.borrower).name + " owes you: " + l.name, amount: left}); }
      if (l.borrower === p) { owe += left; rows.push({name: "You owe " + person(db, l.lender).name + ": " + l.name, amount: -left, owe: true}); }
    });
    return {own: round(own), owe: round(owe), total: round(own - owe), rows: rows};
  }
  // What each item of a loan has paid off, worked out from what has been paid back so far (nothing is stored, so editing an
  // item or a repayment works it all out again). Items are in order: oldest first (by date, then as they were added). What was
  // paid back, and anything a negative item takes off (something the lender owes back), is used up on the others in that order:
  // paid (all of it), part (some left) or none (not started). A negative item is "credit": it reduces the total, it isn't paid.
  // how: half (the share is half the cost), all (the whole cost) or custom
  function loanItemStates(l, paid) {
    var its = (Array.isArray(l) ? l : l.items || []).map(function (x, i) { return {x: x, i: i}; }).sort(function (a, b) { var d = a.x.date || "9999", e = b.x.date || "9999"; return d < e ? -1 : d > e ? 1 : a.i - b.i; }).map(function (o) { return o.x; }), credit = Math.max(0, +paid || 0);
    its.forEach(function (x) { if ((+x.share || 0) < 0) credit += -(+x.share); });
    return its.map(function (x) {
      var share = round(+x.share || 0), cost = x.cost === "" || x.cost === undefined || x.cost === null ? null : +x.cost, out = {id: x.id, name: String(x.name || ""), date: x.date || "", cost: cost, share: share, originalShare: x.originalShare, note: String(x.note || "")};
      out.how = cost !== null && cost > 0 && share === round(cost / 2) ? "half" : cost !== null && cost > 0 && share === round(cost) ? "all" : "custom";
      if (share < 0) { out.state = "credit"; out.paid = 0; out.left = 0; return out; }
      var use = Math.min(credit, share); credit = round(credit - use);
      out.paid = round(use); out.left = round(share - use);
      out.state = out.left < 0.005 ? "paid" : use > 0.004 ? "part" : "none";
      return out;
    });
  }
  function loans(db, p, date) {
    return db.loans.filter(function (l) { return l.lender === p || l.borrower === p; }).map(function (l) {
      var paid = loanPaid(db, l, date), left = round((+l.amount || 0) - paid);
      var items = loanItemStates(l, paid);
      return {id: l.id, name: l.name, lender: l.lender, borrower: l.borrower, amount: +l.amount || 0, notes: String(l.notes || ""), items: items, paid: paid, left: left, pct: l.amount ? Math.round(paid / l.amount * 100) : 0, plan: loanPlan(db, l).filter(function (r) { return !r.paid; }).map(function (r) { return Object.assign({}, r, {amount: r.left}); })};
    });
  }

  // ---------- partner summary (what the other person sees) ----------
  function summary(db, p, date) {
    var t = today(db, p, date), share = function (k, d) { var v = setting(db, p, "share." + k, d); return v === true || /^(true|yes|on|1)$/i.test(String(v)); };
    var out = {person: p, name: person(db, p).name, nextPay: t.nextPay, period: t.period};
    // "on track" or "over budget" says how the money's going, so it's only there when some of it is shared
    if (share("totals", true) || share("cats", true)) out.status = t.status;
    // saving as the Money tab counts it: money put by for a yearly bill is bills money, not saved
    if (share("totals", true)) { var allowance=dailyAllowances(db,p,date,t);out.accumulated={available:allowance.available,builtUp:allowance.builtUp,daily:allowance.daily,cashLimited:allowance.cashLimited};out.safe = t.safe; out.saved = kinds(t.plan.lines).save;
      // (the bills total leaves out a repayment to someone outside Budgie, as the bill breakdown does: that loan is theirs
      // and yours alone)
      out.bills = kinds(t.plan.lines.filter(function (l) { return !(l.loan && outsider(db, (db.byId[l.id] || {}).lender)); })).bill;
      // (what's left to spend as their own Home heads it: every area's left, Unplanned, the safety net, beside it)
      var lts = 0, unl = 0; t.tiles.forEach(function (x) { if (!/^(daily|weekly|oneoff|remainder)$/.test(x.mode || "daily")) return; var v = Math.max(0, x.left); if (/unplanned/i.test(x.name)) unl += v; else lts += v; });
      out.leftToSpend = round(lts); out.unplannedLeft = round(unl);
      // (what their own Plan says goes into saving on their next payday, and that payday: the same lines, grouped as Plan
      // groups them, so the partner tab never shows a saving figure their own screens don't)
      var pcV = null; try { pcV = potCheck(db, p, date); } catch (e) { pcV = null; }
      if (pcV && pcV.period) { var nxV = pcV.waiting ? pcV.period : nextPeriod(db, p, pcV.period), svV = 0; planFor(db, p, nxV).lines.forEach(function (l) { if (l.amount > 0.004 && !/^(in|bill|spend)$/.test(l.kind)) svV += l.amount; }); out.savingNext = {date: nxV.start, amount: round(svV)}; } }
    if (share("cats", true)) {
      // (as their own Home shows them: when their moves cover payday, what the moves bring over from savings counts)
      var pcS = null; try { pcS = potCheck(db, p, date); } catch (e) { pcS = null; }
      var covS = !!pcS && !pcS.waiting && !(pcS.short > 0.004);
      var tilesS = t.tiles.map(function (x) { var whole = covS && x.planLeft !== undefined && x.notThere > 0.004; return {name: x.name, spent: x.spent, amount: whole && x.mode === "remainder" ? round(x.spent + x.planLeft) : x.amount, left: whole ? x.planLeft : x.left, notThere: whole ? 0 : x.notThere || 0, planLeft: x.planLeft, pct: x.pct, paceMark: x.paceMark, mode: x.mode}; });
      if (share("cats", true)) out.tiles = tilesS;
    }
    // Account observations are only shared with the existing full payment/balance permission.
    // A budget remainder is not evidence of that much money in the bank.
    if (share("payments", false) || share("balance", false)) {
      var main = mainOf(db, p), v = db.valuations.filter(function (x) { return x.account === main && x.date <= date; }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (+b.updated || 0) - (+a.updated || 0); })[0];
      if (v) out.mainBalance = {amount: round(v.amount), date: v.date};
    }
    // (a repayment to someone outside Budgie, Dad say, is that person's and yours alone: it's never one of the bills your
    // partner sees, as the loan itself never is)
    if (share("payments", false) || share("bills", false)) out.billDetails = t.plan.lines.filter(function (l) { return l.kind === "bill" && !l.catchup && !(l.loan && outsider(db, (db.byId[l.id] || {}).lender)); }).map(function (l) { return {name:l.name, amount:l.amount, date:l.date || "", estimate:!!l.pool || !!l.setAside}; });
    // only how far each goal has got: not the balance of each account in it, or its notes
    if (share("goals", true)) out.goals = goals(db, p, date).filter(function (g) { return String((db.byId[g.id] || {}).owners || "").split(/[,\s]+/).length < 2; })
      .map(function (g) { return {id: g.id, name: g.name, kind: g.kind, target: g.target, saved: g.saved, pct: g.pct, due: g.due}; });
    return out;
  }

  // ---------- helpers for display ----------
  // rounded as everything else is (so half of £20.15 shows as the £10.08 that's owed, not £10.07)
  function money(n) { var r = round(n), s = Math.abs(r).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ","); return (r < 0 ? "−£" : "£") + s; }
  var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  function nice(s) { if (!isIso(s)) return ""; return DAYS[dow(s)] + " " + (+s.slice(8, 10)) + " " + MONTHS[+s.slice(5, 7) - 1]; }
  function describe(it) {
    var u = String(it.unit || "month").toLowerCase(), e = +it.every || 1, on = String(it.on || (it.start ? +it.start.slice(8, 10) : "")).toLowerCase();
    var ord = function (n) { n = +n; return n + (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"); };
    var onTxt = /^\d+$/.test(on) ? "on the " + ord(on) : on ? "on the " + on : "";
    if (u === "once") return "Once, " + nice(it.start);
    if (u === "dates") return "On set dates";
    if (u === "day" || u === "days") return (e === 1 ? "Every day" : "Every " + e + " days") + (+it.dailyIncrease > 0 ? ", rising by " + money(it.dailyIncrease) : "");
    if (u === "week" || u === "weeks") return e === 1 ? "Every week" : "Every " + e + " weeks";
    if (u === "year" || u === "years") return "Every year, " + (it.start ? (+it.start.slice(8, 10)) + " " + MONTHS[+it.start.slice(5, 7) - 1] : "");
    return (e === 1 ? "Every month " : e === 3 ? "Every 3 months " : "Every " + e + " months ") + onTxt;
  }

  return {
    VERSION: VERSION, TABLES: TABLES, shareMade: shareMade, dailyAllowances:dailyAllowances, planningRule:planningRule, confirmedLisa:confirmedLisa, purchaseCheck:purchaseCheck, cooldown: cooldown, coolState: coolState, coolSources: coolSources, coolDays: coolDays, coolKeep: coolKeep, financeQuote:financeQuote, goalScenario:goalScenario, reconcile:reconcile,
    load: load, byBalance: byBalance, partsOf: partsOf, working: working, payPending: payPending, payUnseen: payUnseen, occurrences: occurrences, occurrencesAll: occurrencesAll, outgoings: outgoings, scheduleDates: scheduleDates, isWorkingDay: isWorkingDay, bankHolidays: bankHolidays,
    periods: periods, periodAt: periodAt, prevPeriod: prevPeriod, nextPeriod: nextPeriod, planFor: planFor, payday: payday, paydaySteps:paydaySteps, netParts:netParts, partialNetKey:partialNetKey,
    budgetState: budgetState, sameBudget: sameBudget, bankFed: bankFed, balances: balances, flows: flows, todo: todo, between: between, today: today, coming: coming,
    calendar: calendar, pots: pots, monthView: monthView, year: year, kindOf: kindOf, newMoney: newMoney, kinds: kinds,
    bankSees: bankSees, savingFlexible: savingFlexible, recordedSaving: recordedSaving, dataAudit: dataAudit, goalForecast: goalForecast, savingFlexible: savingFlexible, recordedSaving: recordedSaving, dataAudit: dataAudit, goalForecast: goalForecast, goalFlow: goalFlow, goalProgress: goalProgress, goalDirect: goalDirect, directItems: directItems, spareRules: spareRules, potCheck: potCheck, spentOn: spentOn, spareMoney: spareMoney,
    spendWeek: spendWeek, noSpend: noSpend, savingRates: savingRates, forecast: forecast, fastAreas: fastAreas, typicalPayment: typicalPayment, lentFor: lentFor, goals: goals, lisa: lisa, needsYou: needsYou, owedBack: owedBack, checks: checks, netWorth: netWorth, loans: loans,
    itemStates: loanItemStates, loanPaid: loanPaid, yearly: yearly, yearReview: yearReview, taxYearStart: taxYearStart,
    summary: summary, shareOf: shareOf, myShare: myShare, owedAt: owedAt, amountAt: amountAt, setting: setting, partnerOf: partnerOf, mainOf: mainOf, fallbackOf: fallbackOf,
    accountsOf: accountsOf, accName: accName, outsider: outsider, holdOf: holdOf, holdDays: holdDays, ticked: ticked, person: person, startOf: startOf, bankFrom: bankFrom, moveDate: moveDate, budgetsOf: budgetsOf, budgetsIn: budgetsOf, reimbursements: reimbursements, startBalances: startBalances,
    poolDate: poolDate, poolSegs: poolSegs, poolChange: poolChange, poolStart: poolStart, poolNext: poolNext, poolLate: poolLate, poolMonth: poolMonth, poolMonths: poolMonths, poolMonthAt: poolMonthAt, pooledOn: pooledOn, poolOn: poolOn, poolCounts: poolCounts, poolOffer: poolOffer, poolRecord: poolRecord, poolToFreeze: poolToFreeze, pools: pools, isPoolTx: isPoolTx, sharesAt: sharesAt, dayRange: dayRange,
    money: money, nice: nice, describe: describe, addDays: addDays, diff: diff, parseDate: parseDate, isIso: isIso, round: round
  };
});
