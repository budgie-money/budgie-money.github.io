/* Budgie 2: the screens you use every day, built round the questions the two of you kept asking.
   Everything starts from what's really in the bank. Each pot shows what it has, what it has to cover before payday,
   and whether that's enough; the moves come from those numbers (Budgie.potCheck), so it doesn't matter how the money
   is moved, and nothing is ticked off: a move is done when the bank shows it.
   - Home: are we OK, what to move, what's spare, can I afford it, what's left to spend, what's owed between you
   - Pots: every pot against what it needs, with the reasons
   - Plan: payday, goals, bills coming up and the year ahead
   - The weekly check-in: new payments, the moves, the week ahead. Two minutes, once a week. */
(function () {
  "use strict";
  window.BudgieNow = {
    install: function (A) {
      var B = A.B, S = A.S, V = A.SCREENS, ACT = A.ACT, E = A.esc, M = A.M, db = A.db, me = A.me, today = A.today, go = A.go, render = A.render;
      if (!B.potCheck) return;
      // the old layout, for anyone who switched back to it: only the way back to Budgie 2 is added
      ACT.nLayout = function (v) { A.LS.set("budgie.classic", v === "classic"); location.reload(); };
      if (A.classic) {
        var classicMore = V.more;
        V.more = function () { return A.card('<div class="list">' + A.li("Use the new Budgie", "Home, Pots, Plan and the weekly check-in", "", "nLayout", "new") + "</div>") + classicMore(); };
        return;
      }
      var oldToday = V.today, oldPartner = V.partner, oldMore = V.more;
      V.oldtoday = oldToday;
      var easy = function () { return document.body.classList.contains("easy"); };
      var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
      var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      // dates in full for easy read, short otherwise (the year only when it isn't this year)
      var day = function (iso, long) {
        if (!iso) return "";
        var d = new Date(iso + "T12:00:00Z"), y = iso.slice(0, 4) !== today().slice(0, 4) ? " " + iso.slice(0, 4) : "";
        if (long || easy()) return DAYS[d.getUTCDay()] + " " + d.getUTCDate() + " " + MONTHS[d.getUTCMonth()] + y;
        return B.nice(iso) + y;
      };
      var when = function (iso) {
        var n = B.diff(today(), iso);
        if (n === 0) return "today"; if (n === 1) return "tomorrow"; if (n === -1) return "yesterday";
        return n > 1 && n < 7 ? "on " + DAYS[new Date(iso + "T12:00:00Z").getUTCDay()] : "on " + day(iso);
      };
      var btn = function (label, a, v, cls) { return '<button type="button" class="btn ' + (cls || "") + '" data-a="' + a + '"' + (v !== undefined ? ' data-v="' + E(v) + '"' : "") + ">" + E(label) + "</button>"; };
      var nameOf = function (d, id) { return id ? B.accName(d, id).replace(/ account$/, "") : ""; };
      var short = function (d, id) { var n = nameOf(d, id); return n === "Main" ? "Main" : n.replace(/ (pot|Space)$/i, ""); };
      var partnerName = function () { var q = A.partner(); return q ? (A.person(q).name || "your partner") : ""; };
      // something that goes every day (the 1p challenge) is one line, not thirty: "1p saving challenge, 35 days"
      var collapse = function (lines) {
        var by = {}, out = [];
        lines.forEach(function (n) { var k = n.what + "|" + (n.kind || "") + "|" + (n.amount < 0 ? "-" : "+"); (by[k] = by[k] || []).push(n); });
        lines.forEach(function (n) {
          var k = n.what + "|" + (n.kind || "") + "|" + (n.amount < 0 ? "-" : "+"), g = by[k]; if (!g) return; delete by[k];
          if (g.length < 4) { out.push.apply(out, g); return; }
          var dates = g.map(function (x) { return x.date || ""; }).sort();
          out.push(Object.assign({}, g[0], {what: g[0].what + ", " + g.length + " days", amount: B.round(g.reduce(function (t, x) { return t + x.amount; }, 0)), date: dates[0], until: dates[dates.length - 1], many: true}));
        });
        return out;
      };
      var check = function () { var d = db(), p = me(); return d && p ? B.potCheck(d, p, today()) : null; };

      var css = document.createElement("style");
      css.textContent = [
        // the status line: one plain sentence that says where you stand
        ".n-hero{--st:var(--accent);margin:6px 0 14px;padding:20px 18px 16px;border-radius:var(--radius);background:color-mix(in srgb,var(--st) 13%,var(--card));border:1px solid color-mix(in srgb,var(--st) 32%,var(--card))}",
        ".n-hero.n-ok{--st:var(--good)}.n-hero.n-bad{--st:var(--bad)}",
        ".n-hero h2{font-family:var(--display);font-size:30px;line-height:1.08;letter-spacing:-.6px;font-weight:800;margin:0;color:var(--ink)}",
        ".n-hero p{margin:8px 0 0;color:var(--muted);font-size:15px;line-height:1.45}",
        ".n-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:16px}",
        ".n-fact{display:flex;flex-direction:column;gap:2px;min-width:0;text-align:left;padding:10px 12px;border-radius:12px;border:0;background:color-mix(in srgb,var(--card) 78%,transparent);color:var(--ink);font:inherit}",
        ".n-fact span{font-size:12.5px;color:var(--muted);font-weight:600}.n-fact b{font-family:var(--display);font-size:19px;font-weight:700;letter-spacing:-.2px;line-height:1.2;overflow-wrap:anywhere}",
                "@media (max-width:360px){.n-hero h2{font-size:26px}.n-fact b{font-size:17px}}",
        // the pots: what each has, from the bank, against what it needs
        ".n-rows{margin-top:4px}.n-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 12px;align-items:baseline;width:100%;border:0;border-top:1px solid var(--line2);background:none;padding:11px 0;text-align:left;color:inherit;font:inherit}",
        ".n-row:first-child{border-top:0}.n-row .k{font-weight:700;font-size:15.5px}.n-row .v{font-family:var(--display);font-weight:700;font-size:18px;text-align:right;font-variant-numeric:tabular-nums}",
        ".n-row .s{font-size:13px;color:var(--muted)}.n-row .t{font-size:13px;font-weight:700;text-align:right}.n-row .t.ok{color:var(--good)}.n-row .t.short{color:var(--bad)}.n-row .t.extra{color:var(--accent)}",
        ".n-head{display:flex;justify-content:space-between;align-items:baseline;gap:10px}.n-head small{color:var(--muted);font-size:12.5px}",
        // moves: a real sequence, so they're numbered
        ".n-moves{list-style:none;margin:6px 0 0;padding:0;counter-reset:nm}.n-moves li{counter-increment:nm;display:grid;grid-template-columns:30px minmax(0,1fr) auto;gap:4px 8px;padding:12px 0;border-top:1px solid var(--line2)}",
        ".n-moves li:first-child{border-top:0}.n-moves li:before{content:counter(nm);font-family:var(--display);font-weight:700;font-size:18px;color:var(--accent);grid-row:span 2}",
        ".n-moves .ft{font-weight:600;line-height:1.3}.n-moves .ft span{color:var(--muted);font-weight:500}.n-moves .am{font-family:var(--display);font-weight:700;font-size:17px;text-align:right}",
        ".n-moves .wy{grid-column:2 / 4;font-size:13.5px;color:var(--muted);line-height:1.4}",
        // a plain ledger: how a figure is worked out, line by line, like a bank statement
        ".n-ledger{width:100%;border-collapse:collapse;margin-top:8px;font-size:14.5px}.n-ledger td{padding:7px 0;border-top:1px solid var(--line2);vertical-align:top}",
        ".n-ledger td:last-child{text-align:right;white-space:nowrap;padding-left:12px;font-variant-numeric:tabular-nums}.n-ledger tr.tot td{font-weight:700;border-top:2px solid var(--line)}",
        ".n-ledger .sub{display:block;font-size:12.5px;color:var(--muted)}.n-ledger tr:first-child td{border-top:0}.card>.n-ledger:first-child{margin-top:-4px}",
        // spending money
        ".n-spend{margin-top:4px}",
        ".n-sp{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:2px 12px;width:100%;border:0;border-top:1px solid var(--line2);background:none;padding:12px 0;text-align:left;color:inherit;font:inherit}",
        ".n-sp:first-child{border-top:0}.n-sp .k{font-weight:700;font-size:15.5px}.n-sp .v{font-family:var(--display);font-size:21px;font-weight:700;letter-spacing:-.3px;grid-row:span 2;text-align:right}",
        ".n-sp .s{font-size:13px;color:var(--muted)}.n-sp.over .v{color:var(--bad)}",
        // pots screen
        ".n-pot{padding:14px 0;border-top:1px solid var(--line2)}.n-pot:first-child{border-top:0}.n-pot .top{display:flex;justify-content:space-between;gap:12px;align-items:baseline}",
        ".n-pot .nm{font-weight:700;font-size:16px}.n-pot .has{font-family:var(--display);font-size:20px;font-weight:700}",
        ".n-bar{position:relative;height:10px;border-radius:6px;background:var(--track);margin:10px 0 8px;overflow:visible}.n-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:6px;background:var(--good)}",
        ".n-bar.short i{background:var(--bad)}.n-bar.extra i{background:var(--accent)}.n-bar b{position:absolute;top:-4px;bottom:-4px;width:2px;background:var(--ink)}",
        ".n-pot .say{font-size:14px;line-height:1.4}.n-pot .say.short{color:var(--bad);font-weight:600}.n-pot .say.extra{color:var(--accent);font-weight:600}",
        ".n-pot details{margin-top:6px}.n-pot summary{cursor:pointer;font-size:13.5px;color:var(--muted);list-style:none}.n-pot summary::-webkit-details-marker{display:none}",
        ".n-pot summary:before{content:'+ ';font-weight:700}.n-pot details[open] summary:before{content:'– '}",
        ".n-h{font-family:var(--display);font-size:20px;font-weight:700;letter-spacing:-.3px;margin:26px 4px 4px}.n-h + p{margin:0 4px 8px;color:var(--muted);font-size:14px}",
        // can I afford it
        ".n-afford{display:flex;gap:8px;margin-top:10px}.n-afford input{flex:1;min-width:0;height:48px;border-radius:12px;border:1px solid var(--line);background:var(--bg);padding:0 12px;font-size:18px;font-family:var(--display);font-weight:700}",
        ".n-from{display:flex;align-items:center;gap:10px;margin-top:10px;font-size:14px;color:var(--muted)}.n-from select{flex:1;min-width:0;height:44px;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--ink);padding:0 10px;font:inherit;font-size:15px;font-weight:600}",
        ".n-chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.n-chip{border:1px solid var(--line);background:var(--card);border-radius:999px;padding:8px 14px;font-weight:600;font-size:14px;color:inherit}",
        ".n-chip[aria-pressed=true]{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}",
        ".n-answer{margin-top:12px;padding:14px;border-radius:14px;background:var(--soft);line-height:1.45}.n-answer b{font-family:var(--display);font-size:18px;display:block;margin-bottom:4px}",
        ".n-answer.no{background:color-mix(in srgb,var(--bad) 14%,var(--card))}",
        // check-in
        ".n-steps{list-style:none;margin:8px 0 0;padding:0}.n-steps li{display:grid;grid-template-columns:34px minmax(0,1fr);gap:10px;padding:14px 0;border-top:1px solid var(--line2)}.n-steps li:first-child{border-top:0}",
        ".n-steps .ck{width:28px;height:28px;border-radius:50%;border:2px solid var(--line);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px}",
        ".n-steps li.done .ck{background:var(--good);border-color:var(--good);color:var(--accent-ink)}.n-steps .t{font-weight:700}.n-steps .d{color:var(--muted);font-size:14px;margin-top:2px;line-height:1.4}",
        ".n-steps .btn{margin-top:10px}",
        ".n-quiet{color:var(--muted);font-size:14px;line-height:1.45;margin:8px 0 0}",
        ".n-tag{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);border-radius:999px;padding:6px 12px;font-size:14px;font-weight:600;background:var(--card)}",
        ".n-group .card{padding:4px 16px}.n-group .n-h{margin-top:22px}.n-group:first-child .n-h{margin-top:8px}",
        ".n-link{display:grid;grid-template-columns:40px minmax(0,1fr) 18px;gap:14px;align-items:center;width:100%;padding:11px 0;border:0;border-top:1px solid var(--line2);background:none;text-align:left;color:var(--ink);font:inherit}",
        ".n-link:first-child{border-top:0}.n-link .what{display:block;font-weight:700;font-size:15.5px;line-height:1.3}.n-link .why{display:block;font-size:13.5px;color:var(--muted);line-height:1.35;margin-top:1px}",
        ".n-ic{width:40px;height:40px;border-radius:12px;display:flex;align-items:center;justify-content:center;color:var(--gc);background:color-mix(in srgb,var(--gc) 15%,var(--card))}.n-link .cv{color:var(--muted);display:flex}",
        ".n-more{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;margin-top:6px;padding:12px 0 2px;border:0;border-top:1px solid var(--line2);background:none;color:var(--accent);font:inherit;font-weight:700;font-size:15px}"
      ].join("");
      document.head.appendChild(css);

      // ---------- the status line ----------
      function status(pc, d, p) {
        var per = pc.period, days = B.diff(today(), per.next), moves = pc.moves.filter(function (m) { return !done(m); });
        var head, sub, cls;
        if (pc.waiting) { head = "Waiting for your pay to land"; sub = "Nothing needs moving until it's in. Budgie checks with your bank as soon as you open it."; cls = "n-act"; }
        else if (pc.short) { head = M(pc.short) + " short before payday"; sub = "Even after every move, there isn't enough to cover everything until " + day(per.next) + ". The Pots tab shows where."; cls = "n-bad"; }
        else if (moves.length) { head = moves.length === 1 ? "One move to make" : moves.length + " moves to make"; sub = "Then every pot has what it needs until payday."; cls = "n-act"; }
        else if (S.ui.nowWaiting) { head = "Checking your moves"; sub = "Your bank will show them in a minute or two."; cls = "n-act"; }
        else { head = "All set"; sub = "Every pot has what it needs until payday."; cls = "n-ok"; }
        var pay = days <= 0 ? "Today" : days === 1 ? "Tomorrow" : easy() ? day(per.next) : "In " + days + " days";
        var facts = '<div class="n-fact"><span>Payday</span><b>' + E(pay) + "</b></div>" +
          (pc.waiting ? "" : '<button type="button" class="n-fact" data-a="nSpare"><span>Spare</span><b>' + M(pc.spare) + "</b></button>");
        return '<section class="n-status n-hero ' + cls + '"><h2>' + E(head) + "</h2><p>" + E(sub) + '</p><div class="n-facts n-tags">' + facts + "</div></section>";
      }
      // a move counts as done for a while after "Done in my bank" (the bank shows it at its next read)
      function done(m) { var w = S.ui.nowDone || {}; return !!w[m.from + ">" + m.to + ">" + m.amount] && Date.now() - w.at < 20 * 60000; }

      // ---------- the pots, in numbers ----------
      function potsCard(pc, d) {
        var rows = [];
        pc.accounts.forEach(function (r) {
          if (!(r.role === "main" || r.role === "spend" || r.role === "bills" || r.payer) || r.holder) return;
          var has = r.has, need = r.role === "main" ? r.keep : r.need, name = r.name, status = r.status;
          if (r.holds) { var x = pc.accounts.filter(function (y) { return y.id === r.holds; })[0]; if (x) { has = B.round(r.has + x.has); need = B.round(r.need + x.need); name = short(d, r.id) + " and " + short(d, x.id); status = (r.group || 0) < -1 ? "short" : "ok"; } }
          // Main pays for the moves and is paid back by them: it's judged on what it has once they're made
          if (r.role === "main" && status === "ok" && pc.moves.length && Math.abs(r.after - r.has) > 0.004) status = r.after >= need - 1 ? "after" : "short";
          var diff = B.round(has - need), tag = status === "short" ? M(-diff) + " short" : status === "extra" ? M(diff) + " extra" : status === "after" ? "enough after the moves" : need > 0 ? "enough" : "";
          rows.push('<button type="button" class="n-row" data-a="nPot" data-v="' + E(r.id) + '"><span class="k">' + E(name) + '</span><span class="v">' + M(has) + '</span><span class="s">' + (need > 0 ? "Needs " + M(need) : "Nothing to cover") + '</span><span class="t ' + (status === "after" ? "ok" : status) + '">' + E(tag) + "</span></button>");
        });
        var read = pc.accounts.filter(function (r) { return r.bank && r.read; }).map(function (r) { return r.read; }).sort().pop();
        return A.card('<div class="n-head"><h2>' + E(potsWord()) + "</h2><small>" + (read ? "Bank, " + (read === today() ? "today" : day(read)) + ". " : "") + "Until payday" + '</small></div><div class="n-rows">' + rows.join("") + "</div>");
      }
      // ---------- the next seven days: what goes out and what comes in ----------
      function weekCard(d, p, span, bare) {
        var end = B.addDays(today(), span || 8), lines = [];
        B.outgoings(d, p, {start: today(), next: end}, today()).forEach(function (r) { if (r.kind !== "payment" && r.status !== "paid" && r.status !== "skipped" && r.date >= today() && r.date < end && +r.amount > 0) lines.push({what: r.name, amount: +r.amount, date: r.date, kind: "out"}); });
        d.income.forEach(function (i) { if (i.person !== p) return; B.occurrences(d, i, today(), end).forEach(function (o) { if (!o.paid && !o.skipped) lines.push({what: i.name, amount: -o.amount, date: o.date, kind: "in"}); }); });
        d.transfers.forEach(function (t) { if (t.to !== p || t.from === p) return; B.occurrences(d, t, today(), end).forEach(function (o) { if (!o.paid && !o.skipped) lines.push({what: (A.person(t.from).name || "") + "'s " + String(t.name || "payment").toLowerCase(), amount: -o.amount, date: o.date, kind: "in"}); }); });
        (B.loans ? B.loans(d, p, today()) : []).forEach(function (l) { (l.plan || []).forEach(function (r) { if (!r.paid && r.date >= today() && r.date < end) lines.push({what: (l.lender === p ? (A.person(l.borrower).name || "") + " pays you back (" + l.name + ")" : "You pay back " + l.name), amount: l.lender === p ? -(r.left || r.amount) : (r.left || r.amount), date: r.date, kind: l.lender === p ? "in" : "out"}); }); });
        lines.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
        lines = collapse(lines);
        var rows = lines.map(function (n) { return "<tr><td>" + E(n.what) + '<span class="sub">' + (n.many ? "Every day" : day(n.date)) + "</span></td><td>" + (n.amount < 0 ? "+" + M(-n.amount) : "−" + M(n.amount)) + "</td></tr>"; }).join("");
        var body = rows ? '<table class="n-ledger">' + rows + "</table>" : '<p class="n-quiet">Nothing going out or coming in.</p>';
        return A.card(bare ? body : '<div class="n-head"><h2>The next seven days</h2></div>' + body);
      }

      // ---------- the moves ----------
      function movesCard(pc, d) {
        var list = pc.moves.filter(function (m) { return !done(m); });
        if (!list.length || pc.waiting) return "";
        var rows = list.map(function (m) {
          var why = (m.why || []).map(function (w) { return w.what; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(". ");
          return '<li><span class="ft">' + E(short(d, m.from)) + ' <span>to</span> ' + E(short(d, m.to)) + '</span><span class="am">' + M(m.amount) + "</span>" + (why ? '<span class="wy">' + E(why) + "</span>" : "") + "</li>";
        }).join("");
        var bank = pc.accounts.some(function (r) { return r.bank; }), rv = A.reviewRows ? A.reviewRows() : [];
        var first = rv.length ? '<p class="n-quiet" style="margin:4px 0 6px"><b style="color:var(--ink)">Check the ' + (rv.length === 1 ? "new payment" : rv.length + " new payments") + " first.</b> What " + (rv.length === 1 ? "it was" : "they were") + ' for can change these.</p><div class="two fit" style="margin-bottom:6px">' + btn("Check " + (rv.length === 1 ? "it" : "them"), "go", "review", "") + "</div>" : "";
        return A.card('<h2>' + (list.length === 1 ? "The move" : "The moves") + "</h2>" + first + '<ol class="n-moves">' + rows + "</ol>" +
          '<p class="n-quiet">' + (list.length > 1 ? "In this order, so the money's in Main before it goes out again. " : "") + (bank ? "When your bank shows them, they're done. Nothing to tick." : "") + "</p>" +
          '<div class="two fit" style="margin-top:12px">' + btn(bank ? "Done in my bank" : "I've done these", "nMovesDone", "", "") + btn("Why?", "nWhy", "", "ghost") + "</div>");
      }

      // ---------- spending money ----------
      function spendCard(pc, d, p) {
        var per = pc.period, st = B.budgetState(d, p, per), days = Math.max(1, B.diff(today(), per.next));
        var tiles = Object.keys(st).map(function (id) { return st[id]; }).filter(function (s) { return s.budget && /^(daily|weekly|oneoff)$/.test(s.budget.mode || "daily") && (s.avail > 0.004 || s.spent > 0.004); });
        if (!tiles.length) return "";
        var html = tiles.map(function (s) {
          var left = B.round(s.left), weekly = (s.budget.mode === "weekly") || /food|grocer/i.test(s.budget.name);
          var pace = left <= 0 ? M(-left) + " over" : weekly ? (days > 7 ? M(Math.min(left, left / days * 7)) + " a week" : "to last " + days + (days === 1 ? " day" : " days")) : s.budget.mode === "oneoff" ? "this pay month" : M(left / days) + " a day";
          return '<button type="button" class="n-sp' + (left < 0 ? " over" : "") + '" data-a="nBudget" data-v="' + E(s.budget.id) + '"><span class="k">' + E(s.budget.name.replace(/ \(what's left\)/, "")) + '</span><span class="v">' + M(Math.max(0, left)) + '</span><span class="s">' + E(pace) + "</span></button>";
        }).join("");
        return A.card("<h2>Left to spend</h2>" + '<div class="n-spend">' + html + "</div>" + '<button type="button" class="n-more" data-a="nAffordOpen">Can I afford something?</button>');
      }

      // ---------- can I afford it ----------
      function affordForm(pc, d, p) {
        var per = pc.period, st = B.budgetState(d, p, per), list = Object.keys(st).map(function (id) { return st[id].budget; }).filter(function (b) { return b && /^(daily|weekly|oneoff)$/.test(b.mode || "daily"); });
        var f = S.ui.afford = S.ui.afford || {}; if (!f.budget && list.length) f.budget = (list.filter(function (b) { return /fun|spend/i.test(b.name); })[0] || list[0]).id;
        var opts = list.map(function (b) { return '<option value="' + E(b.id) + '"' + (f.budget === b.id ? " selected" : "") + ">" + E(b.name.replace(/ \(what's left\)/, "")) + "</option>"; }).join("");
        return '<h2>Can I afford it?</h2><div class="n-afford"><input id="nAffordAmt" inputmode="decimal" placeholder="£0.00" aria-label="How much" value="' + E(f.amount || "") + '">' + btn("Check", "nAfford", "", "") + '</div>' +
          (list.length > 1 ? '<label class="n-from"><span>Out of</span><select id="nAffordB" aria-label="Out of which budget">' + opts + "</select></label>" : "") + '<div id="nAffordAns">' + (f.answer || "") + "</div>" +
          '<div class="two fit" style="margin-top:14px">' + btn("Close", "sheetclose", "", "ghost") + "</div>";
      }
      function afford(amount, budgetId) {
        var d = db(), p = me(), pc = check(), per = pc.period, st = B.budgetState(d, p, per), s = st[budgetId], days = Math.max(1, B.diff(today(), per.next));
        if (!s || !(amount > 0)) return "";
        var left = Math.max(0, B.round(s.left)), name = s.budget.name.replace(/ \(what's left\)/, "");
        if (amount <= left + 0.004) {
          var after = B.round(left - amount);
          return '<div class="n-answer"><b>Yes</b>' + E(name) + " has " + M(left) + ". After this, " + M(after) + " is left" + (s.budget.mode === "daily" && after > 0 ? ", about " + M(after / days) + " a day until payday" : "") + ".</div>";
        }
        var over = B.round(amount - left);
        if (over <= pc.spare + 0.004) return '<div class="n-answer"><b>Yes, using spare money</b>' + E(name) + " has " + M(left) + ". The other " + M(over) + " comes from what's spare after everything (" + M(pc.spare) + "). Pay it from Main.</div>";
        var fb = B.fallbackOf(d, p), fbRow = pc.accounts.filter(function (r) { return r.id === fb; })[0], fromSaving = B.round(over - pc.spare);
        var g = B.goals(d, p, today()), primary = B.setting(d, p, "goal.primary", ""), goal = g.filter(function (x) { return x.id === primary; })[0] || g[0];
        return '<div class="n-answer no"><b>Only from your savings</b>' + E(name) + " has " + M(left) + " and " + M(pc.spare) + " is spare. The last " + M(fromSaving) + " would have to come out of " + E(fbRow ? fbRow.name : "your savings") +
          (goal ? ", leaving " + E(goal.name) + " at " + M(Math.max(0, goal.saved - fromSaving)) + " of " + M(goal.target) : "") + ". Worth waiting until payday on " + day(per.next) + "?</div>" +
          (V.cooldown ? '<div class="two fit" style="margin-top:10px">' + btn("Park it in Cooldown", "go", "cooldown", "ghost") + "</div>" : "");
      }

      // ---------- needs you: everything else that wants a decision ----------
      function needsYou(d, p) {
        var items = [];
        var pc0 = check(), hasMoves = pc0 && !pc0.waiting && pc0.moves.some(function (m) { return !done(m); });
        var rv = A.reviewRows ? A.reviewRows() : []; if (rv && rv.length && !hasMoves) items.push(['<b>' + rv.length + (rv.length === 1 ? " payment" : " payments") + "</b> from your bank to check", "go", "review", "Check"]);
        try { (B.checks(d, p, today()) || []).forEach(function (c) { if (c && c.t && items.length < 5) items.push([E(c.t), c.a || "go", c.v || "checks", "Open"]); }); } catch (e) {}
        var pc = pc0;
        if (pc && !pc.waiting) pc.accounts.forEach(function (r) { r.needs.forEach(function (n) { if (n.late) items.push(["<b>" + E(n.what) + "</b> (" + M(n.amount) + ") was due " + day(n.date) + " and your bank hasn't shown it. Still to pay?", "go", "payments", "See"]); }); });
        if (!items.length) return "";
        return A.card("<h2>Needs you</h2>" + '<div class="list">' + items.map(function (x) { return '<div class="li"><span class="grow"><span class="what" style="font-weight:500">' + x[0] + '</span></span><button type="button" class="btn sm ghost" data-a="' + x[1] + '" data-v="' + E(x[2]) + '">' + E(x[3]) + "</button></div>"; }).join("") + "</div>");
      }

      // ---------- the weekly check-in ----------
      var isoWeek = function (iso) { var d = new Date(iso + "T12:00:00Z"), t = new Date(d); t.setUTCDate(d.getUTCDate() + 3 - (d.getUTCDay() + 6) % 7); var y = new Date(Date.UTC(t.getUTCFullYear(), 0, 4)); return t.getUTCFullYear() + "-" + String(1 + Math.round(((t - y) / 864e5 - 3 + (y.getUTCDay() + 6) % 7) / 7)).padStart(2, "0"); };
      function checkins() { try { return JSON.parse(A.getSetting("checkin.weeks", "[]")) || []; } catch (e) { return []; } }
      function streak() { var w = checkins(), n = 0, cur = today(); if (w.indexOf(isoWeek(cur)) < 0) cur = B.addDays(cur, -7); while (w.indexOf(isoWeek(cur)) >= 0) { n++; cur = B.addDays(cur, -7); } return n; }
      function checkinCard() {
        if (S.prefs.demo && !S.ui.demoCheckin) return "";
        var w = checkins(), thisWeek = w.indexOf(isoWeek(today())) >= 0, dow = new Date(today() + "T12:00:00Z").getUTCDay(), n = streak();
        if (thisWeek) return n > 1 ? '<p class="n-quiet" style="margin:14px 4px 0">Checked in ' + n + " weeks running.</p>" : "";
        if (dow !== 0 && dow !== 6 && dow !== 1 && w.length) return "";
        return A.card('<h2>Weekly check-in</h2><p class="n-quiet">New payments, the moves and the week ahead. About two minutes.' + (n ? " You've checked in " + n + (n === 1 ? " week" : " weeks") + " running." : "") + '</p><div class="two fit" style="margin-top:12px">' + btn("Start", "go", "checkin", "") + "</div>");
      }
      V.checkin = function () {
        var d = db(), p = me(), pc = check(), rv = A.reviewRows ? A.reviewRows() : [], moves = pc ? pc.moves.filter(function (m) { return !done(m); }) : [];
        var end = B.addDays(today(), 7), bills = [];
        B.outgoings(d, p, {start: today(), next: end}, today()).forEach(function (r) { if (r.kind !== "payment" && r.status !== "paid" && r.status !== "skipped" && r.date >= today() && r.date < end && +r.amount > 0) bills.push({what: r.name, amount: +r.amount, date: r.date}); });
        bills.sort(function (a, b) { return a.date < b.date ? -1 : 1; }); bills = collapse(bills);
        var steps = [
          {ok: !rv.length, t: rv.length ? "Check " + rv.length + (rv.length === 1 ? " new payment" : " new payments") : "New payments: all checked", d: rv.length ? "Say what each one was for, so the budgets are right." : "Everything from your bank has a budget.", b: rv.length ? btn("Check them", "go", "review", "") : ""},
          {ok: !moves.length, t: moves.length ? (moves.length === 1 ? "Make one move" : "Make " + moves.length + " moves") : "Moves: none needed", d: moves.length ? moves.map(function (m) { return short(d, m.from) + " to " + short(d, m.to) + " " + B.money(m.amount); }).join(", ") : "Every pot has what it needs.", b: moves.length ? btn("See the moves", "tab", "today", "") : ""},
          {ok: true, t: "The week ahead", d: bills.length ? bills.map(function (n) { return n.what + " " + B.money(n.amount) + (n.many ? "" : " " + when(n.date)); }).join(". ") + "." : "No bills in the next seven days.", b: ""}
        ];
        var html = '<ol class="n-steps">' + steps.map(function (s, i) { return '<li class="' + (s.ok ? "done" : "") + '"><span class="ck">' + (s.ok ? "✓" : i + 1) + '</span><div><div class="t">' + E(s.t) + '</div><div class="d">' + E(s.d) + "</div>" + s.b + "</div></li>"; }).join("") + "</ol>";
        return A.card(html) + '<div class="two fit" style="margin:14px 0">' + btn("Done for this week", "nCheckinDone", "", "") + "</div>";
      };
      A.TITLES.checkin = function () { return ["Weekly check-in", "Two minutes, once a week"]; };

      // ---------- Home ----------
      V.today = function () {
        var d = db(), p = me(); if (!d || !p) return oldToday();
        var pc;
        try { pc = check(); } catch (e) { console.error(e); return oldToday(); }
        var parts = [status(pc, d, p)];
        try { if (window.BudgieHome && window.BudgieHome.earlyPayCard) parts.push(window.BudgieHome.earlyPayCard(d, p, today())); } catch (e) { console.error(e); }
        parts.push(movesCard(pc, d));
        parts.push(needsYou(d, p));
        // what's left to spend first (the everyday question), then the pots behind it
        try { parts.push(spendCard(pc, d, p)); } catch (e) { console.error(e); }
        if (!pc.waiting) parts.push(potsCard(pc, d));
        parts.push(checkinCard());
        // an answer from Claude you haven't seen yet
        try { var ask = window.BudgieHome && window.BudgieHome.askCard ? window.BudgieHome.askCard() : ""; if (/hAskSeen/.test(ask)) parts.splice(1, 0, ask); } catch (e) { console.error(e); }
        return parts.join("");
      };

      // ---------- Pots ----------
      V.pots = function () {
        var d = db(), p = me(), pc = check(); if (!pc) return "";
        var groups = [["Day to day", ["main", "spend", "bills"]], ["Savings", ["saving"]], ["Cards", ["credit"]], ["Elsewhere", ["elsewhere"]]];
        var read = pc.accounts.filter(function (r) { return r.bank && r.read; }).map(function (r) { return r.read; }).sort().pop();
        var head = '<p class="n-quiet" style="margin:4px 4px 0">' + (read ? "Balances from your bank, read " + (read === today() ? "today" : day(read)) + ". " : "") + "Each pot against what it has to cover until payday on " + day(pc.period.next) + ".</p>";
        var html = head;
        groups.forEach(function (g) {
          var rows = pc.accounts.filter(function (r) { return g[1].indexOf(r.role) >= 0 && (r.role !== "elsewhere" || r.has) && (r.role !== "saving" || r.has || r.need); });
          if (!rows.length) return;
          html += '<h2 class="n-h">' + E(g[0]) + "</h2>" + A.card(rows.map(function (r) { return potRow(pc, d, r); }).join(""));
        });
        return html;
      };
      var potsWord = function () { var w = (A.person(me()) || {}).potWord || "pot"; return w.charAt(0).toUpperCase() + w.slice(1) + "s"; };
      A.TITLES.pots = function () { return [potsWord(), "What's in each, and what it needs"]; };
      var PC_MIN0 = 1;
      function potRow(pc, d, r) {
        var say = "", cls = r.status;
        if (r.role === "credit") say = r.owed > 0.004 ? M(r.owed) + " owed. The pot that pays it off should hold the same." : "Nothing owed.";
        else if (r.role === "saving" || r.role === "elsewhere") say = r.read ? "" : r.role === "elsewhere" ? "Not read by your bank. Update it when you check." : "";
        else if (r.holds || r.holder) {
          var g = r.group || 0, other = pc.accounts.filter(function (y) { return y.id === (r.holds || r.holder); })[0];
          say = r.holds ? "Keeps the bills money until a few days before each bill, then it goes to " + short(d, r.holds) + "." : "Pays the bills. Each one's money arrives from " + short(d, r.holder) + " a few days before.";
          if (other) say += " Together they have " + B.money(B.round(r.has + other.has)) + (g >= -PC_MIN0 ? ", enough for every bill until payday." : ", " + B.money(-g) + " short of the bills until payday.");
        }
        else if (r.role === "main" && !pc.short && pc.moves.length && Math.abs(r.after - r.has) > 0.004) say = M(r.after) + " once the moves are made, which is what it needs";
        else if (r.status === "short") say = M(-r.diff) + " short of what it needs" + (pc.moves.some(function (m) { return m.to === r.id; }) ? ". The moves put it right." : "");
        else if (r.status === "extra") say = M(r.diff) + " more than it needs";
        else if (r.need > 0) say = "Has what it needs";
        else if (r.role === "main") say = "Nothing it has to cover";
        if (r.role === "main" && cls === "ok" && r.has < r.keep - PC_MIN0) cls = "extra";
        // (a pot and the pot keeping its money: the bar is the two together)
        var pair = (r.holds || r.holder) && pc.accounts.filter(function (y) { return y.id === (r.holds || r.holder); })[0];
        var has = pair ? B.round(r.has + pair.has) : r.has, need = pair ? B.round(r.need + pair.need) : r.role === "main" ? r.keep : r.need;
        var top = Math.max(has, need, 1), bar = (r.role === "elsewhere" || r.role === "credit" || (r.role === "saving" && !(r.need > 0))) ? "" :
          '<div class="n-bar ' + cls + '"><i style="width:' + (Math.max(0, Math.min(1, has / top)) * 100).toFixed(1) + '%"></i>' + (need > 0 ? '<b style="left:calc(' + (Math.min(1, need / top) * 100).toFixed(1) + '% - 1px)"></b>' : "") + "</div>";
        var needs = r.needs.length ? '<details><summary>' + (need > 0 ? "Needs " + M(need) + " until payday" : "Coming in before payday") + "</summary>" + ledger(r) + "</details>" : "";
        if (r.role === "elsewhere" && V.lisa && r.kind === "lisa") needs += '<div class="two fit" style="margin-top:8px">' + btn("Update it", "go", "lisa", "ghost") + "</div>";
        return '<div class="n-pot" id="pot-' + E(r.id) + '"><div class="top"><span class="nm">' + E(r.name) + '</span><span class="has">' + M(r.has) + "</span></div>" + bar + (say ? '<div class="say ' + (cls === "short" || cls === "extra" ? cls : "") + '">' + E(say).replace(/^(£[\d,.]+|−£[\d,.]+)/, "$1") + "</div>" : "") + needs + "</div>";
      }
      function ledger(r) {
        var keep = r.role === "main" && r.keep !== undefined, saves = keep ? r.needs.filter(function (n) { return n.kind === "save"; }) : [];
        var lines = r.needs.filter(function (n) { return saves.indexOf(n) < 0; }).sort(function (a, b) { return (a.date || "") < (b.date || "") ? -1 : 1; });
        var rows = collapse(lines).map(function (n) { return "<tr><td>" + E(n.what) + (n.date && n.kind !== "in" ? '<span class="sub">' + (n.many ? day(n.date) + " to " + day(n.until) : (n.late ? "Was due " : "Due ") + day(n.date)) + "</span>" : "") + "</td><td>" + (n.amount < 0 ? "−" + M(-n.amount) : M(n.amount)) + "</td></tr>"; }).join("");
        var sum = B.round(lines.reduce(function (s, n) { return s + n.amount; }, 0)), peak = keep ? r.keep : r.need;
        var out = saves.map(function (n) { return '<tr><td>' + E(n.what) + '<span class="sub">Goes out in the moves</span></td><td>' + M(n.amount) + "</td></tr>"; }).join("");
        return '<table class="n-ledger">' + rows + '<tr class="tot"><td>Needs' + (Math.abs(sum - peak) > 0.005 ? '<span class="sub">The most it has to hold on any one day, as money comes in before some bills</span>' : "") + "</td><td>" + M(peak) + "</td></tr>" + out + "</table>";
      }

      // ---------- Plan ----------
      V.plan = function () {
        var d = db(), p = me(), pc = check(), per = pc.period, nx = B.nextPeriod(d, p, per), pl = B.planFor(d, p, nx), html = "";
        // payday: where the next pay goes
        var groups = {}, order = [];
        pl.lines.forEach(function (l) {
          if (l.kind === "in" || !(l.amount > 0.004)) return;
          var k = l.kind === "bill" ? "Bills" : l.kind === "spend" ? "To spend" : "Saving";
          if (!groups[k]) { groups[k] = []; order.push(k); } groups[k].push(l);
        });
        var payIn = pl.lines.filter(function (l) { return l.kind === "in" && l.isPay; }).reduce(function (s, l) { return s + l.amount; }, 0);
        html += '<h2 class="n-h">Next payday</h2><p>' + E(day(per.next, true)) + (payIn ? ". About " + M(payIn) + " comes in." : ".") + " On the day, Home shows the moves that put it where it goes.</p>";
        html += A.card(["Bills", "To spend", "Saving"].filter(function (k) { return groups[k]; }).map(function (k) {
          var tot = groups[k].reduce(function (s, l) { return s + l.amount; }, 0);
          return '<table class="n-ledger"><tr class="tot"><td>' + k + "</td><td>" + M(tot) + "</td></tr>" + groups[k].slice(0, 30).map(function (l) { return "<tr><td>" + E(l.name) + "</td><td>" + M(l.amount) + "</td></tr>"; }).join("") + "</table>";
        }).join('<div style="height:10px"></div>'));
        // goals
        var gs = []; try { gs = B.goals(d, p, today()); } catch (e) {}
        if (gs.length) {
          html += '<h2 class="n-h">Goals</h2>' + A.card(gs.map(function (g) {
            var pct = g.target > 0 ? Math.min(1, g.saved / g.target) : 0;
            return '<div class="n-pot"><div class="top"><span class="nm">' + E(g.name) + '</span><span class="has">' + M(g.saved) + '</span></div><div class="n-bar"><i style="width:' + (pct * 100).toFixed(1) + '%"></i></div><div class="say">' + M(g.target) + (g.due ? " by " + day(g.due) : "") + ", " + Math.round(pct * 100) + "% of the way</div></div>";
          }).join("") + '<div class="two fit" style="margin-top:8px">' + btn("Goal details", "go", "goals", "ghost") + "</div>");
        }
        // the next two weeks: what goes out and what comes in (Sophie's shares and repayments too)
        html += '<h2 class="n-h">The next two weeks</h2>' + weekCard(d, p, 15, true);
        html += '<div class="two fit" style="margin:16px 0">' + btn("The year ahead", "go", "ahead", "ghost") + btn("Bills calendar", "go", "bills", "ghost") + "</div>";
        return html;
      };
      A.TITLES.plan = function () { return ["Plan", "Payday, goals and what's coming"]; };

      // ---------- More: everything else, in five plain groups ----------
      var PALETTE_ICON = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.7-.8 1.7-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.7-1.7H16a5 5 0 0 0 5-5c0-4-4-7.2-9-7.2z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="7.5" r="1"/></svg>';
      var MORE = [
        ["Day to day", "--k-spend", [["money", "Money", "Your plan and every payment", "chart"], ["add", "Add a payment", "Cash, or something your bank missed", "plus"], ["bills", "Bills", "Calendar and subscriptions", "cal"], ["rules", "Shops", "Which budget each shop goes to", "tag"], ["payday", "Payday", "Sort your pay into pots", "pay"]]],
        ["Saving and goals", "--k-save", [["goals", "Goals", "House, car, holidays", "target"], ["lisa", "LISA tracker", "Balance, bonus and allowance", "lisa"], ["house", "House", "Deposit and mortgage", "house"], ["networth", "Net worth", "What you own, less what you owe", "scale"], ["spare", "Saving rules", "Buffer and spare money", "pot"]]],
        ["Before you buy", "--k-bill", [["@nAffordOpen", "Can I afford it?", "A quick yes or no", "basket"], ["purchase", "Can I buy this?", "What it does to your goals", "spark"], ["cooldown", "Cooldown", "Wait before you buy", "cool"], ["gifts", "Gifts", "Christmas and birthdays", "gift"]]],
        ["Check-ups", "--k-in", [["checkin", "Weekly check-in", "Two minutes, once a week", "heart"], ["reconcile", "Monthly check", "Go over the pay month", "cal"], ["insights", "Insights", "Trends and nudges", "chart"], ["debts", "Debts and IOUs", "Who owes what", "debt"]]],
        ["Budgie", "--accent", [["themes", "Look and colours", "Themes, any colour, text size", "@palette"], ["settings", "Settings", "Bills, pay, budgets and people", "gear"], ["ask", "Ask Claude", "Questions, and changes to Budgie", "spark"], ["@tour", "How it works", "A quick tour", "info"]]],
        ["Older screens", "--muted", [["oldtoday", "The old home screen", "As it was before Budgie 2", "home"], ["@nLayout:classic", "Use the old layout", "Today, Money and Add as tabs", "grid"]]]
      ];
      V.more = function () {
        return MORE.map(function (g) {
          var rows = g[2].filter(function (it) { return it[0].charAt(0) === "@" ? !!ACT[it[0].slice(1).split(":")[0]] : !!V[it[0]]; }).map(function (it) {
            var act = it[0].charAt(0) === "@" ? it[0].slice(1).split(":") : ["go", it[0]];
            return '<button type="button" class="n-link" data-a="' + E(act[0]) + '"' + (act[1] !== undefined ? ' data-v="' + E(act[1]) + '"' : "") + '><span class="n-ic">' + (it[3] === "@palette" ? PALETTE_ICON : A.icon(it[3], 22)) + '</span><span class="tx"><span class="what">' + E(it[1]) + '</span><span class="why">' + E(it[2]) + '</span></span><span class="cv">' + A.icon("chev", 18) + "</span></button>";
          }).join("");
          return rows ? '<section class="n-group" style="--gc:var(' + g[1] + ')"><h2 class="n-h">' + E(g[0]) + "</h2>" + A.card(rows) + "</section>" : "";
        }).join("") + '<p class="n-quiet" style="text-align:center;margin:22px 0 8px">Budgie ' + E(B.VERSION) + "</p>";
      };
      A.TITLES.oldtoday = function () { return ["Old home screen", "As it was before Budgie 2"]; };

      // ---------- shops: which budget each shop's payments go to ----------
      V.rules = function () {
        var d = db(), p = me(), set = (d.set && d.set[p]) || {}, rows = [];
        Object.keys(set).forEach(function (k) { if (/^bank\.rule\./.test(k) && set[k]) rows.push({shop: k.slice(10), budget: String(set[k]).split("|")[0], split: String(set[k]).split("|")[1] || ""}); });
        rows.sort(function (a, b) { return a.shop < b.shop ? -1 : 1; });
        var name = function (id) { var b = d.byId[id]; return b ? b.name : "Not a budget"; };
        return '<p class="n-quiet" style="margin:4px 4px 10px">When a payment from your bank comes in from one of these shops, it goes to that budget without asking. Saying what a payment was for adds the shop here.</p>' +
          A.card(rows.length ? '<div class="list">' + rows.map(function (r) { return A.li(E(r.shop.replace(/\b\w/g, function (c) { return c.toUpperCase(); })), E(name(r.budget)) + (r.split ? ", shared" : ""), "", "nRule", r.shop); }).join("") + "</div>" : '<p class="n-quiet">None yet.</p>');
      };
      A.TITLES.rules = function () { return ["Shops", "Which budget each one goes to"]; };
      ACT.nRule = function (shop) {
        var d = db(), p = me(), per = B.periodAt(d, p, today()), list = B.budgetsOf(d, p, per).filter(function (b) { return /^(daily|weekly|oneoff)$/.test(b.mode || "daily"); });
        var cur = String(B.setting(d, p, "bank.rule." + shop, "")).split("|")[0];
        A.openSheet("<h2>" + E(shop.replace(/\b\w/g, function (c) { return c.toUpperCase(); })) + '</h2><p class="n-quiet">Payments from here go to:</p><div class="n-chips">' +
          list.map(function (b) { return '<button type="button" class="n-chip" data-a="nRuleSet" data-v="' + E(shop + "|" + b.id) + '" aria-pressed="' + (cur === b.id) + '">' + E(b.name) + "</button>"; }).join("") +
          '</div><div class="two fit" style="margin-top:16px">' + btn("Forget this shop", "nRuleSet", shop + "|", "ghost") + btn("Close", "sheetclose", "", "ghost") + "</div>");
      };
      ACT.nRuleSet = function (v) {
        var i = v.lastIndexOf("|"), shop = v.slice(0, i), id = v.slice(i + 1), was = String(B.setting(db(), me(), "bank.rule." + shop, "")), split = was.split("|")[1] || "";
        A.setting("bank.rule." + shop, id ? id + (split ? "|" + split : "") : ""); A.closeSheet(); A.toast(id ? "Saved" : "Forgotten"); render();
      };

      // ---------- actions ----------
      ACT.nPot = function (id) { go("pots"); setTimeout(function () { var el = document.getElementById("pot-" + id); if (el) { el.scrollIntoView({block: "center"}); var dt = el.querySelector("details"); if (dt) dt.open = true; } }, 60); };
      ACT.nBudget = function (id) { go("payments", {budget: id}); };
      document.addEventListener("change", function (e) { if (e.target && e.target.id === "nAffordB") ACT.nAffordB(e.target.value); });
      ACT.nAffordB = function (id) { var f = S.ui.afford = S.ui.afford || {}; f.budget = id; var el = document.getElementById("nAffordAmt"); f.amount = el ? el.value : f.amount; if (f.amount) { f.answer = afford(parseFloat(String(f.amount).replace(/[£,\s]/g, "")), id); var ans = document.getElementById("nAffordAns"); if (ans) ans.innerHTML = f.answer; } };
      ACT.nAfford = function () {
        var f = S.ui.afford = S.ui.afford || {}, el = document.getElementById("nAffordAmt"); f.amount = el ? el.value : ""; var amt = parseFloat(String(f.amount).replace(/[£,\s]/g, ""));
        if (!(amt > 0)) { A.toast("Type how much it costs"); return; }
        if (!f.budget) { var pc = check(), st = B.budgetState(db(), me(), pc.period); f.budget = Object.keys(st)[0]; }
        f.answer = afford(amt, f.budget); var ans = document.getElementById("nAffordAns"); if (ans) ans.innerHTML = f.answer; else render();
      };
      ACT.nAffordOpen = function () { var f = S.ui.afford = S.ui.afford || {}; f.answer = ""; f.amount = ""; A.openSheet(affordForm(check(), db(), me())); setTimeout(function () { var el = document.getElementById("nAffordAmt"); if (el) el.focus(); }, 60); };
      ACT.nSpare = function () {
        var d = db(), p = me(), pc = check(), main = B.mainOf(d, p), r = pc.accounts.filter(function (x) { return x.id === main; })[0]; if (!r) return;
        var outs = pc.moves.filter(function (m) { return m.from === main; }), ins = pc.moves.filter(function (m) { return m.to === main; });
        var rows = "<tr><td>In " + E(r.name) + (r.read ? '<span class="sub">From your bank</span>' : "") + "</td><td>" + M(r.has) + "</td></tr>" +
          r.needs.filter(function (n) { return n.kind !== "save"; }).reduce(function (acc, n) {
            var k = /1p|challenge/i.test(n.what) ? "1p saving challenge until payday" : n.kind === "in" ? n.what : n.what;
            var hit = acc.filter(function (x) { return x.k === k; })[0]; if (hit) hit.v += n.amount; else acc.push({k: k, v: n.amount, in: n.kind === "in"}); return acc;
          }, []).map(function (x) { return "<tr><td>" + E(x.k) + "</td><td>" + (x.v < 0 ? "+" + M(-x.v) : "−" + M(x.v)) + "</td></tr>"; }).join("") +
          ins.filter(function (m) { return m.kind === "in"; }).map(function (m) { return "<tr><td>Back from " + E(short(d, m.from)) + "</td><td>+" + M(m.amount) + "</td></tr>"; }).join("") +
          outs.filter(function (m) { return !/^Spare money/.test((m.why[0] || {}).what || ""); }).map(function (m) { return "<tr><td>To " + E(short(d, m.to)) + "</td><td>−" + M(m.amount) + "</td></tr>"; }).join("") +
          '<tr class="tot"><td>Spare</td><td>' + M(pc.spare) + "</td></tr>";
        A.openSheet("<h2>How " + M(pc.spare) + " spare is worked out</h2>" + '<table class="n-ledger">' + rows + "</table>" +
          '<p class="n-quiet">Money coming in counts only from the day it lands, so the spare figure is what you can use without Main ever running short before payday.' + (pc.saved ? " Budgie suggests saving it: it's in the moves." : "") + "</p>" +
          '<div class="two fit" style="margin-top:12px">' + btn("Close", "sheetclose", "", "ghost") + "</div>");
      };
      ACT.nWhy = function () {
        var d = db(), pc = check();
        var body = pc.moves.map(function (m) {
          var r = pc.accounts.filter(function (x) { return x.id === (m.kind === "out" ? m.to : m.from); })[0];
          return '<h3 style="margin:14px 0 2px;font-size:16px">' + E(short(d, m.from)) + " to " + E(short(d, m.to)) + ", " + M(m.amount) + "</h3>" +
            (r ? '<p class="n-quiet" style="margin:0">' + E(r.name) + " has " + M(r.has) + " and needs " + M(r.role === "main" ? r.keep : r.need) + " until payday.</p>" + (r.needs.length ? ledger(r) : "") : "");
        }).join("");
        A.openSheet("<h2>Why these moves</h2>" + body + '<div class="two fit" style="margin-top:14px">' + btn("Close", "sheetclose", "", "ghost") + "</div>");
      };
      ACT.nMovesDone = function () {
        var pc = check(), d = db(), p = me(), bank = pc.accounts.some(function (r) { return r.bank; });
        var w = S.ui.nowDone = {at: Date.now()}; pc.moves.forEach(function (m) { w[m.from + ">" + m.to + ">" + m.amount] = true; });
        if (bank && !S.prefs.demo) {
          S.ui.nowWaiting = true; render(); A.toast("Checking with your bank…");
          A.bankCall("bank.syncNow", {}).then(function () { return A.sync(false); }, function () {}).then(function () { S.ui.nowWaiting = false; S.ui.nowDone = null; render(); });
        } else {
          // (no bank reads these accounts: the moves are saved, so the balances follow)
          var batch = A.newId("chk");
          pc.moves.forEach(function (m, i) { A.put("moves", {id: batch + "-" + i, date: today(), person: p, from: m.from, to: m.to, amount: m.amount, key: "check:" + today() + ":" + m.from + ":" + m.to, batch: batch}, true); });
          S.ui.nowDone = null; render(); A.toast("Saved");
        }
      };
      ACT.nCheckinDone = function () {
        var w = checkins(), k = isoWeek(today()); if (w.indexOf(k) < 0) w.push(k);
        A.setting("checkin.weeks", JSON.stringify(w.slice(-60))); go("today"); A.toast("Checked in for this week");
      };
    }
  };
})();
