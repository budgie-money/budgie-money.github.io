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
      // (the old home screen isn't one of Budgie 2's screens: its moves came from the old To do, so it asked for different
      // moves from Home, and its "I've done these" saved them. The old layout, a tap away in More, still has it)
      // Money's Pots button opens the Pots tab: one list of what each pot has and needs, from the pot check, never the old
      // "should be … after To do" figures beside it (they come from the old To do, so the two disagreed)
      var oldCTab = ACT.cTab, oldMoney = V.money;
      if (oldCTab) ACT.cTab = function (v) { if (v === "pots") { S.ui.cMoney = "budget"; go("pots"); return; } return oldCTab(v); };
      if (oldMoney) V.money = function () { if (S.ui.cMoney === "pots") S.ui.cMoney = "budget"; return oldMoney.apply(this, arguments); };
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
      // the person's own word for a pot ("pot", or "Space" at Starling), as they and their bank write it, mid-sentence too
      // (so "every Space" next to "Rent & bills Space" and the Spaces tab, never a mix of the two)
      var pw = function (plural) { return A.potWord ? A.potWord(plural) : plural ? "pots" : "pot"; };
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
      // a payment out, by name; a repayment says what it's for ("Pay Ethan back: Sofa"), so two IOUs never read the same
      // what's still to go of something going out: a repayment part-paid already has only the rest to come (as the pot
      // check and the lender's own Plan have it)
      // your share of a payment (all of it, unless it's split with your partner or part of an IOU)
      var share = function (d, p, x) { return B.myShare ? B.round(B.myShare(d, p, x)) : +x.amount || 0; };
      var outLeft = function (r) { return B.round(r.kind === "loan" && r.left !== undefined && r.left !== null && r.left !== "" ? +r.left : +r.amount || 0); };
      var outName = function (r) { return r.kind === "loan" && r.category ? r.name + ": " + r.category : r.name; };
      var check = function () { var d = db(), p = me(); return d && p ? B.potCheck(d, p, today()) : null; };

      var css = document.createElement("style");
      css.textContent = [
        // the status line: one plain sentence that says where you stand
        ".n-hero{--st:var(--accent);margin:6px 0 14px;padding:20px 18px 16px;border-radius:var(--radius);background:color-mix(in srgb,var(--st) 13%,var(--card));border:1px solid color-mix(in srgb,var(--st) 32%,var(--card))}",
        ".n-hero.n-ok{--st:var(--good)}.n-hero.n-bad{--st:var(--bad)}",
        ".n-hero h2{font-family:var(--display);font-size:30px;line-height:1.08;letter-spacing:-.6px;font-weight:800;margin:0;color:var(--ink)}",
        ".n-hero p{margin:8px 0 0;color:var(--muted);font-size:15px;line-height:1.45}",
        ".n-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,7em),1fr));gap:8px;margin-top:16px}",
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
        // (with big text on a narrow phone, an amount goes under its line rather than past the edge of the screen)
        ".card:has(.n-ledger),.sheet:has(.n-ledger),.n-steps .d:has(> .n-ledger),.card:has(> .n-pays),.sheet:has(.n-pays),.card:has(> .n-ars),.card:has(> .n-afford){container-type:inline-size}@container (max-width:15em){.n-ars .n-ar{grid-template-columns:minmax(0,1fr)}body .n-ars .n-ar>*{grid-column:1 / -1}.n-ars .n-ar .v{text-align:left}.n-afford{flex-wrap:wrap}.n-afford input{flex-basis:100%}.n-pays .n-pay .k{white-space:normal;overflow-wrap:anywhere}.n-ledger tr{display:flex;flex-wrap:wrap;justify-content:space-between;column-gap:12px;border-top:1px solid var(--line2)}.n-ledger tr:first-child{border-top:0}.n-ledger td{border-top:0!important}.n-ledger td:last-child{padding-left:0;margin-left:auto}}",
        ".n-ledger .sub{display:block;font-size:12.5px;color:var(--muted)}.n-ledger tr:first-child td{border-top:0}.card>.n-ledger:first-child{margin-top:-4px}",
        // spending money
        ".n-spend{margin-top:4px}",
        ".n-sp{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:2px 12px;width:100%;border:0;border-top:1px solid var(--line2);background:none;padding:12px 0;text-align:left;color:inherit;font:inherit}",
        ".n-sp:first-child{border-top:0}.n-sp .k{font-weight:700;font-size:15.5px}.n-sp .v{font-family:var(--display);font-size:21px;font-weight:700;letter-spacing:-.3px;grid-row:span 2;text-align:right}",
        ".n-sp .s{font-size:13px;color:var(--muted)}.n-sp.over .v{color:var(--bad)}",
        // pots screen
        ".n-pot{padding:14px 0;border-top:1px solid var(--line2)}.n-pot:first-child{border-top:0}.n-pot .top{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 12px;align-items:baseline}",
        ".n-pot .nm{font-weight:700;font-size:16px}.n-pot .has{font-family:var(--display);font-size:20px;font-weight:700}",
        ".n-bar{position:relative;height:10px;border-radius:6px;background:var(--track);margin:10px 0 8px;overflow:visible}.n-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:6px;background:var(--good)}",
        ".n-bar.short i{background:var(--bad)}.n-bar.extra i,.n-bar.due i{background:var(--accent)}.n-bar b{position:absolute;top:-4px;bottom:-4px;width:2px;background:var(--ink)}",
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
        ".n-steps .btn{margin-top:10px}.n-steps .n-wk{margin-top:4px;font-size:14px}.n-steps .n-wk td{color:var(--muted);padding:5px 0}",
        ".n-quiet{color:var(--muted);font-size:14px;line-height:1.45;margin:8px 0 0}",
        ".n-tag{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);border-radius:999px;padding:6px 12px;font-size:14px;font-weight:600;background:var(--card)}",
        "#main > .n-h:first-child{margin-top:8px}.n-group .card{padding:4px 16px}.n-group .n-h{margin-top:22px}.n-group:first-child .n-h{margin-top:8px}",
        ".n-link{display:grid;grid-template-columns:40px minmax(0,1fr) 18px;gap:14px;align-items:center;width:100%;padding:11px 0;border:0;border-top:1px solid var(--line2);background:none;text-align:left;color:var(--ink);font:inherit}",
        ".n-link:first-child{border-top:0}.n-link .what{display:block;font-weight:700;font-size:15.5px;line-height:1.3}.n-link .why{display:block;font-size:13.5px;color:var(--muted);line-height:1.35;margin-top:1px}",
        ".n-ic{width:40px;height:40px;border-radius:12px;display:flex;align-items:center;justify-content:center;color:var(--gc);background:color-mix(in srgb,var(--gc) 15%,var(--card))}.n-link .cv{color:var(--muted);display:flex}",
        // the areas: what's left, and spent against an even pace (the line)
        ".n-ars{margin-top:2px}.n-ar{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 12px;align-items:baseline;width:100%;border:0;border-top:1px solid var(--line2);background:none;padding:12px 0;text-align:left;color:inherit;font:inherit}",
        ".n-ar:first-child{border-top:0}.n-ar .k{font-weight:700;font-size:15.5px}.n-ar .v{font-family:var(--display);font-weight:700;font-size:20px;text-align:right;font-variant-numeric:tabular-nums}",
        ".n-ar .bar{grid-column:1 / 3;position:relative;height:10px;border-radius:6px;background:var(--track);margin:4px 0 2px}.n-ar .bar i{position:absolute;left:0;top:0;bottom:0;border-radius:6px;background:var(--good)}",
        ".n-ar .bar b{position:absolute;top:-4px;bottom:-4px;width:2px;margin-left:-1px;background:var(--ink);border-radius:1px;box-shadow:0 0 0 1.5px var(--card)}",
        ".n-ar.fast .bar i{background:var(--warn)}.n-ar.over .bar i{background:var(--bad)}.n-ar.over .v{color:var(--bad)}",
        ".n-ar .s{font-size:13px;color:var(--muted)}.n-ar .s.r{text-align:right}.n-ar.over .s:not(.r){color:var(--bad);font-weight:700}body.easy .n-ar .s{grid-column:1 / 3}",
        // latest payments
        ".n-pays{margin-top:2px}.n-pay{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 12px;align-items:baseline;width:100%;border:0;border-top:1px solid var(--line2);background:none;padding:11px 0;text-align:left;color:inherit;font:inherit}",
        ".n-pay:first-child{border-top:0}.n-pay .k{font-weight:600;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.n-pay .v{font-family:var(--display);font-weight:700;font-size:16px;text-align:right}",
        ".n-pay .s{font-size:13px;color:var(--muted)}.n-pay .s.r{text-align:right;white-space:nowrap}",
        ".n-pay .n-w{display:inline-block;padding:1px 8px;border-radius:999px;background:var(--soft);color:var(--ink);font-weight:600;font-size:12.5px}.n-pay .n-w.g{background:transparent;border:1px dashed var(--line)}",
        ".n-pay.none .n-w{background:color-mix(in srgb,var(--warn) 18%,var(--card));border:0}",
        ".n-picks{display:flex;flex-direction:column;gap:8px;margin-top:6px}.n-pick{display:flex;justify-content:space-between;gap:12px;width:100%;padding:13px 14px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:inherit;font-weight:600;text-align:left}",
        ".n-pick span:last-child{color:var(--muted);font-weight:500}.n-pick[aria-pressed=true]{border:2px solid var(--accent);background:var(--soft)}.n-pick[aria-pressed=true] span:first-child:before{content:'\\2713\\00a0' / '';color:var(--accent);font-weight:800}",
        // an IOU in plain words
        ".n-fact small{display:block;margin-top:2px;font-size:12.5px;font-weight:600;color:var(--muted)}",
        ".n-sub{margin:2px 0 4px;color:var(--muted);font-size:13.5px;line-height:1.4}",
        ".n-h3{font-size:16px;font-weight:700;margin:16px 0 0}",
        ".n-iou{display:block;width:100%;text-align:left;color:inherit;font:inherit}.n-st{display:inline-block;max-width:100%;margin-top:6px;font-size:13px;font-weight:700;padding:3px 10px;border-radius:999px;background:color-mix(in srgb,var(--good) 12%,var(--card));color:color-mix(in srgb,var(--good) 78%,var(--ink))}",
        ".n-st.bad{background:color-mix(in srgb,var(--bad) 12%,var(--card));color:color-mix(in srgb,var(--bad) 78%,var(--ink))}",
        ".row2{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px;margin-top:6px}.row2 b{font-family:var(--display);font-size:26px;font-weight:800;letter-spacing:-.4px}.row2 span{color:var(--muted);font-size:14px}",
        // payday jobs, one line
        ".n-jobs{display:flex;flex-direction:column;gap:2px;width:100%;text-align:left;color:inherit;font:inherit;border-left:4px solid var(--accent)}.n-jobs .k{font-weight:700;font-size:15.5px}.n-jobs .s{font-size:13.5px;color:var(--muted)}",
        ".n-jobs.bad{border-left-color:var(--bad)}",
        // one area's chart
        ".n-chart{width:100%;height:auto;margin-top:8px;overflow:visible}.n-chart .cap{stroke:var(--muted);stroke-opacity:.55;stroke-width:2;stroke-dasharray:5 4}.n-chart .pace{stroke:var(--muted);stroke-width:1.5;stroke-dasharray:2 4}",
        ".n-chart .act{fill:none;stroke:var(--accent);stroke-width:3;stroke-linejoin:round;stroke-linecap:round}.n-chart.over .act{stroke:var(--bad)}.n-chart .dot{fill:var(--accent)}.n-chart.over .dot{fill:var(--bad)}",
        ".n-chart text{font-size:13px;fill:var(--muted);font-family:inherit}",
        ".n-axis{display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;font-size:13px;color:var(--muted);margin:2px 0 0}.n-axis span:last-child{text-align:right}",
        ".n-fact .nw{white-space:nowrap}body.easy .n-fact b{font-size:clamp(14px,4.6vw,19px)}",
        ".n-legend{display:flex;flex-wrap:wrap;gap:4px 14px;margin:8px 0 0;font-size:13px;color:var(--muted)}.n-legend span{white-space:nowrap}",
        ".n-key{display:inline-block;width:14px;height:0;border-top:3px solid var(--accent);vertical-align:middle;margin:0 6px 0 0}.n-key.pace{border-top:2px dotted var(--muted)}.n-key.cap{border-top:2px dashed color-mix(in srgb,var(--muted) 55%,transparent)}",
        ".n-more{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;min-height:44px;margin-top:6px;padding:10px 0 0;border:0;border-top:1px solid var(--line2);background:none;color:var(--accent);font:inherit;font-weight:700;font-size:15px}"
      ].join("");
      document.head.appendChild(css);

      // a move counts as done for a while after "Done in my bank" (the bank shows it at its next read)
      function done(m) { var w = S.ui.nowDone || {}; return !!w[m.from + ">" + m.to + ">" + m.amount] && Date.now() - w.at < 20 * 60000; }
      // the moves still to make. A tidy one (money spent from Main, given back from its pot) changes nothing that's short:
      // Main has what it needs without it and the next payday's top-up counts it, so Home never asks for it. It waits for
      // the weekly check-in and Pots, where it's said as a "when you like"
      var tidyTotal = function (pc) { return B.round(openMoves(pc, true).filter(function (m) { return m.tidy; }).reduce(function (t, m) { return t + m.amount; }, 0)); };
      var openMoves = function (pc, all) { return pc ? pc.moves.filter(function (m) { return !done(m) && (all || !m.tidy); }) : []; };

      // ---------- the next seven days: what goes out and what comes in ----------
      function weekCard(d, p, span, bare) {
        var end = B.addDays(today(), span || 8), lines = [];
        B.outgoings(d, p, {start: today(), next: end}, today()).forEach(function (r) { if (r.kind !== "payment" && r.status !== "paid" && r.status !== "skipped" && r.date >= today() && r.date < end && outLeft(r) > 0.004) lines.push({what: outName(r), amount: outLeft(r), date: r.date, kind: "out"}); });
        d.income.forEach(function (i) { if (i.person !== p) return; B.occurrences(d, i, today(), end).forEach(function (o) { if (!o.paid && !o.skipped) lines.push({what: i.name, amount: -o.amount, date: o.date, kind: "in"}); }); });
        d.transfers.forEach(function (t) { if (t.to !== p || t.from === p) return; B.occurrences(d, t, today(), end).forEach(function (o) { if (!o.paid && !o.skipped) lines.push({what: (A.person(t.from).name || "") + "'s " + String(t.name || "payment").toLowerCase(), amount: -o.amount, date: o.date, kind: "in"}); }); });
        // (repayments coming in; the ones you make are payments out above, listed once)
        (B.loans ? B.loans(d, p, today()) : []).forEach(function (l) { if (l.lender !== p) return; (l.plan || []).forEach(function (r) { if (!r.paid && r.date >= today() && r.date < end) lines.push({what: (A.person(l.borrower).name || "") + " pays you back: " + l.name, amount: -(r.left || r.amount), date: r.date, kind: "in"}); }); });
        lines.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
        lines = collapse(lines);
        var rows = lines.map(function (n) { return "<tr><td>" + E(n.what) + '<span class="sub">' + (n.many ? "Every day" : day(n.date)) + "</span></td><td>" + (n.amount < 0 ? "+" + M(-n.amount) : "−" + M(n.amount)) + "</td></tr>"; }).join("");
        var body = rows ? '<table class="n-ledger">' + rows + "</table>" : '<p class="n-quiet">Nothing going out or coming in.</p>';
        return A.card(bare ? body : '<div class="n-head"><h2>The next seven days</h2></div>' + body);
      }

      // ---------- the moves ----------
      function movesCard(pc, d, inSheet, all) {
        var need = openMoves(pc), list = all || !need.length ? openMoves(pc, true) : need, every = list.some(function (m) { return m.tidy; }) ? "all" : "";
        if (!list.length || pc.waiting) return "";
        var rows = list.map(function (m) {
          var why = m.tidy ? "Paid from Main. It can go back when you like." : (m.why || []).map(function (w) { return w.what; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(". ");
          return '<li><span class="ft">' + E(short(d, m.from)) + ' <span>to</span> ' + E(short(d, m.to)) + '</span><span class="am">' + M(m.amount) + "</span>" + (why ? '<span class="wy">' + E(why) + "</span>" : "") + "</li>";
        }).join("");
        var bank = B.bankSees(pc), first = "";
        var body = '<h2>' + (list.length === 1 ? "The move" : "The moves") + "</h2>" + first + '<ol class="n-moves">' + rows + "</ol>" +
          // (the order only matters for the moves that are needed: tidy ones can be done whenever)
          '<p class="n-quiet">' + (list.filter(function (m) { return !m.tidy; }).length > 1 ? "In this order, so the money's in Main before it goes out again. " : "") + (bank ? "When your bank shows them, they're done. Nothing to tick." : "") + "</p>";
        if (inSheet) return body + '<button type="button" class="n-more" data-a="nWhy">Why these moves?</button>' +
          '<div class="two fit" style="margin-top:8px">' + btn(bank ? "Done in my bank" : list.length === 1 ? "I've done it" : "I've done these", "nMovesDone", every, "") + btn("Close", "sheetclose", "", "ghost") + "</div>";
        return A.card(body + '<div class="two fit" style="margin-top:12px">' + btn(bank ? "Done in my bank" : list.length === 1 ? "I've done it" : "I've done these", "nMovesDone", every, "") + btn("Why?", "nWhy", "", "ghost") + "</div>");
      }

      // ---------- can I afford it ----------
      function affordForm(pc, d, p) {
        // (the same areas Home shows, a "whatever is left" one to spend from too, with your spending money first chosen)
        var list = areas(d, p).tiles, f = S.ui.afford = S.ui.afford || {};
        if ((!f.budget || !list.some(function (x) { return x.id === f.budget; })) && list.length) f.budget = defaultArea(list).id;
        var opts = list.map(function (b) { return '<option value="' + E(b.id) + '"' + (f.budget === b.id ? " selected" : "") + ">" + E(b.name) + "</option>"; }).join("");
        return '<h2>Can I afford it?</h2><div class="n-afford"><input id="nAffordAmt-m" inputmode="decimal" placeholder="£0.00" aria-label="How much" value="' + E(f.amount || "") + '">' + btn("Check", "nAfford", "", "") + '</div>' +
          (list.length > 1 ? '<label class="n-from"><span>Out of</span><select id="nAffordB-m" aria-label="Out of which budget">' + opts + "</select></label>" : "") + '<div id="nAffordAns-m">' + (f.answer || "") + "</div>" +
          '<div class="two fit" style="margin-top:14px">' + btn("Close", "sheetclose", "", "ghost") + "</div>";
      }
      // ---------- needs you: everything else that wants a decision ----------
      function needsYou(d, p) {
        var items = [];
        var pc0 = check(), hasMoves = pc0 && !pc0.waiting && openMoves(pc0).length > 0;
        // (payments from the bank file themselves: they're on Home to change in one tap, never a list to work through)
        var unfiled = (A.reviewRows ? A.reviewRows() : []).filter(function (x) { return !x.budget && +x.amount > 0 && !x.billId; });
        if (unfiled.length && !hasMoves) items.push(['<b>' + unfiled.length + (unfiled.length === 1 ? " payment" : " payments") + "</b> Budgie couldn't place", "nPay", unfiled[0].id, "Choose"]);
        // (the figures Budgie guessed when it was set up: one quiet line, never a sheet that pops up over Home)
        // (a Lifetime ISA or cash ISA due its monthly look is its own line, by name: it's no guess from setting up)
        var guessed = []; try { guessed = (B.checks(d, p, today()) || []).filter(function (c) { return c && c.text; }); } catch (e) { guessed = []; }
        var monthly = guessed.filter(function (c) { return /^(lisa|isa)-month-/.test(String(c.id)); }), worth = [];
        guessed = guessed.filter(function (c) { return monthly.indexOf(c) < 0; });
        monthly.forEach(function (c) { var n = B.accName(d, c.value); if (n && worth.indexOf(n) < 0) worth.push(n); });
        if (guessed.length && !S.prefs.demo) items.push(["<b>" + (guessed.length === 1 ? "One figure" : guessed.length + " figures") + "</b> Budgie guessed when it was set up", "go", "checks", "Check"]);
        if (worth.length && !S.prefs.demo) items.push(["Time to update what's in " + worth.map(function (n, i) { return (i ? (i === worth.length - 1 ? " and " : ", ") : "") + "<b>" + E(n) + "</b>"; }).join(""), "go", "checks", "Update"]);
        var pc = pc0;
        // (a repayment opens its own IOU, where it can be marked as paid; anything else opens the payments)
        var loanIds = {}; (d.loans || []).forEach(function (l0) { if (!l0.deleted) loanIds[l0.id] = true; });
        if (pc && !pc.waiting) pc.accounts.forEach(function (r) { r.needs.forEach(function (n) { if (n.late) items.push(["<b>" + E(n.what) + "</b> (" + M(n.amount) + ") was due " + day(n.date) + " and " + (banked() ? "your bank hasn't shown it" : "it isn't marked as paid") + ". Still to pay?", loanIds[n.item] ? "nIou" : "go", loanIds[n.item] ? n.item : "payments", "See"]); }); });
        // (an account at the bank with money in it that isn't matched to one in Budgie: its money and the moves in and out
        // of it are counted nowhere, so the moves and the Monthly check are out by that much until it's matched)
        // (the bank's first current account stands for Main until it's matched, as the bank feed reads it, so it isn't one)
        // (the Bank screen's fresh status when it's been read, else what the sheet sent with the sync: Home knows either way)
        var loose;
        if (S.bank && !S.bank.err && S.bank.accounts) {
          var bankAccs = S.bank.connected ? S.bank.accounts : [], primary = (bankAccs.filter(function (x) { return x.kind === "main"; })[0] || {}).extId;
          loose = bankAccs.filter(function (x) { return (x.mappedTo === null || x.mappedTo === undefined) && x.extId !== primary && Math.abs(+x.balance || 0) >= 1; });
        } else loose = (S.data && Array.isArray(S.data.bankLoose) && S.data.bankLoose) || [];
        if (!S.prefs.demo) loose.forEach(function (x) { items.push(["<b>" + E(x.name) + "</b> (" + M(Math.abs(+x.balance)) + ") is at your bank but not in Budgie", "go", "bank", "Match"]); });
        // (something in the Google Sheet itself to put right by hand, a row pasted in twice say: one line, and the sheet says
        // what each one is and what to do)
        var fixes = (S.data && Array.isArray(S.data.sheetIssues) && S.data.sheetIssues) || [];
        if (fixes.length && !S.prefs.demo) items.push(["<b>Your Google Sheet</b> has " + (fixes.length === 1 ? "one thing" : fixes.length + " things") + " to put right", "nSheetFix", "", "See"]);
        // (an IOU paid back a few pennies over, the last standing order at the usual amount say: what's to give back, once,
        // with a tap for when it's done, as Money owed says)
        (B.loans ? B.loans(d, p, today()) : []).forEach(function (l) {
          if (!(l.left < -0.004)) return; var other = A.person(l.lender === p ? l.borrower : l.lender).name || "your partner";
          items.push([(l.lender === p ? "Give <b>" + M(-l.left) + "</b> back to " + E(other) : "<b>" + E(other) + "</b> gives you " + M(-l.left) + " back") + ": " + E(l.name) + " was paid back " + M(-l.left) + " over", "nIouBack", l.id, "Done"]);
        });
        if (!items.length) return "";
        return A.card("<h2>Needs you</h2>" + '<div class="list">' + items.map(function (x) { return '<div class="li"><span class="grow"><span class="what" style="font-weight:500">' + x[0] + '</span></span><button type="button" class="btn sm ghost" data-a="' + x[1] + '" data-v="' + E(x[2]) + '">' + E(x[3]) + "</button></div>"; }).join("") + "</div>");
      }

      // ---------- the weekly check-in ----------
      var isoWeek = function (iso) { var d = new Date(iso + "T12:00:00Z"), t = new Date(d); t.setUTCDate(d.getUTCDate() + 3 - (d.getUTCDay() + 6) % 7); var y = new Date(Date.UTC(t.getUTCFullYear(), 0, 4)); return t.getUTCFullYear() + "-" + String(1 + Math.round(((t - y) / 864e5 - 3 + (y.getUTCDay() + 6) % 7) / 7)).padStart(2, "0"); };
      function checkins() { try { var w = JSON.parse(A.getSetting("checkin.weeks", "[]")); return Array.isArray(w) ? w.filter(function (x) { return typeof x === "string"; }) : []; } catch (e) { return []; } }
      V.checkin = function () {
        var d = db(), p = me(), pc = check(), rv = A.reviewRows ? A.reviewRows() : [], moves = openMoves(pc, true);
        var end = B.addDays(today(), 7), bills = [];
        B.outgoings(d, p, {start: today(), next: end}, today()).forEach(function (r) { if (r.kind !== "payment" && r.status !== "paid" && r.status !== "skipped" && r.date >= today() && r.date < end && outLeft(r) > 0.004) bills.push({what: outName(r), amount: outLeft(r), date: r.date}); });
        bills.sort(function (a, b) { return a.date < b.date ? -1 : 1; }); bills = collapse(bills);
        // (the moves and the week ahead are short lists, one line each with its amount, not one long sentence)
        var cap1 = function (t) { return t.charAt(0).toUpperCase() + t.slice(1); };
        var list = function (rows) { return '<table class="n-ledger">' + rows.map(function (r) { return "<tr><td>" + E(r[0]) + (r[1] ? '<span class="sub">' + E(r[1]) + "</span>" : "") + "</td><td>" + E(r[2]) + "</td></tr>"; }).join("") + "</table>"; };
        var steps = [
          {ok: true, t: "Payments are filed for you", d: E("Anything in the wrong place? Tap it on Home to move it."), b: ""},
          {ok: !moves.length, t: moves.length ? (moves.length === 1 ? "Make one move" : "Make " + moves.length + " moves") : "No moves needed", d: moves.length ? list(moves.map(function (m) { return [short(d, m.from) + " to " + short(d, m.to), "", B.money(m.amount)]; })) : E("Every " + pw() + " has what it needs."), b: moves.length ? btn("See the moves", "nMoves", "all", "") : ""},
          {ok: true, t: "The week ahead", d: bills.length ? list(bills.map(function (n) { return [n.what, n.many ? "Every day" : cap1(when(n.date).replace(/^on /, "")), B.money(n.amount)]; })) : E("No bills in the next seven days."), b: ""}
        ];
        var html = '<ol class="n-steps">' + steps.map(function (s, i) { return '<li class="' + (s.ok ? "done" : "") + '"><span class="ck">' + (s.ok ? "✓" : i + 1) + '</span><div><div class="t">' + E(s.t) + '</div><div class="d">' + s.d + "</div>" + s.b + "</div></li>"; }).join("") + "</ol>";
        return A.card(html) + '<div class="two fit" style="margin:14px 0">' + btn("Done for this week", "nCheckinDone", "", "") + "</div>";
      };
      A.TITLES.checkin = function () { return ["Weekly check-in", "Two minutes, once a week"]; };

      // ---------- Home: am I OK? ----------
      // the spending areas (budgets you spend from), as the engine's Today works them out, with what carried over
      function areas(d, p) {
        var t = B.today(d, p, today()), per = B.periodAt(d, p, today()), st = B.budgetState(d, p, per), pc = null;
        try { pc = check(); } catch (e) { pc = null; }
        // what isn't in your accounts yet but the moves bring over (from savings, say) still counts: only when even the
        // moves can't cover it is what's left cut to the money that's really there
        var covered = pc && !pc.waiting && !(pc.short > 0.004), arriving = false;
        // (a "whatever is left" budget you spend from, fun say, is one of them: the engine's Today only has those that are
        // spending, never one that's saved)
        var tiles = t.tiles.filter(function (x) { return /^(daily|weekly|oneoff|remainder)$/.test(x.mode || "daily") && (x.amount > 0.004 || x.spent > 0.004 || x.planLeft > 0.004); }).map(function (x) {
          var y = Object.assign({}, x, {name: String(x.name).replace(/ \(what's left\)/, ""), carry: ((st[x.id] || {}).carryIn) || 0});
          // (the engine says when part of what's left comes with moves Pots still asks for)
          if (x.arriving > 0.004) arriving = true;
          if (covered && x.planLeft !== undefined && x.notThere > 0.004) {
            // (it only "arrives with the moves" when there are moves to make: with none, the money is already where
            // it needs to be, and Pots says so, so nothing is said about it arriving)
            if (openMoves(pc).length) arriving = true;
            y.left = x.planLeft;
            if (y.mode === "remainder") y.amount = B.round(x.spent + x.planLeft);
            if (y.mode === "daily" || y.mode === "remainder") y.day = B.round(Math.max(0, y.left) / Math.max(1, B.diff(today(), per.next)));
            if (y.mode === "weekly") { var len = Math.max(1, B.diff(per.start, per.next)), dn = B.diff(per.start, today()) + 1, allowed = Math.min(x.amount, x.amount * 7 / len * Math.ceil(dn / 7)); y.weekLeft = B.round(Math.max(0, Math.min(allowed - x.spent, y.left))); }
          }
          // (a weekly budget's next week, for when this week's is used up: the first one that brings money, so a week
          // gone well over says when there's really more, not just when the next week starts)
          if (y.mode === "weekly") {
            var wl = Math.max(1, B.diff(per.start, per.next)), wa = (+y.amount || 0) * 7 / wl, wn = wa > 0.004 ? Math.floor(((+y.spent || 0) + 0.005) / wa) : 0;
            var wk = B.addDays(per.start, 7 * Math.max(Math.ceil((B.diff(per.start, today()) + 1) / 7), wn)); if (wa > 0.004 && wk < per.next) y.nextWeek = wk;
          }
          return y;
        });
        // (what covered going over: the engine's Unplanned takes it from what it has left)
        var nameOf = {}; tiles.forEach(function (x) { nameOf[x.id] = x.name; });
        // (which areas are spending fast, by the engine's one rule, for the headline and each area's line alike)
        var fastR = {}; (B.fastAreas ? B.fastAreas(d, p, today()) : []).forEach(function (f, i) { fastR[f.id] = i + 1; });
        tiles.forEach(function (x) { if (fastR[x.id] && x.left > 0.004) { x.fast = true; x.fastRank = fastR[x.id]; } });
        tiles.forEach(function (x) { if (x.covered > 0.004) x.coverName = nameOf[x.coveredBy] || "Unplanned"; });
        var left = B.round(tiles.reduce(function (s0, x) { return s0 + Math.max(0, x.left); }, 0));
        return {t: t, per: per, tiles: tiles, left: left, arriving: arriving, days: Math.max(1, B.diff(today(), per.next))};
      }
      var unplannedOf = function (ar) { return ar.tiles.filter(function (x) { return /unplanned/i.test(x.name); })[0]; };
      // what savings can do about money that's short: only what the fallback pot really has free after the moves, so it
      // never says "it comes out of savings" when there's nothing there
      function fromSavings(pc, d, p, amount) {
        var fb = B.fallbackOf(d, p), r = pc.accounts.filter(function (x) { return x.id === fb; })[0];
        if (!r) return "No savings " + pw() + " is set to cover it.";   // (no fallback: never the empty "If not, it's short.")
        var free = B.round(Math.max(0, r.after !== undefined ? r.after : r.has)), name = nameOf(d, fb);
        if (free >= amount - 0.004) return "If not, it comes out of " + name + ".";
        if (free > 0.004) return name + " has " + M(free) + ", which covers only part of it.";
        return "There's nothing in " + name + " to cover it.";
      }
      function okStatus(pc, d, p, ar) {
        var per = pc.period, days = B.diff(today(), per.next), tiles = ar.tiles, un = unplannedOf(ar);
        var overs = tiles.filter(function (x) { return x.left < -0.004; }).sort(function (a, b) { return a.left - b.left; });
        // (spending fast is the engine's one rule: ahead of an even pace by more than one usual payment, and heading to run
        // out before payday; the one heading furthest over is named)
        var fast = tiles.filter(function (x) { return x.fast; }).sort(function (a, b) { return a.fastRank - b.fastRank; })[0];
        var covers = tiles.filter(function (x) { return x.covered > 0.004; });
        var head, sub, cls, short = !pc.waiting && pc.short > 0.004;
        var todo = pc.waiting ? 0 : openMoves(pc).length;
        var bills = todo ? "Every bill until payday is covered once you make the " + (todo === 1 ? "move." : todo + " moves.") : "Every bill until payday is covered.";
        // (pay due and not in yet: nothing's been checked against it, so nothing is promised; the moves come when it lands)
        if (pc.waiting) bills = "Waiting for your pay to land. Nothing to move until it\u2019s in.";
        var coverLine = covers.length ? (covers.length === 1 ? covers[0].name + " went " + M(covers[0].covered) + " over" : covers.length + " areas went " + M(covers.reduce(function (t0, x) { return t0 + x.covered; }, 0)) + " over") + ", and " + covers[0].coverName + " covered it." : "";
        // (how much from now keeps it on track: a weekly area says it a week, as its own line does, not a day)
        var rate = function (x) { var wk = x.mode === "weekly" && days > 7; return M(Math.max(0, x.left) / Math.max(1, days) * (wk ? 7 : 1)) + (wk ? " a week" : " a day"); };
        var fastLine = fast ? "About " + rate(fast) + " on " + fast.name + " from now keeps it on track." : "";
        // (an area with nothing left isn't "a bit fast": it's used up, or Unplanned covered it, and "£0.00 a day" helps no one)
        // well ahead of an even pace (more than a quarter of the month's money): that's worth the headline
        var veryFast = fast && -fast.pace > 0.25 * Math.max(1, fast.amount);
        if (short) {
          head = M(pc.short) + " short before payday"; cls = "n-bad";
          // (whole sentences, the calm one first: what it means, then what helps)
          // (Left to spend beside it is already cut by just this much, so the two figures are one story: say so)
          var spend0 = B.round(ar.left - (un ? Math.max(0, un.left) : 0));
          // (money your partner owes you, for a split payment you paid or an IOU you paid back over, isn't counted as
          // coming in, so it can be the very reason you're short: said, so "short" never reads as wrong beside it)
          var qn = A.partner() ? A.person(A.partner()).name || "" : "", back = 0;
          if (qn) { back = B.between(d, p, today()).owedToMe; (B.loans ? B.loans(d, p, today()) : []).forEach(function (l) { if (l.left < -0.004 && l.borrower === p && l.lender === A.partner()) back += -l.left; }); back = B.round(back); }
          var backLine = back > 0.004 ? qn + " owes you " + M(back) + ". When " + qn + " pays it back, that covers " + (back >= pc.short - 0.004 ? "it." : M(back) + " of it.") : "";
          sub = (todo ? "This is after the " + (todo === 1 ? "move" : "moves") + ". " : "") + (spend0 > 0.004 ? "Left to spend already takes it off, so keep to that until payday. " : "There\u2019s nothing left to spend until payday. ") + (back >= pc.short - 0.004 ? backLine : (backLine ? backLine + " " : "") + fromSavings(pc, d, p, B.round(pc.short - back)));
        } else if (overs.length) {
          var o = overs[0], by = -o.left;
          // (what's still over is what Unplanned couldn't cover: the engine has already taken what it could)
          head = o.name + " is " + M(by) + " over"; cls = "n-bad";
          sub = (un ? "Unplanned can't cover it all. " : "") + "Spend less elsewhere to cover it. " + fromSavings(pc, d, p, by);
          if (overs.length > 1) sub += " " + (overs.length - 1 === 1 ? "One other area is" : (overs.length - 1) + " other areas are") + " over too.";
        } else if (veryFast) {
          head = "A bit fast on " + fast.name; cls = "n-act";
          sub = "You've spent " + M(fast.spent) + " of " + M(fast.amount) + ". About " + rate(fast) + " from now keeps it on track." + (coverLine ? " " + coverLine : "");
        } else if (covers.length) {
          // gone over somewhere, and Unplanned covered it: that's what it's for, so you're OK
          head = "You're OK"; cls = "n-ok";
          sub = coverLine + (fast ? " " + fastLine : " " + bills);
        } else if (fast) {
          head = "A bit fast on " + fast.name; cls = "n-act";
          sub = "You've spent " + M(fast.spent) + " of " + M(fast.amount) + ". About " + rate(fast) + " from now keeps it on track.";
        } else {
          head = "You're on track"; cls = "n-ok"; sub = bills;
        }
        var pay = days <= 0 ? "Today" : days === 1 ? "Tomorrow" : easy() ? day(per.next) : "In " + days + " days";
        // (waiting for today's pay: payday is today, not the one after it)
        if (pc.waiting) { var late0 = B.diff(per.start, today()); pay = late0 <= 0 ? "Today" : late0 === 1 ? "Yesterday" : day(per.start); }
        var payHtml = E(pay).replace(/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) (.+)$/, '$1<br><span class="nw">$2</span>');
        // Unplanned is the safety net for surprises, so it isn't counted as money to spend: it's shown beside it
        var unLeft = un ? Math.max(0, un.left) : 0, spend = B.round(ar.left - unLeft);
        var facts = '<div class="n-fact"><span>Payday</span><b>' + payHtml + '</b></div><div class="n-fact"><span>Left to spend</span><b>' + M(spend) + "</b>" + (unLeft > 0.004 ? "<small>+ " + M(unLeft) + " Unplanned</small>" : "") + "</div>";
        return '<section class="n-status n-hero ' + cls + '"><h2>' + E(head) + "</h2><p>" + E(sub) + '</p><div class="n-facts n-tags">' + facts + "</div></section>";
      }
      // each area: what's left, and a bar of what's spent against where you'd be by today if you spent evenly
      function areaRow(x) {
        var pct = x.amount > 0 ? Math.min(100, Math.max(0, x.spent / x.amount * 100)) : (x.spent > 0 ? 100 : 0);
        var mark = (x.mode === "daily" || x.mode === "weekly" || x.mode === "remainder") ? x.paceMark : null;
        var state = x.left < -0.004 ? "over" : mark !== null && x.fast ? "fast" : "ok";
        var sub = x.left < -0.004 ? M(-x.left) + " over" : x.covered > 0.004 ? M(x.covered) + " over, " + x.coverName + " covered it" : x.absorbed > 0.004 ? M(x.absorbed) + " used to cover other areas" + (x.carry > 0.004 ? ", " + M(x.carry) + " carried over" : "") : (x.mode === "daily" || x.mode === "remainder") ? M(x.day || 0) + " a day" : x.mode === "weekly" ? ((x.weekLeft || 0) > 0.004 ? M(x.weekLeft) + " left this week" : x.nextWeek ? M(0) + " left this week. More on " + day(x.nextWeek) : M(0) + " left this week") : x.carry > 0.004 ? M(x.carry) + " carried over" : "";
        // (spending fast is said in words too, not only by the bar's colour)
        if (state === "fast" && !(x.covered > 0.004)) sub = "A bit fast. " + sub;
        return '<button type="button" class="n-ar ' + state + '" data-a="nArea" data-v="' + E(x.id) + '"><span class="k">' + E(x.name) + '</span><span class="v">' + M(Math.max(0, x.left)) + "</span>" +
          '<span class="bar" aria-hidden="true"><i style="width:' + pct.toFixed(1) + '%"></i>' + (mark !== null ? '<b style="left:' + Math.min(100, mark) + '%"></b>' : "") + "</span>" +
          // (Easy read keeps to fewer numbers: what's left and the line under it say it all, so not "£60.35 of £300.00" too)
          '<span class="s">' + E(sub) + "</span>" + (easy() ? "" : '<span class="s r">' + M(x.spent) + " of " + M(x.amount) + "</span>") + "</button>";
      }
      function areasCard(ar) {
        if (!ar.tiles.length) return "";
        return A.card('<h2>What\u2019s left in each area</h2><p class="n-sub">The line is where you\u2019d be today, spending evenly.' + (ar.arriving ? " Some of it arrives with the moves." : "") + '</p><div class="n-ars">' + ar.tiles.map(areaRow).join("") + "</div>" + (unplannedOf(ar) || S.prefs.demo ? "" : '<button type="button" class="n-more" data-a="nAddUn">Add an Unplanned budget, for surprises</button>'));
      }
      // can I afford it: the areas it could come from, and what each would have left
      function affordCard(ar) {
        // (once it has answered, which area it's out of can be changed right here, as in More's: a takeaway is Food's
        // money, say, not your spending money. Before that, Home keeps to the amount and Check)
        // (Home's own question, apart from the one in More's sheet)
        var f = S.ui.affordH || {}, list = f.answer && ar ? ar.tiles : [], from = "";
        if (list.length > 1) {
          if (!f.budget || !list.some(function (x) { return x.id === f.budget; })) f.budget = defaultArea(list).id;
          from = '<label class="n-from"><span>Out of</span><select id="nAffordB" aria-label="Out of which budget">' + list.map(function (b) { return '<option value="' + E(b.id) + '"' + (f.budget === b.id ? " selected" : "") + ">" + E(b.name) + "</option>"; }).join("") + "</select></label>";
        }
        return A.card('<h2>Can I afford it?</h2><div class="n-afford"><input id="nAffordAmt" inputmode="decimal" placeholder="£0.00" aria-label="How much" value="' + E(f.amount || "") + '">' + btn("Check", "nAfford", "", "") + "</div>" + from + '<div id="nAffordAns">' + (f.answer || "") + "</div>");
      }
      // One answer to "can I afford it?", wherever it's asked (Home, More, Can I buy this?), from the areas' left as Home
      // shows it: the area it's for (the one chosen, or your spending money), then Unplanned (that's what it's for), then
      // what's spare in Main, then savings. Another area's money (the food shopping) is never used without asking: choose
      // that area and it's the one tried.
      var defaultArea = function (tiles) {
        var un = function (x) { return /unplanned/i.test(x.name); };
        return tiles.filter(function (x) { return !un(x) && /fun|spend/i.test(x.name); })[0] || tiles.filter(function (x) { return !un(x) && (x.mode === "daily" || x.mode === "remainder"); }).sort(function (a, b) { return b.left - a.left; })[0] || tiles.filter(function (x) { return !un(x); })[0] || tiles[0];
      };
      function affordAny(amount, prefer) {
        var d = db(), p = me(), pc = check(), ar = areas(d, p), days = ar.days;
        if (!(amount > 0)) return "";
        var ch = (prefer ? ar.tiles.filter(function (x) { return x.id === prefer; })[0] : null) || defaultArea(ar.tiles), un = unplannedOf(ar);
        if (un === ch) un = null;
        var cool = V.cooldown ? '<div class="two fit" style="margin-top:10px">' + btn("Park it in Cooldown", "go", "cooldown", "ghost") + "</div>" : "";
        var cL = ch ? B.round(Math.max(0, ch.left)) : 0, uL = un ? B.round(Math.max(0, un.left)) : 0, cName = ch ? E(ch.name) : "";
        var daily = function (x, after) { return (x.mode === "daily" || x.mode === "remainder") && after > 0.004 ? " (about " + M(after / days) + " a day)" : ""; };
        if (ch && cL >= amount - 0.004) { var after = B.round(cL - amount); return '<div class="n-answer"><b>Yes</b>From ' + cName + ": " + M(cL) + " now, " + M(after) + " after" + daily(ch, after) + ".</div>"; }
        if (un && uL > 0.004 && cL + uL >= amount - 0.004) {
          var fromU = B.round(amount - cL), restU = B.round(uL - fromU);
          return '<div class="n-answer"><b>Yes, with Unplanned</b>' + (cL > 0.004 ? M(cL) + " from " + cName + " and " + M(fromU) + " from Unplanned. " + cName + " would be empty until payday, and " : "All " + M(fromU) + " from Unplanned, as " + cName + " has nothing left. ") + (cL > 0.004 ? "Unplanned would have " : "It would have ") + M(restU) + " left.</div>";
        }
        var have = B.round(cL + uL), spare = B.round(Math.max(0, pc.waiting ? 0 : pc.spare || 0));
        var haveTxt = (ch ? cName + " has " + M(cL) : "Your spending areas have nothing") + (un ? " and Unplanned " + M(uL) : "");
        // (what's spare in Main, beyond everything it has to hold until payday, comes before savings)
        if (spare > 0.004 && have + spare >= amount - 0.004) return '<div class="n-answer"><b>Yes, using spare money</b>' + haveTxt + ". The other " + M(B.round(amount - have)) + " comes from what's spare in Main (" + M(spare) + ")" + (pc.saved ? ", so less of it is saved" : "") + ".</div>";
        var gap = B.round(amount - have - spare), fb = B.fallbackOf(d, p), fbRow = pc.accounts.filter(function (r) { return r.id === fb; })[0];
        // (what the fallback pot has once the moves have taken what they need from it: never money that's already spoken for)
        var fbFree = fbRow ? B.round(Math.max(0, fbRow.after !== undefined ? fbRow.after : fbRow.has)) : 0;
        if (spare > 0.004) haveTxt += ", and " + M(spare) + " is spare in Main";
        // (the other areas' money is for what they're for: said, so it's plain it wasn't counted, and never used unasked)
        var others = B.round(ar.tiles.filter(function (x) { return x !== ch && x !== un && x.left > 0.004; }).reduce(function (t0, x) { return t0 + x.left; }, 0));
        var kept = others > 0.004 ? " Your other areas have " + M(others) + ", kept for what they're for." : "";
        if (!fbRow || fbFree < gap - 0.004) return '<div class="n-answer no"><b>Not before payday</b>' + haveTxt + (fbRow ? ". " + E(fbRow.name) + " has " + M(fbFree) + " free after the moves" : "") + ", so " + M(amount) + " doesn't fit. Payday is " + day(pc.period.next) + "." + kept + "</div>" + cool;
        return '<div class="n-answer no"><b>Only with savings</b>' + haveTxt + ". The other " + M(gap) + " would come from " + E(fbRow.name) + ", which has " + M(fbFree) + " free after the moves. If it can wait, payday is " + day(pc.period.next) + "." + kept + "</div>" + cool;
      }
      A.affordAnswer = function (amount, prefer) { try { return affordAny(amount, prefer); } catch (e) { console.error(e); return ""; } };
      // the latest payments, each with where Budgie filed it and what that area has left: tap one to move it
      function latestCard(d, p, ar) {
        var byId = {}; ar.tiles.forEach(function (x) { byId[x.id] = x; });
        // (money back too, a refund filed to an area: it gives that area money back, so it's said where it went)
        var back = function (x) { return +x.amount < 0 && !!x.budget && !x.incomeReceipt && !x.isBillPayment; };
        var rows = d.transactions.filter(function (x) { return x.person === p && !x.deleted && !x.partOf && (+x.amount > 0 || back(x)) && x.date <= today() && x.date >= B.addDays(today(), -30); })
          .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (+b.updated || 0) - (+a.updated || 0); }).slice(0, 6);
        if (!rows.length) return "";
        var html = rows.map(function (x) {
          var b = x.budget ? d.byId[x.budget] : null, tile = b ? byId[b.id] : null, bill = x.billId ? d.byId[x.billId] : null;
          var li = x.loanItem ? (d.loanItems || []).filter(function (it) { return it.id === x.loanItem; })[0] : null, ln = li ? d.byId[li.loan] || (d.loans || []).filter(function (l0) { return l0.id === li.loan; })[0] : null;
          var sh = share(d, p, x), part = Math.abs(sh - (+x.amount || 0)) > 0.004;
          var nParts = 0; try { nParts = x.parts ? (typeof x.parts === "string" ? JSON.parse(x.parts) : x.parts).length || 0 : 0; } catch (e) { nParts = 0; }
          var known = bill || li || x.planId || nParts > 1;
          var where = bill ? "Bill: " + bill.name : li ? "IOU: " + ((ln && ln.name) || li.name || "lent") : x.planId ? "Payment plan" : nParts > 1 ? "Split across " + nParts : b ? String(b.name).replace(/ \(what's left\)/, "") : "Not counted yet";
          // (a split payment counts your share: that's the amount, and the whole is said)
          // (in Easy read, each payment is its amount and where it went: what the area has left is on the area itself)
          // (what the area has left is this pay month's, so it's only said beside this pay month's payments: on payday,
          // last week's fill-up isn't "Fuel £80.00 left")
          var refund = back(x), tail = (refund ? "Money back." : "") + (part ? (refund ? " " : "") + "Your share of " + M(Math.abs(x.amount)) + "." : "") + (tile && !known && !easy() && x.date >= ar.per.start ? (part || refund ? " " : "") + (tile.left < -0.004 ? M(-tile.left) + " over" : M(tile.left) + " left") : "");
          var guessed = x.review === true || /^true$/i.test(String(x.review));
          return '<button type="button" class="n-pay' + (!b && !known ? " none" : "") + '" data-a="' + (li || x.planId || bill ? "payedit1" : "nPay") + '" data-v="' + E(x.id) + '"><span class="k">' + E(x.note || "Payment") + '</span><span class="v">' + (refund ? "+" + M(-sh) : M(sh)) + "</span>" +
            '<span class="s"><span class="n-w' + (guessed ? " g" : "") + '">' + E(where) + "</span>" + (tail ? " " + E(tail) : "") + '</span><span class="s r">' + E(when(x.date).replace(/^on /, "")) + "</span></button>";
        }).join("");
        return A.card('<h2>Latest payments</h2><p class="n-sub">Budgie files them for you. Tap one to move it.</p><div class="n-pays">' + html + '</div><button type="button" class="n-more" data-a="go" data-v="payments">All payments</button>');
      }
      // what an IOU is for, from its items: a phone, and the rest
      function iouWhat(l, mine, other) {
        // every item counts, credits too, so the two parts always add up to the whole amount
        var its = (l.items || []).filter(function (x) { return Math.abs(+x.share || 0) > 0.004; }), phone = its.filter(function (x) { return /phone/i.test(x.name) && (+x.share || 0) > 0; }), rest = its.filter(function (x) { return phone.indexOf(x) < 0; });
        var sum = function (a) { return B.round(a.reduce(function (t0, x) { return t0 + (+x.share || 0); }, 0)); }, whose = mine ? "your" : (other ? other + "\u2019s" : "their");
        // (no items: its notes, or failing that its name, so every IOU says what it's for)
        if (!its.length) { var note = l.notes ? l.notes.split(/[.;\n]/)[0].trim() : ""; return note || (l.name ? "It's for: " + l.name + "." : ""); }
        if (!phone.length) return "It's for " + (rest.length === 1 ? rest[0].name : rest.length + " things") + " (" + M(sum(rest)) + ").";
        // (named from what the rest is: the furniture if all of it is, the furniture and other things if some of it is,
        // else the one thing, else how many things)
        var isFurn = function (x) { return /sofa|drawer|wardrobe|bookcase|table|chair|stand|bed|desk|shel|ikea|furniture/i.test(x.name); }, furn = rest.filter(isFurn).length;
        var restName = furn && furn === rest.length && rest.length > 1 ? "the furniture" : furn ? "the furniture and other things" : rest.length === 1 ? rest[0].name : rest.length + " other things";
        return "It's for " + whose + " phone (" + M(sum(phone)) + ")" + (rest.length ? " and " + restName + " (" + M(sum(rest)) + ")" : "") + ".";
      }
      // how far behind an IOU is, from the engine's own repayment plan (so the last, smaller payment and month ends are
      // its): the plan lists only what's still to pay of each payment, so what's behind is what's left of the ones due
      // more than three days ago (the bank can take that long to show a payment)
      function iouDue(l, date) {
        var grace = B.addDays(date, -3), due = 0, soon = null;
        (l.plan || []).forEach(function (r) { if (r.paid) return; if (r.date <= grace) due += +(r.left !== undefined ? r.left : r.amount) || 0; else if (r.date <= date && !soon) soon = r; });
        return {behind: B.round(Math.min(Math.max(0, l.left), due)), soon: soon};
      }
      // whether a bank reads your accounts: then a repayment is in when the bank shows it; without one, you say so
      var banked = function () { var pc = null; try { pc = check(); } catch (e) { pc = null; } return !!pc && B.bankSees(pc); };
      var notIn = function (amount) { return banked() ? "Your bank hasn\u2019t shown the " + amount + " yet. It can take up to three days." : "The " + amount + " isn\u2019t marked as paid yet."; };
      function iouCards(d, p) {
        var ls = B.loans ? B.loans(d, p, today()).filter(function (l) { return l.left > 0.004; }) : [];
        return ls.map(function (l) {
          var lender = l.lender === p, other = A.person(lender ? l.borrower : l.lender).name || "";
          var plan = (l.plan || []).filter(function (r) { return !r.paid; }), next = plan[0], last = plan[plan.length - 1];
          var dd = iouDue(l, today()), behind = dd.behind;
          // (the tag says when the next one is due, so the line under it doesn't say it again)
          var state = behind > 0.5 ? M(behind) + " behind" : dd.soon ? "Due " + when(dd.soon.date).replace(/^on /, "") : l.paid < 0.005 && next ? "Starts " + when(next.date) : "On track";
          // the last repayment made, so it's plain the money arrived (a payment out to the borrower isn't one)
          var lastPaid = (d.settlements || []).filter(function (s) { return s.loan === l.id && !s.deleted && s.from === l.borrower && s.to === l.lender && !/^loan:.+:out$/.test(String(s.key || "")) && +s.amount > 0 && s.date <= today(); })
            .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; })[0];
          var what = iouWhat(l, !lender, other);
          return '<button type="button" class="card n-iou" data-a="nIou" data-v="' + E(l.id) + '"><h2>' + E(lender ? other + " pays you back" : "Paying " + other + " back") + "</h2>" + (what ? '<p class="n-sub">' + E(what) + "</p>" : "") + '<span class="n-st ' + (behind > 0.5 ? "bad" : "ok") + '">' + E(state) + "</span>" +
            '<div class="row2"><b>' + M(l.left) + "</b><span>" + (easy() ? (lender ? "left to come" : "left to pay") : "left of " + M(l.amount)) + "</span></div>" +
            '<div class="n-bar"><i style="width:' + Math.min(100, l.pct) + '%"></i></div>' +
            // (a payment due a day or two ago that isn't in yet says so plainly, so "did it go through?" has its answer here)
            (next ? '<p class="n-quiet" style="margin:2px 0 0">' + (next.date < today() ? (dd.soon && dd.soon.date === next.date ? notIn(M(next.left || next.amount)) + " " : M(next.left || next.amount) + " was due " + day(next.date) + ". ") : "Next: " + M(next.left || next.amount) + (dd.soon && dd.soon.date === next.date ? "" : " " + when(next.date)) + ". ") + plan.length + (plan.length === 1 ? " payment" : " payments") + " left" + (last && plan.length > 1 ? ". The last is on " + day(last.date) : "") + ".</p>" : "") +
            (lastPaid ? '<p class="n-quiet" style="margin:4px 0 0">Last paid: ' + M(lastPaid.amount) + " " + E(when(lastPaid.date)) + ".</p>" : "") + "</button>";
        }).join("");
      }
      // one IOU, in its own sheet: what it's for, every payment made with its date, and every one still to come, so it's
      // plain where it stands without reading the whole partner tab
      ACT.nIou = function (id) {
        var d = db(), p = me(), l = (B.loans ? B.loans(d, p, today()) : []).filter(function (x) { return x.id === id; })[0]; if (!l) return;
        var lender = l.lender === p, other = A.person(lender ? l.borrower : l.lender).name || "", dd = iouDue(l, today());
        // (payments made, as the engine counts them: from the borrower, less anything given back; never the money lent)
        var made = (d.settlements || []).filter(function (s0) { return s0.loan === l.id && !s0.deleted && !/^loan:.+:out$/.test(String(s0.key || "")) && +s0.amount > 0 && s0.date <= today(); })
          .map(function (s0) { return {date: s0.date, amount: (s0.from === l.lender && s0.to === l.borrower ? -1 : 1) * (+s0.amount || 0)}; })
          .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
        var plan = (l.plan || []).filter(function (r) { return !r.paid && (+r.amount || 0) > 0.004; });
        var row = function (what, sub, amount) { return "<tr><td>" + E(what) + (sub ? '<span class="sub">' + E(sub) + "</span>" : "") + "</td><td>" + (amount < 0 ? "−" + M(-amount) : M(amount)) + "</td></tr>"; };
        var madeRows = made.map(function (x) { return row(day(x.date), x.amount < 0 ? (lender ? "You gave some back" : other + " gave some back") : "", x.amount); }).join("");
        var planRows = plan.map(function (r) {
          var n = B.diff(today(), r.date), sub = n === 0 ? "Due today" : n < 0 ? "Was due" : "";
          return row(day(r.date), sub, +r.amount);
        }).join("");
        var paidWord = lender ? "Paid back to you" : "Paid so far", comeWord = lender ? "Still to come" : "Still to pay";
        // (a payment due today or before that isn't in: without a bank to show it, one tap says it's been paid, with Undo)
        var dueNow = plan.filter(function (r) { return r.date <= today(); })[0], paidBtn = dueNow && !banked() ? btn(lender ? other + " has paid me" : "I\u2019ve paid it", "nIouPaid", l.id + "|" + dueNow.key, "") : "";
        var items = (l.items || []).filter(function (x) { return Math.abs(+x.share || 0) > 0.004; });
        var what = iouWhat(l, !lender, other);
        A.openSheet("<h2>" + E(lender ? other + " pays you back" : "Paying " + other + " back") + "</h2>" + (what ? '<p class="n-sub">' + E(what) + "</p>" : "") +
          '<div class="row2"><b>' + M(l.left) + "</b><span>" + (lender ? "left to come" : "left to pay") + "</span></div>" +
          (dd.behind > 0.5 ? '<span class="n-st bad">' + E(M(dd.behind) + " behind") + "</span>" : "") +
          '<h3 class="n-h3">' + paidWord + "</h3>" + (madeRows ? '<table class="n-ledger">' + madeRows + '<tr class="tot"><td>In all</td><td>' + M(l.paid) + "</td></tr></table>" : '<p class="n-quiet">Nothing paid yet.</p>') +
          '<h3 class="n-h3">' + comeWord + "</h3>" + (planRows ? '<table class="n-ledger">' + planRows + '<tr class="tot"><td>In all</td><td>' + M(l.left) + "</td></tr></table>" : '<p class="n-quiet">No dates are set for paying it back.</p>') +
          (items.length > 1 ? '<h3 class="n-h3">What it\u2019s for</h3><table class="n-ledger">' + items.map(function (x) { return row(x.name, "", +x.share); }).join("") + '<tr class="tot"><td>In all</td><td>' + M(l.amount) + "</td></tr></table>" : "") +
          (dueNow ? '<p class="n-quiet">' + E(M(dueNow.left !== undefined ? dueNow.left : dueNow.amount) + " was due " + (dueNow.date === today() ? "today" : when(dueNow.date).replace(/^on /, "")) + ". " + (banked() ? "Your bank hasn\u2019t shown it yet. It can take up to three days." : "It isn\u2019t marked as paid yet.")) + "</p>" + (paidBtn ? '<div class="two fit" style="margin-top:10px">' + paidBtn + "</div>" : "") : "") +
          // (someone outside Budgie, Dad say, has no tab of their own: the IOU itself is what there is to change)
          '<div class="two fit" style="margin-top:14px">' + (B.outsider(d, lender ? l.borrower : l.lender) ? btn("Change it", "edit", "loans:" + l.id, "ghost") : btn("Everything with " + other, "go", "partner", "ghost")) + btn("Close", "sheetclose", "", "ghost") + "</div>");
      };
      ACT.nIouPaid = function (v) {
        var i = v.indexOf("|"), id = v.slice(0, i), key = v.slice(i + 1), d = db(), p = me(), l = (B.loans ? B.loans(d, p, today()) : []).filter(function (x) { return x.id === id; })[0]; if (!l) return;
        var r = (l.plan || []).filter(function (x) { return x.key === key && !x.paid; })[0]; if (!r) return;
        var s0 = A.put("settlements", {id: A.newId("set"), date: today(), from: l.borrower, to: l.lender, amount: B.round(r.left !== undefined ? r.left : r.amount), loan: l.id, key: key, note: l.name}, true);
        A.closeSheet(); A.toast("Marked as paid", {t: "settlements", ids: [s0.id]}); render();
      };
      // payday jobs: the moves, one line here, the list in a sheet
      function jobsCard(pc, d, said) {
        // (waiting for the pay: Home's status line says so, once)
        if (pc.waiting) return said ? "" : A.card('<p class="n-quiet" style="margin:0"><b style="color:var(--ink)">Waiting for your pay to land.</b> Nothing to move until it\u2019s in.</p>');
        var list = openMoves(pc);
        if (!list.length && !pc.short) return "";
        return '<button type="button" class="card n-jobs' + (pc.short ? " bad" : "") + '" data-a="nMoves"><span class="k">' + (list.length ? (list.length === 1 ? "1 move" : list.length + " moves") + " to make in your bank" : M(pc.short) + " short before payday") + '</span><span class="s">' +
          // (when it's short, the line under says what to do, not the same figure again)
          (pc.short ? (list.length ? "Make " + (list.length === 1 ? "it" : "them") + " first, then spend less until payday" : "No move can fix it. Spend less until payday") : "So every " + pw() + " has what it needs until payday") + "</span></button>";
      }
      ACT.nSheetFix = function () {
        var fixes = (S.data && Array.isArray(S.data.sheetIssues) && S.data.sheetIssues) || [];
        A.openSheet("<h2>Your Google Sheet</h2>" + (fixes.length ? fixes.map(function (x) { return '<p class="n-quiet">' + E(x.text) + "</p>"; }).join("") : '<p class="n-quiet">Nothing to put right.</p>') +
          '<div class="two fit" style="margin-top:10px">' + btn("Close", "sheetclose", "", "ghost") + "</div>");
      };
      ACT.nMoves = function (v) { var pc = check(), d = db(); var c = movesCard(pc, d, true, v === "all"); A.openSheet(c || '<h2>No moves</h2><p class="n-quiet">Every ' + E(pw()) + ' has what it needs.</p><div class="two fit" style="margin-top:10px">' + btn("Close", "sheetclose", "", "ghost") + "</div>"); };
      // one area: a chart of spending so far against an even pace and the most there is, and its payments
      ACT.nArea = function (id) {
        var all = S.ui.areaAll === id; S.ui.areaAll = "";
        var d = db(), p = me(), ar = areas(d, p), x = ar.tiles.filter(function (t0) { return t0.id === id; })[0], b = d.byId[id]; if (!x || !b) return;
        var per = ar.per, len = Math.max(1, B.diff(per.start, per.next)), upto = Math.min(len, B.diff(per.start, today()) + 1), pts = [];
        for (var i = 0; i <= upto; i++) pts.push(B.spentOn ? B.spentOn(d, p, b, per.start, B.addDays(per.start, i)) : 0);
        var W = 320, H = 140, L = 6, R = 6, T = 18, Bm = 8, top = Math.max(x.amount, pts[pts.length - 1] || 0, 1) * 1.08;
        var X = function (i) { return L + (W - L - R) * i / len; }, Y = function (v) { return T + (H - T - Bm) * (1 - v / top); };
        var even = x.mode === "oneoff" ? "" : '<line class="pace" x1="' + X(0) + '" y1="' + Y(0) + '" x2="' + X(len) + '" y2="' + Y(x.amount) + '"/>';
        var path = pts.map(function (v, i) { return (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1); }).join(" ");
        var svg = '<svg class="n-chart' + (x.left < -0.004 ? " over" : "") + '" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Spent ' + E(M(x.spent)) + " of " + E(M(x.amount)) + '">' +
          '<line class="cap" x1="' + X(0) + '" y1="' + Y(x.amount) + '" x2="' + X(len) + '" y2="' + Y(x.amount) + '"/>' + even + '<path class="act" d="' + path + '"/>' +
          '<circle class="dot" cx="' + X(upto).toFixed(1) + '" cy="' + Y(pts[pts.length - 1] || 0).toFixed(1) + '" r="4"/>' +
          '<text x="' + (W - R) + '" y="' + (Y(x.amount) - 5) + '" text-anchor="end">' + E(M(x.amount)) + "</text></svg>" +
          '<div class="n-axis"><span>' + E(day(per.start)) + "</span><span>" + E(day(B.addDays(per.next, -1))) + "</span></div>";
        // (its payments as the area counts them: your share of a split one, and your partner's split payments into it too,
        // so the list adds up to what's spent)
        var bud = function (t0) { return B.sameBudget(d, b, t0); };
        var pays = d.transactions.filter(function (t0) { return !t0.deleted && !t0.partOf && bud(t0) && t0.date >= per.start && t0.date < per.next && Math.abs(share(d, p, t0)) > 0.004; }).sort(function (a, c) { return a.date < c.date ? 1 : -1; });
        // (every payment this pay month can be seen: the first eight, then the rest in one tap, under what's spent in all)
        var shown = all ? pays : pays.slice(0, 8);
        var list = shown.map(function (t0) {
          var mine = t0.person === p, sh = share(d, p, t0), part = Math.abs(sh - (+t0.amount || 0)) > 0.004;
          var sub = day(t0.date) + (!mine ? ", " + (A.person(t0.person).name || "your partner") + " paid" : "") + (part ? ", your share of " + M(t0.amount) : "");
          return '<' + (mine ? 'button type="button" class="n-pay" data-a="nPay" data-v="' + E(t0.id) + '"' : 'div class="n-pay"') + '><span class="k">' + E(t0.note || "Payment") + '</span><span class="v">' + M(sh) + '</span><span class="s">' + E(sub) + "</span></" + (mine ? "button" : "div") + ">";
        }).join("");
        var cvs = (B.budgetState(d, p, per)[id] || {}).covers || [];
        var cvLine = cvs.length ? '<p class="n-quiet" style="margin:2px 0 0">' + E(M(x.absorbed) + " of it covered going over in " + cvs.map(function (c0) { return c0.name + " (" + M(c0.amount) + ")"; }).join(" and ") + ".") + "</p>" : x.covered > 0.004 ? '<p class="n-quiet" style="margin:2px 0 0">' + E("It went " + M(x.covered) + " over, and " + x.coverName + " covered it.") + "</p>" : "";
        A.openSheet("<h2>" + E(x.name) + '</h2><div class="row2"><b>' + M(Math.max(0, x.left)) + "</b><span>" + (x.left < -0.004 ? M(-x.left) + " over" : "left of " + M(x.amount)) + "</span></div>" + cvLine + svg +
          '<p class="n-legend"><span><i class="n-key act"></i>Spent so far</span>' + (x.mode === "oneoff" ? "" : '<span><i class="n-key pace"></i>Spending evenly</span>') + '<span><i class="n-key cap"></i>The budget</span></p>' +
          (list ? '<h3 class="n-h3">' + M(x.spent) + " spent so far" + (pays.length > 1 ? ", " + pays.length + " payments" : "") + '</h3><div class="n-pays" style="margin-top:4px">' + list + "</div>" +
            (pays.length > shown.length ? '<button type="button" class="n-more" data-a="nAreaAll" data-v="' + E(id) + '">Show all ' + pays.length + " payments</button>" : "") : '<p class="n-quiet">Nothing spent from it yet this pay month.</p>') +
          '<div class="two fit" style="margin-top:12px">' + btn("Change the budget", "edit", "budgets:" + id, "ghost") + btn("Close", "sheetclose", "", "ghost") + "</div>");
      };
      // (and the ninth payment, the first one that wasn't shown, takes the focus, so the list carries on where it was)
      ACT.nAreaAll = function (id) { S.ui.areaAll = id; ACT.nArea(id); setTimeout(function () { var el = document.querySelectorAll("#sheets .n-pays > *")[8]; if (el) { if (el.tabIndex < 0) el.tabIndex = -1; el.focus(); el.scrollIntoView({block: "center"}); } }, 90); };
      // an Unplanned budget: money for the things you didn't plan, that builds up while it isn't needed
      ACT.nAddUn = function () {
        var d = db(), p = me(), fun = d.budgets.filter(function (b) { return b.person === p && /fun|spend/i.test(b.name); })[0];
        S.ui.preset = {table: "budgets", row: {name: "Unplanned", mode: "oneoff", carry: 6, account: fun ? fun.account || "" : "", notes: "For things you didn't plan. What isn't spent builds up for later."}};
        ACT["new"]("budgets");
      };
      // move a payment to another area (Budgie remembers the shop for next time)
      ACT.nPay = function (id) {
        var d = db(), p = me(), x = d.transactions.filter(function (t0) { return t0.id === id; })[0]; if (!x) return;
        var ar = areas(d, p), cur = x.budget || "";
        var picks = ar.tiles.map(function (t0) { return '<button type="button" class="n-pick" data-a="nPick" data-v="' + E(id + "|" + t0.id) + '" aria-pressed="' + (cur === t0.id) + '"><span>' + E(t0.name) + "</span><span>" + (t0.left < -0.004 ? M(-t0.left) + " over" : M(t0.left) + " left") + "</span></button>"; }).join("");
        A.openSheet("<h2>" + E(x.note || "Payment") + '</h2><p class="n-quiet" style="margin-top:0">' + (+x.amount < 0 ? M(-x.amount) + " back " : M(x.amount) + " ") + E(when(x.date)) + (x.account ? (+x.amount < 0 ? ", to " : ", from ") + E(B.accName(d, x.account)) : "") + '</p><p class="n-quiet">Counted in</p><div class="n-picks">' + picks + "</div>" +
          // (one you added by hand can go in one tap, with Undo; one from the bank really happened, so it's in More options)
          '<div class="two fit" style="margin-top:12px">' + btn("More options", "payedit1", id, "ghost") + (x.bankId || /^bk-/.test(String(x.id)) ? "" : btn("Delete", "nPayDel", id, "danger")) + btn("Close", "sheetclose", "", "ghost") + "</div>");
      };
      ACT.nIouBack = function (id) {
        var d = db(), p = me(), l = (B.loans ? B.loans(d, p, today()) : []).filter(function (x) { return x.id === id; })[0]; if (!l || !(l.left < -0.004)) return;
        var s0 = A.put("settlements", {id: A.newId("set"), date: today(), from: l.lender, to: l.borrower, amount: B.round(-l.left), loan: l.id, key: "loanreturn:" + l.id}, true);
        A.toast("Given back", {t: "settlements", ids: [s0.id]}); render();
      };
      ACT.nPayDel = function (id) { A.del("transactions", id, true); A.closeSheet(); A.toast("Payment deleted", {t: "transactions", ids: [id], restore: true}); render(); };
      ACT.nPick = function (v) {
        var i = v.indexOf("|"), id = v.slice(0, i), bid = v.slice(i + 1), d = db(), b = d.byId[bid], x = d.transactions.filter(function (t0) { return t0.id === id; })[0]; if (!b || !x) return;
        // (what it was, so Undo can put it all back: the payment, the others moved with it, and what Budgie knew of the shop)
        // (the shop as the bank names it: a payment you logged keeps your note, and the bank's name is learned)
        var key = A.shopKey ? A.shopKey(x) : "", shop = A.shopName ? A.shopName(x) : x.note || "", per = B.periodAt(d, me(), today()), also = 0;
        var ruleKey = "bank.rule." + key, ruleWas = key ? A.getSetting(ruleKey, "") : null, was = [{id: id, budget: x.budget || "", review: x.review, parts: x.parts || ""}];
        A.reviewSave(id, {budget: bid, review: false, parts: ""}, true);
        // (Budgie's other guesses at the same shop this pay month go too: you've said where that shop goes)
        if (key) d.transactions.forEach(function (t0) {
          if (t0.id === id || t0.person !== x.person || t0.deleted || t0.partOf || t0.parts || t0.billId || t0.loanItem || t0.planId || t0.split || !(+t0.amount > 0) || t0.date < per.start) return;
          if (!(t0.review === true || /^true$/i.test(String(t0.review))) || t0.budget === bid || A.shopKey(t0) !== key) return;
          was.push({id: t0.id, budget: t0.budget || "", review: t0.review}); A.reviewSave(t0.id, {budget: bid, review: false}, false); also++;
        });
        A.closeSheet();
        A.toast("Counted in " + String(b.name).replace(/ \(what's left\)/, "") + (also ? ", with " + (also === 1 ? "1 other" : also + " others") + " from " + shop : "") + (key ? ". " + shop + " will go there from now on" : ""), {fn: function () {
          was.forEach(function (w) { var patch = {budget: w.budget, review: w.review}; if (w.parts !== undefined) patch.parts = w.parts; A.reviewSave(w.id, patch, false); });
          if (ruleWas !== null) A.setting(ruleKey, ruleWas);
          A.toast("Put back as it was");
        }}); render();
      };

      // ---------- Home ----------
      // a new sheet with no pay on it yet: Home can't say how you're doing, so it says what to set up instead
      // (each step says when it's done, and pay opens already marked as your pay)
      function setupCard(d, p) {
        var accs = d.accounts.filter(function (a) { return a.owner === p; }).length, bills = d.bills.filter(function (b) { return b.person === p; }).length, buds = d.budgets.filter(function (b) { return b.person === p; }).length;
        var step = function (n, what, done, why, act, v) { return A.li(n + ". " + E(what), done ? "Done: " + E(done) : E(why), "", act, v); };
        return A.card('<h2 style="font-size:20px">Let\'s set up Budgie</h2><p class="muted">Budgie works everything out from your pay, bills and budgets. Add these and Home fills itself in.</p><div class="list">' +
          step(1, "Your account and " + pw(true), accs ? accs + (accs === 1 ? " account" : " accounts and " + pw(true)) : "", "Your main account, and the " + pw(true) + " you keep money in", "go", "list:accounts") +
          step(2, "Your pay", hasPay(d, p) ? "Budgie knows your payday" : "", "How much and when it lands", hasPay(d, p) ? "go" : "nSetupPay", hasPay(d, p) ? "list:income" : "") +
          step(3, "Your bills", bills ? bills + (bills === 1 ? " bill" : " bills") : "", "Rent, phone, subscriptions", "go", "bills") +
          step(4, "Your budgets", buds ? buds + (buds === 1 ? " budget" : " budgets") : "", "Food, fuel, fun and the rest", "go", "list:budgets") +
          step(5, "What's in them now", hasBalances(d, p) ? "Budgie starts from it" : "", "Tap each " + pw() + " on " + potsWord() + " to say", "go", "pots") + "</div>");
      }
      // (a balance checked, or read by the bank: without one Budgie can only guess that every account starts at £0)
      var hasBalances = function (d, p) { return d.valuations.some(function (v) { var a = d.byId[v.account]; return a && a.owner === p; }); };
      // until there's pay, a budget and a balance to work from, Home is the setup card
      var hasPay = function (d, p) { return d.income.some(function (x) { return x.person === p && (x.isPay === true || /^true$/i.test(String(x.isPay))); }); };
      var needsSetup = function (d, p) { return !hasPay(d, p) || !d.budgets.some(function (b) { return b.person === p; }) || !hasBalances(d, p); };
      ACT.nSetupPay = function () { S.ui.preset = {table: "income", row: {name: "Pay", isPay: true}}; ACT["new"]("income"); };
      V.today = function () {
        var d = db(), p = me(); if (!d || !p) return oldToday();
        if (needsSetup(d, p)) return setupCard(d, p);
        var pc, ar;
        try { pc = check(); ar = areas(d, p); } catch (e) { console.error(e); return oldToday(); }
        var parts = [okStatus(pc, d, p, ar)], said = /Waiting for your pay/.test(parts[0]);
        try { if (window.BudgieHome && window.BudgieHome.earlyPayCard) parts.push(window.BudgieHome.earlyPayCard(d, p, today())); } catch (e) { console.error(e); }
        // an answer from Claude you haven't seen yet
        try { var ask = window.BudgieHome && window.BudgieHome.askCard ? window.BudgieHome.askCard() : ""; if (/hAskSeen/.test(ask)) parts.push(ask); } catch (e) { console.error(e); }
        // just after payday the moves come first; the rest of the month they're one line further down
        var fresh = B.diff(pc.period.start, today()) <= 3, jobs = jobsCard(pc, d, said);
        if (fresh) parts.push(jobs);
        parts.push(areasCard(ar), affordCard(ar));
        try { parts.push(latestCard(d, p, ar)); } catch (e) { console.error(e); }
        try { parts.push(iouCards(d, p)); } catch (e) { console.error(e); }
        if (!fresh) parts.push(jobs);
        parts.push(needsYou(d, p));
        return parts.join("");
      };

      // ---------- Pots ----------
      V.pots = function () {
        var d = db(), p = me(), pc = check(); if (!pc) return "";
        var groups = [["Day to day", ["main", "spend", "bills"]], ["Savings", ["saving"]], ["Cards", ["credit"]], ["Elsewhere", ["elsewhere"]]];
        var read = pc.accounts.filter(function (r) { return r.bank && r.read; }).map(function (r) { return r.read; }).sort().pop();
        var head = '<p class="n-quiet" style="margin:4px 4px 0">' + (read ? "Balances from your bank, read " + (read === today() ? "today" : day(read)) + ". " : "") + "What each " + E(pw()) + " has, and what it needs until payday on " + day(pc.period.next) + ".</p>";
        // (no "Spare £0.00" and no "Moves to make 0": each fact is only there when it has something to say)
        var facts = (pc.spare > 0.004 ? '<button type="button" class="n-fact" data-a="nSpare"><span>Spare after everything</span><b>' + M(pc.spare) + "</b></button>" : "") +
          (openMoves(pc).length ? '<button type="button" class="n-fact" data-a="nMoves"><span>Moves to make</span><b>' + openMoves(pc).length + "</b></button>" : "") +
          // (money spent from Main that can go back from its pot when you like: nothing is short without it)
          (tidyTotal(pc) > 0.004 ? '<button type="button" class="n-fact" data-a="nMoves" data-v="all"><span>Can go back to Main</span><b>' + M(tidyTotal(pc)) + "</b></button>" : "");
        var html = head + (pc.waiting || !facts ? "" : '<div class="n-facts" style="margin:12px 0 0">' + facts + "</div>");
        groups.forEach(function (g) {
          var rows = pc.accounts.filter(function (r) { return g[1].indexOf(r.role) >= 0 && (r.role !== "elsewhere" || r.has) && (r.role !== "saving" || r.has || r.need); });
          if (!rows.length) return;
          html += '<h2 class="n-h">' + E(g[0]) + "</h2>" + A.card(rows.map(function (r) { return potRow(pc, d, r); }).join(""));
        });
        return html;
      };
      var potsWord = function () { var w = pw(true); return w.charAt(0).toUpperCase() + w.slice(1); };
      A.TITLES.pots = function () { return [potsWord(), "What's in each, and what it needs"]; };
      var PC_MIN0 = 1;
      function potRow(pc, d, r) {
        var say = "", cls = r.status;
        if (r.role === "credit") say = r.owed > 0.004 ? M(r.owed) + " owed. The " + pw() + " that pays it off should hold the same." : "Nothing owed.";
        else if (r.role === "saving" || r.role === "elsewhere") say = r.read ? "" : r.role === "elsewhere" ? "Not read by your bank. Update it when you check." : "";
        else if (r.holds || r.holder) {
          var g = r.group || 0, other = pc.accounts.filter(function (y) { return y.id === (r.holds || r.holder); })[0];
          say = r.holds ? "Keeps the bills money until a few days before each bill, then it goes to " + short(d, r.holds) + "." : "Pays the bills. Each one's money arrives from " + short(d, r.holder) + " a few days before.";
          if (other) say += " Together they have " + B.money(B.round(r.has + other.has)) + (g >= -PC_MIN0 ? ", enough for every bill until payday." : ", " + B.money(-g) + " short of the bills until payday.");
        }
        else if (r.role === "main" && !pc.short && pc.moves.length && Math.abs(r.after - r.has) > 0.004) say = M(r.after) + " once the moves are made" + (r.after > r.keep + PC_MIN0 ? ", " + M(B.round(r.after - r.keep)) + " more than it needs" : ", which is what it needs");
        else if (r.status === "short" && !pc.short && pc.moves.some(function (m) { return m.to === r.id; })) { say = M(-r.diff) + " to come from the moves"; cls = "due"; }
        else if (r.status === "short") say = M(-r.diff) + " short of what it needs";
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
        // (one the bank doesn't read: what's in it can be said here, as with a new account, or an ISA checked in its app)
        else if (!(r.bank && r.read) && d.byId[r.id] && ACT.potcheck) needs += '<div class="two fit" style="margin-top:8px">' + btn("Update it", "potcheck", r.id, "ghost") + "</div>";
        return '<div class="n-pot" id="pot-' + E(r.id) + '"><div class="top"><span class="nm">' + E(r.name) + '</span><span class="has">' + M(r.has) + "</span></div>" + bar + (say ? '<div class="say ' + (cls === "short" || cls === "extra" ? cls : "") + '">' + E(say).replace(/^(£[\d,.]+|−£[\d,.]+)/, "$1") + "</div>" : "") + needs + "</div>";
      }
      function ledger(r) {
        var keep = r.role === "main" && r.keep !== undefined, saves = keep ? r.needs.filter(function (n) { return n.kind === "save"; }) : [];
        var lines = r.needs.filter(function (n) { return saves.indexOf(n) < 0; }).sort(function (a, b) { return (a.date || "") < (b.date || "") ? -1 : 1; });
        var rows = collapse(lines).map(function (n) { return "<tr><td>" + E(n.what) + (n.date && n.kind !== "in" ? '<span class="sub">' + (n.many ? day(n.date) + " to " + day(n.until) : (n.lands ? "Once the money is in, " : n.late ? "Was due " : "Due ") + day(n.date)) + "</span>" : "") + "</td><td>" + (n.amount < 0 ? "−" + M(-n.amount) : M(n.amount)) + "</td></tr>"; }).join("");
        var sum = B.round(lines.reduce(function (s, n) { return s + n.amount; }, 0)), peak = keep ? r.keep : r.need;
        var out = saves.map(function (n) { return '<tr><td>' + E(n.what) + '<span class="sub">Goes out in the moves</span></td><td>' + M(n.amount) + "</td></tr>"; }).join("");
        return '<table class="n-ledger">' + rows + '<tr class="tot"><td>Needs' + (Math.abs(sum - peak) > 0.005 ? '<span class="sub">The most it has to hold on any one day, as money comes in before some bills</span>' : "") + "</td><td>" + M(peak) + "</td></tr>" + out + "</table>";
      }

      // ---------- Plan ----------
      V.plan = function () {
        // (waiting for today's pay: today's payday is the one to show, not the one after it)
        var d = db(), p = me(), pc = check(), per = pc.period, nx = pc.waiting ? per : B.nextPeriod(d, p, per), pl = B.planFor(d, p, nx), html = "";
        // payday: where the next pay goes
        // (what comes in first, your partner's shares and repayments as well as pay, so it adds up to what goes out)
        // (soonest first: what goes out and comes in over the next two weeks, then the next payday, then goals, so "what's
        // coming out this week?" is the top of the tab)
        html += '<h2 class="n-h">The next two weeks</h2>' + weekCard(d, p, 15, true);
        var groups = {}, order = [];
        pl.lines.forEach(function (l) {
          if (!(l.amount > 0.004)) return;
          var k = l.kind === "in" ? "Coming in" : l.kind === "bill" ? "Bills" : l.kind === "spend" ? "To spend" : "Saving";
          if (!groups[k]) { groups[k] = []; order.push(k); } groups[k].push(l);
        });
        html += pc.waiting ? '<h2 class="n-h">This payday</h2><p>' + E(day(per.start, true)) + ". When the pay lands, Home shows the moves to make.</p>" : '<h2 class="n-h">Next payday</h2><p>' + E(day(per.next, true)) + ". On the day, Home shows the moves to make.</p>";
        html += A.card(["Coming in", "Bills", "To spend", "Saving"].filter(function (k) { return groups[k]; }).map(function (k) {
          var tot = groups[k].reduce(function (s, l) { return s + l.amount; }, 0);
          // (a catch-up under £1 isn't a line of its own, as Pots asks for no move under £1: it's in the total, so the
          // pennies still count, but "Catch up Bills pot £0.01" isn't listed)
          return '<table class="n-ledger"><tr class="tot"><td>' + k + "</td><td>" + M(tot) + "</td></tr>" + groups[k].filter(function (l) { return !(l.catchup && l.amount < PC_MIN0 - 0.004); }).slice(0, 30).map(function (l) { return "<tr><td>" + E(l.name) + "</td><td>" + M(l.amount) + "</td></tr>"; }).join("") + "</table>";
        }).join('<div style="height:10px"></div>'));
        // goals
        var gs = []; try { gs = B.goals(d, p, today()); } catch (e) {}
        if (gs.length) {
          html += '<h2 class="n-h">Goals</h2>' + A.card(gs.map(function (g) {
            var pct = g.target > 0 ? Math.min(1, g.saved / g.target) : 0;
            return '<div class="n-pot"><div class="top"><span class="nm">' + E(g.name) + '</span><span class="has">' + M(g.saved) + '</span></div><div class="n-bar"><i style="width:' + (pct * 100).toFixed(1) + '%"></i></div><div class="say">' + M(g.target) + (g.due ? " by " + day(g.due) : "") + ", " + Math.round(pct * 100) + "% of the way</div></div>";
          }).join("") + '<div class="two fit" style="margin-top:8px">' + btn("Goal details", "go", "goals", "ghost") + "</div>");
        }
        html += '<div class="two fit" style="margin:16px 0">' + btn("The year ahead", "go", "ahead", "ghost") + btn("Bills calendar", "go", "bills", "ghost") + "</div>";
        return html;
      };
      A.TITLES.plan = function () { return ["Plan", "Payday, goals and what's coming"]; };

      // ---------- Payday, once the pay is in ----------
      // The moves are Home's, bank or no bank: worked out from what each pot has, so Payday never asks for different
      // moves (or different amounts) from Home and the check-in. With a bank, moves already made count however they were
      // made (combined, split, or a different amount); without one, "I've done these" saves them, as on Home.
      // (the old step list, with its own allocation figures, stays in the old layout; before the pay is in, and in a
      // first part-month, Payday is the step list as before)
      var flowPayday = V.payday;
      if (flowPayday) V.payday = function () {
        var d = db(), p = me(), pc = check();
        if (!pc || !pc.period || !pc.period.pay || pc.period.opening) return flowPayday();
        // (waiting for the pay to land: nothing to move yet, so no planned transfers of its own that Home won't ask for)
        if (pc.waiting) {
          var pw0 = B.payday(d, p, pc.period).pay, late = B.diff(pc.period.start, today());
          return A.card('<h2>' + (pw0 ? "Your pay: " + M(pw0.amount) : "Payday") + '</h2><p class="n-quiet">' + (late <= 0 ? "Due today" : "Due " + E(day(pc.period.start, true))) + ". Nothing to move until it\u2019s in. Then the moves are here and on Home. Budgie checks with your bank as soon as you open it.</p>" +
            '<div class="two fit" style="margin-top:12px">' + (V.bank ? btn("Bank connection", "go", "bank", "ghost") : "") + (pw0 && pw0.occ ? btn("Change pay amount", "payedit", pw0.occ, "ghost") : "") + "</div>");
        }
        var per = pc.period, pd = B.payday(d, p, per), pay = pd.pay, bank = B.bankSees(pc);
        var top = A.card('<h2>' + (pay ? "Your pay: " + M(pay.amount) : "Payday") + '</h2><p class="n-quiet">Landed ' + E(day(per.start, true)) + "." + (bank ? " These moves count anything you've moved already." : "") + "</p>" +
          (pay && pay.occ ? '<div class="two fit" style="margin-top:12px">' + btn("Change pay amount", "payedit", pay.occ, "ghost") + btn("What it covers", "tab", "plan", "ghost") + "</div>" : ""));
        var moves = movesCard(pc, d, false, true);
        var short = pc.short > 0.004 ? A.card('<h2>' + E(M(pc.short)) + ' short before payday</h2><p class="n-quiet">This is after the moves. The ' + E(potsWord()) + ' tab shows where.</p>') : "";
        return top + short + (moves || A.card('<h2>No moves to make</h2><p class="n-quiet">Every ' + E(pw()) + " has what it needs until payday.</p>"));
      };

      // ---------- More: everything else, in five plain groups ----------
      var PALETTE_ICON = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.7-.8 1.7-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.7-1.7H16a5 5 0 0 0 5-5c0-4-4-7.2-9-7.2z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="7.5" r="1"/></svg>';
      var MORE = [
        ["Day to day", "--k-spend", [["money", "Money", "Your plan and every payment", "chart"], ["add", "Add a payment", "Cash, or something your bank missed", "plus"], ["bills", "Bills", "Calendar and subscriptions", "cal"], ["rules", "Shops", "Which budget each shop goes to", "tag"], ["payday", "Payday", "Sort your pay into @pots", "pay"]]],
        ["Saving and goals", "--k-save", [["goals", "Goals", "House, car, holidays", "target"], ["lisa", "Lifetime ISA", "What's in it, the bonus, what you can still pay in", "lisa"], ["house", "House", "Deposit and mortgage", "house"], ["networth", "Net worth", "What you own, less what you owe", "scale"], ["spare", "Saving rules", "What stays in Main, and spare money", "pot"]]],
        ["Before you buy", "--k-bill", [["@nAffordOpen", "Can I afford it?", "A quick yes or no", "basket"], ["purchase", "Can I buy this?", "The same answer, and what it does to a goal", "spark"], ["cooldown", "Cooldown", "Wait before you buy", "cool"], ["gifts", "Gifts", "Christmas and birthdays", "gift"]]],
        ["Check-ups", "--k-in", [["checkin", "Weekly check-in", "Two minutes, once a week", "heart"], ["reconcile", "Monthly check", "Go over the pay month", "cal"], ["health", "Budget health", "Checks that payments and balances add up", "check"], ["insights", "Insights", "How your spending is going", "chart"], ["debts", "Money owed", "Who owes what, and paying it back", "debt"]]],
        ["Budgie", "--accent", [["themes", "Look and colours", "Themes, any colour, text size", "@palette"], ["settings", "Settings", "Pay, bank, budgets and people", "gear"], ["ask", "Ask Claude", "Questions, and changes to Budgie", "spark"], ["@tour", "How it works", "A quick tour", "info"]]],
        ["Older screens", "--muted", [["@nLayout:classic", "Use the old layout", "Today, Money and Add as tabs", "grid"]]]
      ];
      V.more = function () {
        return MORE.map(function (g) {
          var rows = g[2].filter(function (it) { return it[0].charAt(0) === "@" ? !!ACT[it[0].slice(1).split(":")[0]] : !!V[it[0]]; }).map(function (it) {
            var act = it[0].charAt(0) === "@" ? it[0].slice(1).split(":") : ["go", it[0]];
            return '<button type="button" class="n-link" data-a="' + E(act[0]) + '"' + (act[1] !== undefined ? ' data-v="' + E(act[1]) + '"' : "") + '><span class="n-ic">' + (it[3] === "@palette" ? PALETTE_ICON : A.icon(it[3], 22)) + '</span><span class="tx"><span class="what">' + E(it[1]) + '</span><span class="why">' + E(it[2].replace("@pots", pw(true))) + '</span></span><span class="cv">' + A.icon("chev", 18) + "</span></button>";
          }).join("");
          return rows ? '<section class="n-group" style="--gc:var(' + g[1] + ')"><h2 class="n-h">' + E(g[0]) + "</h2>" + A.card(rows) + "</section>" : "";
        }).join("") + '<p class="n-quiet" style="text-align:center;margin:22px 0 8px">Budgie ' + E(B.VERSION) + "</p>";
      };

      // ---------- How it works: a short tour of these screens (the old one is about the old layout's screens) ----------
      if (A.tour) A.tour(function () {
        var q = partnerName(), pw = potsWord(), one = A.potWord ? A.potWord() : "pot";
        var bar = function (pct, mark) { return '<span class="bar"><i style="width:' + pct + '%"></i><b style="left:' + mark + '%"></b></span>'; };
        var cards = [
          {t: "Home", s: "Home tells you if you\u2019re OK. It shows what is left to spend until payday.",
            m: '<div class="n-hero n-ok" style="margin:0"><h2>You\u2019re on track</h2><div class="n-facts"><div class="n-fact"><span>Payday</span><b>In 9 days</b></div><div class="n-fact"><span>Left to spend</span><b>£412.50</b></div></div></div>'},
          {t: "What\u2019s left in each area", s: "The line is where you would be today if you spent evenly. Past the line means you\u2019re spending fast. Tap an area to see more.",
            m: '<div class="n-ars"><div class="n-ar ok"><span class="k">Food</span><span class="v">£180.00</span>' + bar(40, 55) + '<span class="s">£60.00 left this week</span><span class="s r">£120.00 of £300.00</span></div></div>'},
          {t: "Can I afford it?", s: "Type a price. Budgie checks your spending money first, then Unplanned and what is spare. It says what is left after.",
            m: '<div class="n-answer" style="margin:0"><b>Yes</b>From Fun: £95.00 now, £70.00 after.</div>'},
          {t: "Payments file themselves", s: "Payments from your bank go to an area by themselves. If one is in the wrong place, tap it and pick another. Undo puts it back.",
            m: '<div class="n-pays"><div class="n-pay"><span class="k">Corner shop</span><span class="v">£12.40</span><span class="s"><span class="n-w">Food</span> £167.60 left</span><span class="s r">today</span></div></div>'},
          {t: "Moves", s: "When a " + one + " needs money, Home shows the moves to make in your bank. Once your bank shows them, they\u2019re done. There is nothing to tick.",
            m: '<div class="n-jobs" style="padding:12px"><span class="k">2 moves to make in your bank</span><span class="s">So every ' + one + ' has what it needs until payday</span></div>'},
          {t: pw, s: pw + " shows what each " + one + " has, what it needs until payday, and what is spare.", m: '<div class="n-pot" style="padding:0"><div class="top"><span class="nm">Bills</span><span class="has">£640.00</span></div><div class="n-bar"><i style="width:100%"></i><b style="left:calc(90% - 1px)"></b></div><div class="say">Has what it needs</div></div>', show: "pots"}
        ];
        if (q) cards.push({t: q, s: "How " + q + " is doing, your shared bills, and what you owe each other.", m: '<p class="n-quiet" style="margin:0"><b style="color:var(--ink)">All square on shared bills</b></p>', show: "partner"});
        cards.push({t: "Plan", s: "Your next payday, your goals and what\u2019s coming up. Everything else is in More.", m: '<table class="n-ledger" style="margin:0"><tr class="tot"><td>Coming in</td><td>£2,000.00</td></tr><tr><td>Pay</td><td>£2,000.00</td></tr></table>', show: "plan"});
        return cards;
      });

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
      ACT.nBudget = function (id) { ACT.nArea(id); };
      document.addEventListener("change", function (e) { if (e.target && /^nAffordB(-m)?$/.test(e.target.id)) ACT.nAffordB(e.target.value, e.target.id === "nAffordB"); });
      // (Home's card and More's sheet each have their own question: an area chosen in one isn't chosen in the other. The
      // sheet's boxes have ids of their own, ending "-m", so no id is on the page twice when it opens over Home)
      var affordOf = function (home) { return home ? (S.ui.affordH = S.ui.affordH || {}) : (S.ui.afford = S.ui.afford || {}); };
      var affordIn = function (home, id) { return document.getElementById(home ? id : id + "-m"); };
      ACT.nAffordB = function (id, home) { var f = affordOf(home); f.budget = id; var el = affordIn(home, "nAffordAmt"); f.amount = el ? el.value : f.amount; if (f.amount) { f.answer = affordAny(parseFloat(String(f.amount).replace(/[£,\s]/g, "")), id); var ans = affordIn(home, "nAffordAns"); if (ans) ans.innerHTML = f.answer; } };
      ACT.nAfford = function () {
        var home = !document.querySelector("#sheets #nAffordAns-m"), f = affordOf(home), el = affordIn(home, "nAffordAmt"), sel = affordIn(home, "nAffordB"); f.amount = el ? el.value : ""; var amt = parseFloat(String(f.amount).replace(/[£,\s]/g, ""));
        if (!(amt > 0)) { A.toast("Type how much it costs"); return; }
        f.budget = sel ? sel.value : ""; f.answer = affordAny(amt, f.budget); var ans = affordIn(home, "nAffordAns");
        // (on Home, its card is drawn again so the area it's out of can be changed beside the answer; only the card, so
        // the answer is as quick as in the sheet)
        var cardEl = home && el ? el.closest(".card") : null;
        if (ans && !home) ans.innerHTML = f.answer;
        else if (cardEl) { var box = document.createElement("div"); box.innerHTML = affordCard(areas(db(), me())); if (box.firstElementChild) cardEl.replaceWith(box.firstElementChild); else render(); }
        else render();
      };
      ACT.nAffordOpen = function () { var f = S.ui.afford = S.ui.afford || {}; f.answer = ""; f.amount = ""; f.budget = ""; A.openSheet(affordForm(check(), db(), me())); setTimeout(function () { var el = document.getElementById("nAffordAmt-m"); if (el) el.focus(); }, 60); };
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
          '<p class="n-quiet">Money coming in only counts from the day it arrives. So spare is what you can use and still have enough in Main until payday.' + (pc.saved ? " Budgie suggests saving it: it's in the moves." : "") + "</p>" +
          '<div class="two fit" style="margin-top:12px">' + btn("Close", "sheetclose", "", "ghost") + "</div>");
      };
      ACT.nWhy = function () {
        var d = db(), pc = check();
        var body = pc.moves.map(function (m) {
          var r = pc.accounts.filter(function (x) { return x.id === (m.kind === "out" ? m.to : m.from); })[0];
          return '<h3 style="margin:14px 0 2px;font-size:16px">' + E(short(d, m.from)) + " to " + E(short(d, m.to)) + ", " + M(m.amount) + "</h3>" +
            // (money going into savings isn't something the account needs: it's the plan's saving, so say that, not "needs £0.00")
            (r && m.kind === "out" && r.role !== "main" && !(r.need > 0.004) && !r.needs.length ? '<p class="n-quiet" style="margin:0">This pay month\u2019s plan puts ' + M(m.amount) + " in " + E(r.name) + ".</p>" :
            r ? '<p class="n-quiet" style="margin:0">' + E(r.name) + " has " + M(r.has) + " and needs " + M(r.role === "main" ? r.keep : r.need) + " until payday.</p>" + (r.needs.length ? ledger(r) : "") : "");
        }).join("");
        A.openSheet("<h2>Why these moves</h2>" + body + '<div class="two fit" style="margin-top:14px">' + btn("Close", "sheetclose", "", "ghost") + "</div>");
      };
      ACT.nMovesDone = function (v) {
        A.closeSheet();
        var pc = check(), d = db(), p = me(), bank = B.bankSees(pc);
        var shown = v === "all" || !openMoves(pc).length ? openMoves(pc, true) : openMoves(pc);
        var w = S.ui.nowDone = {at: Date.now()}; shown.forEach(function (m) { w[m.from + ">" + m.to + ">" + m.amount] = true; });
        if (bank && !S.prefs.demo) {
          S.ui.nowWaiting = true; render(); A.toast("Checking with your bank…");
          A.bankCall("bank.syncNow", {}).then(function () { return A.sync(false); }, function () {}).then(function () { S.ui.nowWaiting = false; S.ui.nowDone = null; render(); });
        } else {
          // (no bank reads these accounts: the moves are saved, so the balances follow)
          // (with Undo, in case it was tapped before the moves were made)
          var batch = A.newId("chk"), ids = [];
          shown.forEach(function (m, i) { ids.push(batch + "-" + i); A.put("moves", {id: batch + "-" + i, date: today(), person: p, from: m.from, to: m.to, amount: m.amount, key: "check:" + today() + ":" + m.from + ":" + m.to + (m.saved > 0.004 ? ":saved:" + m.saved : "") + (m.savedFor || []).map(function (x) { return ":saved:" + x.amount + "@" + x.acc; }).join(""), batch: batch}, true); });
          S.ui.nowDone = null; render(); A.toast(ids.length === 1 ? "Move saved" : ids.length + " moves saved", {t: "moves", ids: ids});
        }
      };
      ACT.nCheckinDone = function () {
        var w = checkins(), k = isoWeek(today()); if (w.indexOf(k) < 0) w.push(k);
        A.setting("checkin.weeks", JSON.stringify(w.slice(-60))); go("today"); A.toast("Checked in for this week");
      };
    }
  };
})();
