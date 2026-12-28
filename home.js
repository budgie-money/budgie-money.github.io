/* Home: what the two of you keep asking about, in one place.
   - Payday moves as few as they can be (every pot settles with Main once), done with one tap
   - What's owed between you: shares, IOUs and settling up, and a way to put right what a payment between you was for
   - Savings now and the year ahead, pay month by pay month
   - Questions for Claude, kept with their answers
   Everything is worked out by the engine from the same rules as the rest of Budgie. */
(function () {
  "use strict";
  window.BudgieHome = {
    install: function (A) {
      var B = A.B, S = A.S, V = A.SCREENS, ACT = A.ACT, E = A.esc, M = A.M, db = A.db, me = A.me, now = A.today, card = A.card, go = A.go, render = A.render;
      if (!B.todo || !B.planFor || !B.periodAt) return;
      var btn = function (label, a, v, cls) { return '<button type="button" class="btn ' + (cls || "") + '" data-a="' + a + '"' + (v !== undefined ? ' data-v="' + E(v) + '"' : "") + ">" + E(label) + "</button>"; };
      var row = function (what, why, right, cls) { return '<div class="li' + (cls ? " " + cls : "") + '"><span class="grow"><span class="what">' + what + "</span>" + (why ? '<span class="why">' + why + "</span>" : "") + "</span>" + (right || "") + "</div>"; };
      var css = document.createElement("style");
      css.textContent = ".h-moves{margin:4px 0 0;padding:0;list-style:none;counter-reset:hm}.h-moves li{counter-increment:hm;display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:8px;align-items:baseline;padding:10px 0;border-bottom:1px solid var(--line2)}.h-moves li:last-child{border-bottom:0}.h-moves li::before{content:counter(hm);font-weight:800;color:var(--muted)}.h-moves .num{font-weight:800}.h-moves span{min-width:0;overflow-wrap:anywhere}" +
        ".h-note{font-size:13px;color:var(--muted);margin:8px 0 0;line-height:1.5}.h-ok{display:flex;gap:10px;align-items:center}.h-ok b{font-size:17px}" +
        ".h-bars{display:grid;grid-template-columns:repeat(13,minmax(0,1fr));gap:4px;align-items:end;height:110px;margin:14px 0 4px}.h-bars i{display:block;background:var(--k-save,var(--accent));border-radius:4px 4px 0 0;min-height:2px}.h-bars i.now{opacity:.55}.h-bars i.neg{background:var(--bad,#b3261e)}.h-axis{display:grid;grid-template-columns:repeat(13,minmax(0,1fr));gap:4px;font-size:10px;color:var(--muted);text-align:center}" +
        // (Easy read: no shortened month names under the bars; each pay month is written in full in the list below)
        "body.easy .h-axis{display:none}" +
        ".h-ask textarea{width:100%;min-height:96px;font:inherit;padding:12px;border-radius:12px;border:1px solid var(--line);background:var(--bg2,transparent);color:inherit;box-sizing:border-box}.h-reply{white-space:pre-wrap;border-left:3px solid var(--accent);padding-left:10px;margin-top:6px}";
      document.head.appendChild(css);
      var fmtDate = function (iso) { return B.nice(iso); };
      var easy = function () { return document.body.classList.contains("easy"); };
      var MONTHS_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
      // (with the year when it isn't this year's)
      var fmtDateY = function (iso) { return B.nice(iso) + (String(iso).slice(0, 4) !== String(now()).slice(0, 4) ? " " + String(iso).slice(0, 4) : ""); };

      // ---------- payday moves, as few as they can be ----------
      // Each To do move is between two of your accounts. Added up, every account ends up giving or getting one amount.
      // Pots can't pay each other directly (Monzo and Starling go through the main account), so each pot that changes
      // settles with Main once: what it gets comes from Main, what it gives goes to Main. Money into Main comes first.
      function fewest(items, d, p) {
        var main = B.mainOf(d, p), net = {}, order = [];
        items.forEach(function (it) {
          (it.keys && it.keys.length ? it.keys : [{from: it.from, to: it.to, amount: it.amount}]).forEach(function (k) {
            var f = k.from || it.from, t = k.to || it.to, a = +k.amount || 0;
            [[f, -a], [t, a]].forEach(function (x) { if (net[x[0]] === undefined) { net[x[0]] = 0; order.push(x[0]); } net[x[0]] += x[1]; });
          });
        });
        var toMain = [], fromMain = [];
        order.forEach(function (acc) {
          if (acc === main) return;
          var v = B.round(net[acc]);
          if (v < -0.004) toMain.push({from: acc, to: main, amount: -v});
          else if (v > 0.004) fromMain.push({from: main, to: acc, amount: v});
        });
        fromMain.sort(function (a, b) { return b.amount - a.amount; });
        return toMain.concat(fromMain);
      }
      function moveItems(d, p, date) {
        return B.todo(d, p, date).filter(function (it) { return it.type === "move" && it.amount > 0.004; });
      }
      function movesCard(d, p, date) {
        var items = moveItems(d, p, date), ready = items.filter(function (it) { return !it.waiting; }), waiting = items.length && !ready.length;
        if (!items.length) return "";
        var list = fewest(waiting ? items : ready, d, p), main = B.mainOf(d, p), bal = B.balances(d, date);
        var after = B.round((bal[main] || 0) + list.reduce(function (n, m) { return n + (m.to === main ? m.amount : m.from === main ? -m.amount : 0); }, 0));
        S.ui.hMoves = {items: waiting ? [] : ready, list: list};
        var title = waiting ? "Moves for payday" : list.length === 1 ? "One move to make" : list.length + " moves to make";
        var html = '<div class="row"><h2>' + E(title) + '</h2><span class="tiny muted">' + E(items.length + (items.length === 1 ? " item in To do" : " items in To do")) + "</span></div>";
        html += '<ol class="h-moves">' + list.map(function (m) { return "<li><span>" + E(B.accName(d, m.from)) + " → " + E(B.accName(d, m.to)) + '</span><span class="num">' + M(m.amount) + "</span></li>"; }).join("") + "</ol>";
        html += '<p class="h-note">' + (easy() ? (waiting ? "Ready for when your pay comes." : "Do these in order. After them, " + E(B.accName(d, main)) + " has " + M(after) + ".")
          : waiting ? "Ready for when your pay arrives. Every pot settles with " + E(B.accName(d, main)) + " once, so this is as few moves as there can be."
          : "Top to bottom. Every pot settles with " + E(B.accName(d, main)) + " once, so this is as few moves as there can be. " + E(B.accName(d, main)) + " keeps " + M(after) + ".") + "</p>";
        if (after < -0.004 && !waiting) html += '<p class="h-note" style="color:var(--bad)">' + E(B.accName(d, main)) + " would be " + M(-after) + " short. Check Payday before moving anything.</p>";
        // (opened after a while: what's kept on the phone may be out of date, so the moves wait for the first sync)
        if (!S.prefs.demo && S.cfg && !S.lastSync && !S.lastError) return '<section id="h-moves">' + card(html.replace(/<p class="h-note"[\s\S]*$/, "") + '<p class="h-note">Checking for new payments first…</p>') + "</section>";
        html += '<div class="two fit" style="margin-top:12px">' + (waiting ? btn("See Payday", "go", "payday", "ghost") : btn("I've done these", "hMovesDone", undefined, "") + btn(S.ui.hEach ? "Hide each item" : "Each item", "hShowEach", undefined, "ghost")) + "</div>";
        return '<section id="h-moves">' + card(html) + "</section>";
      }
      ACT.hShowEach = function () { S.ui.hEach = !S.ui.hEach; S.ui.cAll = S.ui.hEach; render(); };
      ACT.hMovesDone = function () {
        var m = S.ui.hMoves; if (!m || !m.items.length) return;
        var d = db();
        A.openSheet("<h2>" + (m.list.length === 1 ? "Done this move?" : "Done all " + m.list.length + " moves?") + '</h2><p class="small muted">Budgie ticks off everything in To do these moves cover, so its lists match what you did. Your bank shows the moves at its next read.</p><ol class="h-moves">' +
          m.list.map(function (x) { return "<li><span>" + E(B.accName(d, x.from)) + " → " + E(B.accName(d, x.to)) + '</span><span class="num">' + M(x.amount) + "</span></li>"; }).join("") +
          '</ol><div class="two fit" style="margin-top:12px">' + btn("Not yet", "sheetclose", undefined, "ghost") + btn("Yes, all done", "hMovesYes", undefined, "") + "</div>");
      };
      ACT.hMovesYes = function () {
        var m = S.ui.hMoves; A.closeSheet(); if (!m || !m.items.length) return;
        var date = now(), batch = A.newId("batch"), ids = [];
        m.items.forEach(function (it) {
          (it.keys && it.keys.length ? it.keys : [{key: it.key, amount: it.amount, from: it.from, to: it.to}]).forEach(function (k) {
            ids.push(A.put("moves", {id: A.newId("mv"), date: date, person: me(), from: k.from || it.from, to: k.to || it.to, amount: k.amount, key: k.key, batch: batch, note: "Done as part of the combined payday moves"}, true).id);
          });
        });
        A.toast("All ticked off", {t: "moves", ids: ids});
        render();
      };

      // ---------- between the two of you ----------
      function partnerName(q) { var n = (A.person(q) || {}).name || q; return String(n).split(" ")[0]; }
      function loansBetween(d, p, date) {
        var q = A.partner(); if (!q || !B.loans) return [];
        return B.loans(d, p, date).filter(function (l) { return ((l.lender === p && l.borrower === q) || (l.lender === q && l.borrower === p)) && l.left > 0.004; });
      }
      function nextDue(l) { return (l.plan || []).filter(function (r) { return !r.paid && r.amount > 0.004; })[0]; }
      function sharesNow(d, p, date) {
        var q = A.partner(); if (!q) return [];
        return d.transfers.filter(function (t) { return (t.from === p && t.to === q) || (t.from === q && t.to === p); }).map(function (t) {
          var occ = B.occurrences(d, t, B.addDays(date, -20), B.addDays(date, 45)), last = occ.filter(function (o) { return o.paid; }).pop(), next = occ.filter(function (o) { return !o.paid && o.date >= B.addDays(date, -20); })[0];
          return {t: t, last: last, next: next};
        });
      }
      function betweenCard(d, p, date) {
        var q = A.partner(); if (!q || !B.between) return "";
        var qn = partnerName(q), bt = B.between(d, p, date), html = '<div class="row"><h2>You and ' + E(qn) + "</h2></div>", rows = "";
        rows += bt.owedToMe > 0.004 ? row(E(qn) + " owes you " + M(bt.owedToMe), "For shared bills and payments", "") : bt.iOwe > 0.004 ? row("You owe " + E(qn) + " " + M(bt.iOwe), "For shared bills and payments", "") : row("All square", "On shared bills and payments", "");
        loansBetween(d, p, date).forEach(function (l) {
          var due = nextDue(l), mine = l.borrower === p;
          rows += row(E(l.name || "IOU") + ": " + M(l.left) + " left", due ? (mine ? "You pay " : E(qn) + " pays ") + M(due.amount) + " on " + E(fmtDate(due.date)) : "Nothing due", "");
        });
        sharesNow(d, p, date).forEach(function (s) {
          var mine = s.t.from === p, who = mine ? "You pay" : E(qn) + " pays";
          rows += row(E(s.t.name || "Regular payment") + " " + M(s.t.amount), (s.last ? "Paid for " + E(fmtDate(s.last.orig || s.last.date)) + ". " : "") + (s.next ? (s.next.date < date ? (mine ? "Not paid yet: it was due " : "Not seen yet: it was due ") + E(fmtDate(s.next.date)) : who + " the next on " + E(fmtDate(s.next.date))) : ""), "");
        });
        html += '<div class="list">' + rows + "</div>";
        var recent = (d.settlements || []).filter(function (s) { return !s.deleted && ((s.from === p && s.to === q) || (s.from === q && s.to === p)) && s.date >= B.addDays(date, -75); });
        html += '<div class="two fit" style="margin-top:10px">' + btn("See everything", "tab", "partner", "ghost") + (recent.length && !S.prefs.demo ? btn("Fix a payment", "hFix", undefined, "ghost") : "") + "</div>";
        return '<section id="h-between">' + card(html) + "</section>";
      }
      function forLabel(d, s) {
        var k = String(s.key || "");
        if (s.loan) return "Paying back: " + ((d.byId[s.loan] || {}).name || "an IOU");
        if (/^share:/.test(k)) { var t = d.byId[k.slice(6).split("@")[0]]; return "Part of " + ((t && t.name) || "a regular payment"); }
        if (/^split:/.test(k)) return "Their part of something you shared";
        return "Settling up";
      }
      ACT.hFix = function () {
        var d = db(), p = me(), q = A.partner(), date = now();
        var recent = (d.settlements || []).filter(function (s) { return !s.deleted && ((s.from === p && s.to === q) || (s.from === q && s.to === p)) && s.date >= B.addDays(date, -75); })
          .sort(function (a, b) { return a.date < b.date ? 1 : -1; });
        A.openSheet('<h2>Which payment?</h2><p class="small muted">Payments between you two. Pick one to say what it was really for.</p><div class="list">' + recent.map(function (s) {
          return A.li((s.from === p ? "You paid " + E(partnerName(q)) : E(partnerName(q)) + " paid you") + " " + M(s.amount), E(fmtDate(s.date)) + " · " + E(forLabel(d, s)), "", "hFixOne", s.id);
        }).join("") + "</div>" + '<div class="two fit" style="margin-top:12px">' + btn("Close", "sheetclose", undefined, "ghost") + "</div>");
      };
      ACT.hFixOne = function (id) {
        var d = db(), p = me(), s = (d.settlements || []).filter(function (x) { return x.id === id; })[0]; if (!s) return;
        var payer = s.from, payee = s.to, payerName = payer === p ? "you" : partnerName(payer), payeeName = payee === p ? "you" : partnerName(payee);
        var opts = [];
        if (d.transfers.some(function (t) { return t.from === payer && t.to === payee; })) opts.push(["shares", "", "Regular payments", "Like the rent and bills shares (one, or two together)"]);
        (B.loans ? B.loans(d, p, now()) : []).filter(function (l) { return l.lender === payee && l.borrower === payer && (l.left > 0.004 || s.loan === l.id); }).forEach(function (l) { opts.push(["loan", l.id, "Paying back " + (l.name || "an IOU"), M(B.round(l.left + (s.loan === l.id ? +s.amount : 0))) + " left on it, without this payment"]); });
        var shops = d.transactions.filter(function (x) { return !x.deleted && x.person === payee && (x.budget || x.bill) && +x.amount > +s.amount + 0.004 && Math.abs(B.diff(x.date, s.date)) <= 10; })
          .sort(function (a, b) { return Math.abs(B.diff(a.date, s.date)) - Math.abs(B.diff(b.date, s.date)); }).slice(0, 6);
        shops.forEach(function (x) { opts.push(["shop", x.id, "Their part of " + (x.note || "a payment") + " (" + M(x.amount) + ")", "Paid by " + payeeName + " on " + fmtDate(x.date)]); });
        opts.push(["other", "", "Just settling up", "Not for anything in Budgie"]);
        S.ui.hFix = {id: id};
        A.openSheet("<h2>What was " + M(s.amount) + " for?</h2><p class=\"small muted\">From " + E(payerName) + " to " + E(payeeName) + " on " + E(fmtDate(s.date)) + ". Budgie has it as: " + E(forLabel(d, s)) + '.</p><div class="list">' +
          opts.map(function (o) { return A.li(E(o[2]), E(o[3]), "", "hFixAs", o[0] + "|" + o[1]); }).join("") + "</div>" + '<div class="two fit" style="margin-top:12px">' + btn("Back", "hFix", undefined, "ghost") + "</div>");
      };
      ACT.hFixAs = function (v) {
        var f = S.ui.hFix; if (!f) return;
        var parts = String(v).split("|"), as = parts[0], extra = {id: f.id, as: as};
        if (as === "loan") extra.loan = parts[1]; if (as === "shop") extra.tx = parts[1];
        A.closeSheet(); A.toast("Putting it right…");
        A.bankCall("settle.retag", extra).then(function () { A.toast("Put right"); return A.sync(false); }, function (e) { A.toast(e && e.message ? e.message : "That didn't work"); });
      };

      // ---------- food for the two of you ----------
      // What's left for food, yours and your partner's (when they share their budgets), and what that is a week until
      // each of your paydays: the "how much have we got for food this week" question.
      function foodCard(d, p, date) {
        var t = B.today(d, p, date), mine = (t.tiles || []).filter(function (x) { return /food|grocer/i.test(x.name); });
        if (!mine.length) return "";
        // (with less than a week to go, a week's worth is all of it)
        var perWeek = function (left, next) { var days = Math.max(1, B.diff(date, next)), l = Math.max(0, left); total += l; if (days > 7) soon = false; return Math.min(l, l / days * 7); };
        var rows = "", week = 0, total = 0, both = false, soon = true;
        var weekLine = function (w, next, left) {
          var days = B.diff(date, next), to = E(fmtDate(B.addDays(next, -1)));
          if (days <= 0) return "Payday today"; if (days === 1) return "Payday tomorrow"; if (left < 0) return "Until " + to;
          return days <= 7 ? "To last until " + to : "About " + M(w) + " a week until " + to;
        };
        var leftLabel = function (who, left) { return who + ": " + (left < 0 ? M(-left) + " over" : M(left) + " left"); };
        mine.forEach(function (x) { var w = perWeek(x.left, t.nextPay); week += w; rows += row(leftLabel("You", x.left), weekLine(w, t.nextPay, x.left), ""); });
        // (Show and tell has the whole made-up household, so the partner's food is worked out the same way)
        var q = A.partner(), sm = S.prefs.demo && q ? B.today(d, q, date) : S.data && S.data.summary, theirs = sm && sm.tiles ? sm.tiles.filter(function (x) { return /food|grocer/i.test(x.name); }) : [];
        if (q && theirs.length && sm.nextPay && sm.nextPay > date) theirs.forEach(function (x) { both = true; var w = perWeek(x.left, sm.nextPay); week += w; rows += row(leftLabel(E(partnerName(q)), x.left), weekLine(w, sm.nextPay, x.left), ""); });
        return '<section id="h-food">' + card('<div class="row"><h2>Food</h2>' + (both ? '<span class="tiny muted">' + (soon ? M(total) + " left together" : M(week) + " this week together") + "</span>" : "") + '</div><div class="list">' + rows + "</div>") + "</section>";
      }

      // ---------- savings and the year ahead ----------
      var SAVE_KINDS = /^(saving|isa)$/;
      function savingsNow(d, p, date) {
        var bal = B.balances(d, date), out = {savings: 0, lisa: 0, names: []};
        d.accounts.forEach(function (a) {
          if (a.owner !== p || a.deleted) return;
          if (/lisa/.test(String(a.kind))) out.lisa += bal[a.id] || 0;
          else if (SAVE_KINDS.test(String(a.kind))) { out.savings += bal[a.id] || 0; if ((bal[a.id] || 0) > 0.004) out.names.push(a.name); }
        });
        out.savings = B.round(out.savings); out.lisa = B.round(out.lisa);
        return out;
      }
      var aheadMemo = {at: null, p: null, v: null}, aheadSoon = null;
      function aheadStamp(date) { return String(S.lastSync || "") + "|" + date + "|" + (S.data && S.data.queue ? S.data.queue.length : 0) + "|" + (S.data && S.data.since || ""); }
      // (Home doesn't wait for 13 pay months to be worked out: it shows what it has, works the rest out just after, and
      // draws again)
      function aheadLater(d, p, date) {
        if (aheadMemo.at === aheadStamp(date) && aheadMemo.p === p) return aheadMemo.v;
        if (!aheadSoon) aheadSoon = setTimeout(function () { aheadSoon = null; try { ahead(db(), me(), now()); render(true); } catch (e) { console.error(e); } }, 30);
        return null;
      }
      function ahead(d, p, date) {
        var stamp = aheadStamp(date);
        if (aheadMemo.at === stamp && aheadMemo.p === p) return aheadMemo.v;
        var per = B.periodAt(d, p, date), rows = [];
        for (var i = 0; i < 13 && per; i++) {
          var pl;
          try { pl = B.planFor(d, p, per); } catch (e) { break; }
          var tot = {in: 0, bill: 0, spend: 0, save: 0}, rem = null, carry = 0;
          // (what's already there from last month, carried over in a pot or left in Main, is said on its own, so the line
          // adds up to what's left)
          // (raw kinds: what's left over is its own figure, so the line that gets it (a Cash ISA, or fun money) isn't counted
          // again as planned saving or spending; whether it's saved or spent is said with it)
          pl.lines.forEach(function (l) { var k = l.kind; if (l.remainder) { rem = l; return; } if (l.id === "already" || l.id === "leftover") { if (k === "in") carry += +l.amount || 0; return; } if (tot[k] !== undefined) tot[k] += +l.amount || 0; });
          rows.push({start: per.start, next: per.next, left: B.round(pl.remainder), short: B.round(pl.shortfall || 0), in: B.round(tot.in), carry: B.round(carry), bill: B.round(tot.bill), spend: B.round(tot.spend), save: B.round(tot.save), current: i === 0,
            spent: !!(rem && rem.kind === "spend"), to: rem ? String(rem.name || "").replace(/ \(what's left\)/, "") : ""});
          per = B.nextPeriod ? B.nextPeriod(d, p, per) : B.periodAt(d, p, per.next);
        }
        aheadMemo = {at: stamp, p: p, v: rows};
        return rows;
      }
      function savingsCard(d, p, date) {
        var sv = savingsNow(d, p, date), rows = aheadLater(d, p, date) || [], cur = rows[0], year = rows.slice(1, 13).reduce(function (n, r) { return n + r.left; }, 0);
        var html = '<div class="row"><h2>Savings</h2></div><div class="list">' + row("In savings now", sv.names.length ? E(sv.names.join(", ")) : "", A.num(M(sv.savings))) +
          (sv.lisa > 0.004 ? row("Lifetime ISA", "", A.num(M(sv.lisa))) : "") +
          (cur ? row(cur.left >= 0 ? (cur.spent ? "Left over for " + E(cur.to) + " this pay month" : "Left to save this pay month") : "Short this pay month", "By " + E(fmtDate(B.addDays(cur.next, -1))), A.num(M(Math.abs(cur.left)), cur.left < 0 ? "bad" : "")) : "") +
          (rows.length > 1 ? row("The next 12 pay months", (cur && cur.spent ? "Left over for " + E(cur.to) : "Left to save") + " after bills, budgets and saving", A.num(M(year))) : "") + "</div>";
        html += '<div class="two fit" style="margin-top:10px">' + btn("Year ahead", "go", "ahead", "ghost") + "</div>";
        return '<section id="h-savings">' + card(html) + "</section>";
      }
      A.TITLES.ahead = function () { return ["Year ahead", "Pay month by pay month"]; };
      V.ahead = function () {
        var d = db(), p = me(), date = now(), rows = ahead(d, p, date), sv = savingsNow(d, p, date);
        if (!rows.length) return card("<h2>Year ahead</h2><p class=\"muted\">Set up your pay first, and the year ahead fills itself in.</p>");
        var year = rows.slice(1, 13).reduce(function (n, r) { return n + r.left; }, 0), max = Math.max.apply(null, rows.map(function (r) { return Math.abs(r.left); }).concat([1]));
        var total = B.round(sv.savings + Math.max(0, rows[0].left) + year);
        // (what's left over goes to a spending budget for some (fun money): that isn't saving, and it isn't added to savings)
        var spent = rows[0].spent, to = rows[0].to;
        var html = card('<div class="small muted">The next 12 pay months</div><div class="big" style="font:800 34px/1.2 var(--head)">' + M(year) + '</div><p class="small muted">' + (spent ? "Left over for " + E(to) + " after every bill, budget and planned saving.</p>" : 'Left to save after every bill, budget and planned saving. With what\'s in savings now, about ' + M(total) + " by " + E(fmtDateY(rows[Math.min(12, rows.length - 1)].next)) + ".</p>") +
          '<div class="h-bars" aria-hidden="true">' + rows.map(function (r) { return '<i class="' + (r.current ? "now" : "") + (r.left < 0 ? " neg" : "") + '" style="height:' + Math.max(2, Math.round(Math.abs(r.left) / max * 100)) + '%"></i>'; }).join("") + "</div>" +
          // (thirteen months is too many to write out under the bars, so Easy read says where they start and end)
          (easy() ? '<p class="small muted" style="margin:2px 0 0">From ' + E(MONTHS_FULL[+rows[0].start.slice(5, 7) - 1] + " " + rows[0].start.slice(0, 4)) + " to " + E(MONTHS_FULL[+rows[rows.length - 1].start.slice(5, 7) - 1] + " " + rows[rows.length - 1].start.slice(0, 4)) + "</p>" :
          '<div class="h-axis" aria-hidden="true">' + rows.map(function (r) { return "<span>" + E(B.nice(r.start).split(" ").slice(-1)[0]) + "</span>"; }).join("") + "</div>"));
        html += card("<h2>Pay month by pay month</h2>" + '<div class="list">' + rows.map(function (r) {
          // (Easy read keeps to one number a month, what's left over: five figures on one line was a wall of numbers)
          return row(E((r.current ? "This pay month · " : "") + fmtDateY(r.start)), easy() ? "" : "In " + M(r.in) + (r.carry > 0.004 ? " · from last month " + M(r.carry) : "") + " · bills " + M(r.bill) + " · budgets " + M(r.spend) + " · saving " + M(r.save), A.num(M(r.left), r.left < 0 ? "bad" : "good"));
        }).join("") + '</div><p class="h-note">' + (spent ? "Left over is what\'s spare once everything is paid and put by. It goes to " + E(to) + "." : "Left to save is what\'s over once everything is paid and put by.") + " Change a budget or a bill and this changes with it.</p>");
        return html;
      };

      // ---------- questions for Claude ----------
      function answered() {
        var seen = +A.getSetting("ask.seen", 0) || 0;
        return (db().challenges || []).filter(function (c) { return c.person === me() && !c.deleted && c.status === "done" && c.reply && (+c.updated || 0) > seen; })
          .sort(function (a, b) { return (+b.updated || 0) - (+a.updated || 0); });
      }
      ACT.hAskSeen = function () { var a = answered(); if (a.length) A.setting("ask.seen", String(+a[0].updated || Date.now())); render(); };
      function asks() { return (db().challenges || []).filter(function (c) { return c.person === me() && !c.deleted && (c.key === "ask" || c.reply || c.status !== "done"); }).sort(function (a, b) { return String(a.date) < String(b.date) ? 1 : -1; }); }
      function askCard() {
        var open = asks().filter(function (c) { return c.status !== "done"; }).length, fresh = answered(), html = '<div class="row"><h2>Ask Claude</h2></div>';
        if (fresh.length) {
          var c = fresh[0];
          html += '<div class="list"><div class="li" style="display:block"><span class="what">' + E(c.key === "ask" ? c.note : "About a move of " + M(c.amount) + ": " + (c.note || "")) + '</span><div class="h-reply small">' + E(c.reply) + "</div></div></div>" +
            (fresh.length > 1 ? '<p class="h-note">' + (fresh.length - 1) + " more answered.</p>" : "") +
            '<div class="two fit" style="margin-top:10px">' + btn("Got it", "hAskSeen", undefined, "") + btn("See all", "go", "ask", "ghost") + "</div>";
        } else html += '<p class="small muted">' + (easy() ? "Ask a question or ask for a change. Claude will answer here." : "A question, or something Budgie should do differently. Claude reads these and answers here.") + (open ? " " + open + " waiting." : "") + "</p>" +
          '<div class="two fit" style="margin-top:10px">' + btn("Ask a question", "go", "ask", "ghost") + "</div>";
        return '<section id="h-ask">' + card(html) + "</section>";
      }
      A.TITLES.ask = function () { return ["Ask Claude", "Questions and requests"]; };
      V.ask = function () {
        var list = asks();
        var html = card('<div class="h-ask"><label class="f" for="hAskText">What would you like to ask or change?</label><textarea id="hAskText" placeholder="For example: can I afford a £40 meal on Saturday?"></textarea></div>' +
          '<div class="two fit" style="margin-top:10px">' + btn("Send", "hAsk", undefined, "") + "</div>");
        html += list.length ? card("<h2>Your questions</h2>" + '<div class="list">' + list.map(function (c) {
          return '<div class="li" style="display:block"><span class="what">' + E(c.key === "ask" ? c.note : "About a move of " + M(c.amount) + ": " + (c.note || "")) + '</span><span class="why">' + E(fmtDate(c.date)) + " · " + (c.status === "done" ? "Answered" : "Waiting for Claude") + "</span>" + (c.reply ? '<div class="h-reply small">' + E(c.reply) + "</div>" : "") + "</div>";
        }).join("") + "</div>") : "";
        return html;
      };
      ACT.hAsk = function () {
        var el = document.getElementById("hAskText"), text = el ? String(el.value || "").trim() : "";
        if (!text) { A.toast("Write your question first"); return; }
        A.put("challenges", {id: A.newId("ask"), person: me(), date: now(), key: "ask", amount: 0, from: "", to: "", working: "", note: text.slice(0, 2000), status: "open", reply: ""});
        A.toast("Sent. Claude will answer here.");
      };

      // ---------- pay that came early ----------
      // Pay that lands days before payday (before Christmas, say) isn't the pay Budgie expects yet, so it shows as money in
      // and the pay month stays as it was. Pay-sized money into the account pay goes to, up to 12 days before payday:
      // Budgie asks, and if it's the pay, the pay month starts that day.
      function earlyPay(d, p, date) {
        var main = B.mainOf(d, p), hit = null;
        d.income.forEach(function (i) {
          if (hit || i.person !== p || !i.isPay || i.deleted) return;
          B.occurrences(d, i, B.addDays(date, -12), B.addDays(date, 13)).forEach(function (o) {
            if (hit || o.paid || o.date <= date) return;
            if ((d.byItem && d.byItem.exceptions && (d.byItem.exceptions[i.id] || []).some(function (x) { return x.date === o.orig && !x.deleted && (/paid/i.test(String(x.action || "")) || /-early-/.test(String(x.id))); }))) return;
            var acc = i.account || main;
            d.transactions.forEach(function (x) {
              if (hit || x.deleted || x.person !== p || !(+x.amount < 0) || x.budget || (x.account || main) !== acc) return;
              if (x.date > date || x.date < B.addDays(o.date, -12) || x.date >= o.date) return;
              if (Math.abs(-x.amount - o.amount) > o.amount * 0.15) return;
              if (A.getSetting("earlypay.no." + x.id, "")) return;
              hit = {i: i, o: o, x: x};
            });
          });
        });
        return hit;
      }
      window.BudgieHome.earlyPayCard = function (d, p, date) { return earlyPayCard(d, p, date); };
      window.BudgieHome.askCard = function () { return askCard(); };
      function earlyPayCard(d, p, date) {
        var e = earlyPay(d, p, date); if (!e) return "";
        S.ui.hEarly = {inc: e.i.id, orig: e.o.orig, tx: e.x.id, amount: B.round(-e.x.amount), date: e.x.date, planned: e.o.amount};
        return '<section id="h-early">' + card("<h2>Has your pay come early?</h2><p>" + M(-e.x.amount) + " came in on " + E(fmtDate(e.x.date)) + ". Your " + E(/^(pay|salary|wages?)$/i.test(e.i.name || "pay") ? String(e.i.name || "pay").toLowerCase() : e.i.name) + " was due " + E(fmtDate(e.o.date)) + ".</p>" +
          '<p class="h-note">If it\'s your pay, this pay month starts on ' + E(fmtDate(e.x.date)) + " and has to last until your next pay.</p>" +
          '<div class="two fit" style="margin-top:12px">' + btn("Yes, it's my pay", "hEarlyYes", undefined, "") + btn("No", "hEarlyNo", undefined, "ghost") + "</div>") + "</section>";
      }
      ACT.hEarlyNo = function () { var e = S.ui.hEarly; if (!e) return; A.setting("earlypay.no." + e.tx, "1"); render(); };
      ACT.hEarlyYes = function () {
        var e = S.ui.hEarly; if (!e) return; var p = me(), base = "x-" + e.inc + "-" + e.orig;
        A.put("exceptions", {id: base + "-early-" + p, item: e.inc, date: e.orig, action: "move", newDate: e.date, amount: "", note: "Pay came early"}, true);
        if (Math.abs(e.amount - e.planned) > 0.004) A.put("exceptions", {id: base + "-bank-" + p, item: e.inc, date: e.orig, action: "amount", amount: e.amount, note: "The pay that came"}, true);
        A.put("exceptions", {id: base + "-paid-" + p, item: e.inc, date: e.orig, action: "paid", amount: "", note: "Came on " + B.nice(e.date)}, true);
        A.del("transactions", e.tx, true);
        A.toast("Your pay month now starts " + B.nice(e.date));
        render();
      };

      // ---------- Easy read: days and months in full ----------
      // ("Thu 24 Dec" reads as "Thursday 24 December": no shortened words)
      var DAYS = {Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday"};
      var MONTHS = {Jan: "January", Feb: "February", Mar: "March", Apr: "April", May: "May", Jun: "June", Jul: "July", Aug: "August", Sep: "September", Oct: "October", Nov: "November", Dec: "December"};
      var dateRe = /\b(?:(Mon|Tue|Wed|Thu|Fri|Sat|Sun) )?(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g;
      function fullDates(root) {
        if (!root || !document.body.classList.contains("easy")) return;
        var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), n, todo = [];
        while ((n = w.nextNode())) if (dateRe.test(n.nodeValue)) todo.push(n);
        todo.forEach(function (t) { dateRe.lastIndex = 0; t.nodeValue = t.nodeValue.replace(dateRe, function (m, d, day, mon) { return (d ? DAYS[d] + " " : "") + day + " " + MONTHS[mon]; }); });
        dateRe.lastIndex = 0;
      }
      if (window.MutationObserver) ["main", "sheets"].forEach(function (id) {
        var el = document.getElementById(id); if (!el) return;
        new MutationObserver(function () { fullDates(el); }).observe(el, {childList: true});
      });

      // ---------- the Home screen ----------
      var oldToday = V.today;
      V.today = function () {
        var d = db(), p = me(), date = now();
        var base = oldToday();
        if (!d.income.some(function (x) { return x.person === p && x.isPay; })) return base;
        var box = document.createElement("div"); box.innerHTML = base;
        // (the combined moves card replaces the one-by-one To do moves; anything else in To do stays where it was)
        var moves = "";
        try { moves = movesCard(d, p, date); } catch (e) { console.error(e); }
        if (moves && !S.ui.hEach) {
          var acts = box.querySelector("#c-actions");
          if (acts) acts.querySelectorAll(".c-action").forEach(function (el) { if (/^Move /.test((el.querySelector("strong") || {}).textContent || "")) el.remove(); });
          if (acts && !acts.querySelector(".c-action,.li,button.li")) acts.remove();
        }
        var guide = box.querySelector("#c-guide"), html = box.innerHTML, extra = "";
        try { extra += foodCard(d, p, date); } catch (e) { console.error(e); }
        try { extra += betweenCard(d, p, date); } catch (e) { console.error(e); }
        try { extra += savingsCard(d, p, date); } catch (e) { console.error(e); }
        try { extra += askCard(); } catch (e) { console.error(e); }
        // moves first when there are any to make, then how much you can spend, then the rest
        var top = "";
        try { top += earlyPayCard(d, p, date); } catch (e) { console.error(e); }
        top += moves;
        if (guide) { var gi = html.indexOf('id="c-guide"'), cut = html.lastIndexOf("<", gi); return (cut > 0 ? html.slice(0, cut) : "") + top + (cut > 0 ? html.slice(cut) : html) + extra; }
        return top + html + extra;
      };
    }
  };
})();
