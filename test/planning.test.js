// Independent examples for the five planning features. Invented money only.
const assert=require('assert'),B=require('../engine'),fixture=require('./fixture');let n=0;
const eq=(a,b,s)=>{assert.deepStrictEqual(a,b,s);n++;},near=(a,b,s)=>{assert(Math.abs(a-b)<.011,s+': '+a+' vs '+b);n++;};
function basic(){let t=fixture();for(const k of ['bills','budgets','transfers','transactions','moves','loans','loanItems','settlements','goals','valuations','amounts','exceptions','settings','income'])t[k]=[];
t.income=[{id:'pay',person:'ethan',name:'Salary',amount:2000,account:'e-main',isPay:true,unit:'month',on:'last thursday',start:'2026-10-29'}];
t.budgets=[{id:'fun',person:'ethan',name:'Fun',mode:'daily',amount:200,account:'e-food'},{id:'lisa',person:'ethan',name:'LISA',mode:'saving',amount:334,account:'e-lisa'}];
t.settings=[{person:'ethan',key:'start',value:'2026-10-29'},{person:'ethan',key:'payday.netFrom',value:'2026-10-29'},{person:'ethan',key:'spare.rules',value:JSON.stringify({version:1,since:'2026-10-29',replaceFrom:'2026-10-29',buffer:10,savings:'e-isa',when:'soon',oneoff:true,repayments:true})}];
t.valuations=[{id:'open',account:'e-main',date:'2026-10-28',amount:0},{id:'fun-open',account:'e-food',date:'2026-10-28',amount:0},{id:'goal-open',account:'e-isa',date:'2026-10-28',amount:1000}];
t.goals=[{id:'car',owners:'ethan',name:'Car',target:6000,due:'2027-02-28',accounts:'e-isa',kind:'car'}];return t;}
const step=(t,d='2026-10-29')=>B.paydaySteps(B.load(t,d),'ethan',d).steps.find(x=>x.account==='e-food');
const monitor=t=>t.transactions.push({id:'monitor',person:'ethan',date:'2026-10-29',amount:80,budget:'fun',account:'e-main'});
{
 let t=basic();monitor(t);let s=step(t);near(s.allocation,200,'allocation stays 200');near(s.back,80,'80 already spent');near(s.remaining,120,'one 120 instruction');eq(s.parts.map(x=>x.amount),[200,80],'cash and allocations separated');
 let d=B.load(t,'2026-10-29'),todo=B.todo(d,'ethan','2026-10-29');eq(todo.filter(x=>/^back:fun:/.test(x.key)).length,0,'no opposite reimbursement instruction');near(todo.find(x=>x.net).amount,120,'todo uses net bank amount');
 t.moves.push({id:'net-made',person:'ethan',date:'2026-10-29',amount:120,from:'e-main',to:'e-food',key:s.key});d=B.load(t,'2026-10-29');near(B.ticked(d,'ethan','pay:2026-10-29:e-food'),200,'non-cash allocation completed');near(B.balances(d,'2026-10-29')['e-main'],1800,'Main salary minus real 80 purchase and 120 transfer');near(B.balances(d,'2026-10-29')['e-food'],120,'pot holds only 120');near(step(t).remaining,0,'funding complete');eq(B.todo(d,'ethan','2026-10-29').some(x=>/^back:fun:/.test(x.key)),false,'80 not asked for again');
 t.moves.push({id:'bk-seen',person:'ethan',date:'2026-10-29',amount:120,from:'e-main',to:'e-food',key:'bank:seen'});d=B.load(t,'2026-10-29');near(B.balances(d,'2026-10-29')['e-food'],120,'bank appearance cannot double the manual transfer');
 t.transactions.push({id:'later',person:'ethan',date:'2026-10-30',amount:10,budget:'fun',account:'e-main'});d=B.load(t,'2026-10-30');near(B.todo(d,'ethan','2026-10-30').find(x=>/^back:fun:/.test(x.key)).amount,10,'later purchase still reimbursed');
}
{
 let t=basic();monitor(t);let s=step(t),key=B.partialNetKey(s,60);t.moves.push({id:'half1',person:'ethan',date:'2026-10-29',amount:60,from:'e-main',to:'e-food',key});let d=B.load(t,'2026-10-29');near(B.ticked(d,'ethan','pay:2026-10-29:e-food'),100,'half transfer allocates 100');near(step(t).remaining,60,'remaining transfer 60');let second=step(t);eq(second.key===key,false,'equal partial payments get different allocation keys');t.moves.push({id:'half2',person:'ethan',date:'2026-10-29',amount:60,from:'e-main',to:'e-food',key:second.key});near(step(t).remaining,0,'second half completes');near(B.balances(B.load(t,'2026-10-29'),'2026-10-29')['e-food'],120,'partials conserve cash');
}
{
 let t=basic();monitor(t);let s=step(t);t.moves.push({id:'bk-net',person:'ethan',date:'2026-10-29',amount:120,from:'e-main',to:'e-food',key:s.key,updated:1},{id:'bk-return',person:'ethan',date:'2026-10-29',amount:120,from:'e-food',to:'e-main',key:'bank:return',updated:2});let redo=step(t);near(redo.remaining,120,'returned net movement reopens');eq(redo.returned,true,'return surfaced');eq(redo.key===s.key,false,'re-funding has a new evidence key');t.moves.push({id:'bk-redo',person:'ethan',date:'2026-10-29',amount:120,from:'e-main',to:'e-food',key:redo.key,updated:3});near(step(t).remaining,0,'re-funded return completes once');near(B.balances(B.load(t,'2026-10-29'),'2026-10-29')['e-food'],120,'return and refund conserve cash');
}
{
 let t=basic();t.transactions.push({id:'all',person:'ethan',date:'2026-10-29',amount:200,budget:'fun',account:'e-main'});let s=step(t);near(s.remaining,0,'full purchase needs no cash transfer');eq(s.net,true,'zero instruction remains reviewable');t.moves.push({id:'allocation-only',person:'ethan',date:'2026-10-29',amount:0,from:s.from,to:s.to,key:s.key});let d=B.load(t,'2026-10-29');near(step(t).remaining,0,'zero allocation records complete');eq(step(t).net,undefined,'zero allocation no longer pending');near(B.balances(d,'2026-10-29')['e-food'],0,'no fictional pot cash');
 // malformed mappings cannot hide an allocation or create money.
 let invalid=basic();let s2=step(invalid);invalid.moves.push({id:'bad',person:'ethan',date:'2026-10-29',amount:1,from:'e-main',to:'e-food',key:'net:'+JSON.stringify({v:1,period:'2026-10-29',account:'e-food',parts:[{key:'pay:2026-10-29:e-food',amount:200}]})});near(B.ticked(B.load(invalid,'2026-10-29'),'ethan','pay:2026-10-29:e-food'),0,'invalid cash/parts rejected');
}
// LISA limit is per person, all accounts, and never replenished by a withdrawal.
{
 let t=basic();t.settings.push({person:'ethan',key:'lisa.guardFrom',value:'2026-10-29'},{person:'ethan',key:'lisa.paidBefore.e-lisa',value:3990});t.moves.push({id:'bonus',person:'ethan',date:'2026-10-28',amount:100,from:'',to:'e-lisa',key:'lisa:bonus:oct'});let d=B.load(t,'2026-10-29'),pl=B.planFor(d,'ethan',B.periodAt(d,'ethan','2026-10-29'));near(pl.lines.find(x=>x.id==='lisa').amount,10,'334 contribution capped to final 10');near(pl.adjustments.find(x=>x.reason==='lisa-limit').reduction,324,'cut trace');near(B.confirmedLisa(d,'ethan','2026-10-29').total,3990,'bonus excluded');
 t.moves.push({id:'withdrawal',person:'ethan',date:'2026-10-29',amount:100,from:'e-lisa',to:'e-main',key:'bank:withdraw'});near(B.confirmedLisa(B.load(t,'2026-10-29'),'ethan','2026-10-29').remaining,10,'withdrawal does not restore room');
 t.moves.push({id:'paid-last',person:'ethan',date:'2026-10-29',amount:10,from:'e-main',to:'e-lisa',key:'pay:2026-10-29:e-lisa'});d=B.load(t,'2026-10-29');near(B.payday(d,'ethan',B.periodAt(d,'ethan','2026-10-29')).moves.find(x=>x.to==='e-lisa').amount,10,'paid allocation remains truth');near(B.planFor(d,'ethan',B.periodAt(d,'ethan','2026-11-26')).lines.find(x=>x.id==='lisa').amount,0,'next contribution stopped');near(B.planFor(d,'ethan',B.periodAt(d,'ethan','2027-04-29')).lines.find(x=>x.id==='lisa').amount,334,'new tax year resets cap');
 t.accounts.push({id:'other-lisa',owner:'ethan',name:'Second LISA',kind:'lisa'});t.settings.find(x=>x.key==='lisa.paidBefore.e-lisa').value=3800;t.moves.push({id:'other-paid',person:'ethan',date:'2026-10-29',amount:150,from:'e-main',to:'other-lisa',key:'bank:other'});near(B.confirmedLisa(B.load(t,'2026-10-29'),'ethan','2026-10-29').remaining,40,'room shared by both LISAs');
}
// Purchase inside an allowance does not subtract from an already-budgeted forecast.
{
 let t=basic(),d=B.load(t,'2026-10-29'),before=JSON.stringify(d.transactions),r=B.purchaseCheck(d,'ethan','2026-10-29','fun',80,'car','budget');eq(r.budgetFits,true,'80 fits 200');near(r.leftAfter,120,'120 left');near(r.goal.after,r.goal.projected,'no double-charged goal cost');r=B.purchaseCheck(d,'ethan','2026-10-29','fun',250,'car','budget');near(r.excess,50,'only 50 beyond budget');near(r.goal.after,r.goal.projected-50,'conditional impact only excess');r=B.purchaseCheck(d,'ethan','2026-10-29','fun',80,'car','goal');near(r.goal.after,r.goal.projected-80,'direct goal purchase subtracts full price');eq(JSON.stringify(d.transactions),before,'preview never records a purchase');
 // Funding another category does not fund this one.
 t.income=[];t.budgets[1].amount=0;t.valuations=[{id:'f0',account:'e-food',date:'2026-10-29',amount:0},{id:'m0',account:'e-main',date:'2026-10-29',amount:0},{id:'c100',account:'e-car',date:'2026-10-29',amount:100}];t.budgets.push({id:'fuel',person:'ethan',mode:'daily',amount:100,account:'e-car',name:'Fuel'});r=B.purchaseCheck(B.load(t,'2026-10-29'),'ethan','2026-10-29','fun',80,'car','budget');eq(r.cashFits,false,'Fuel pot cannot falsely fund Fun purchase');
}
// Finance arithmetic is independently checked against a 20% effective APR annuity.
{
 let q=B.financeQuote(2990,20,12);near(q.payment,274.65,'12 month payment');near(q.interest,305.82,'full term interest');near(B.financeQuote(1200,0,12).payment,100,'zero APR');eq(B.financeQuote(1,20,0),null,'invalid term');
 let t=basic(),d=B.load(t,'2026-10-29'),saved=B.goals(d,'ethan','2026-10-29')[0].saved,r=B.goalScenario(d,'ethan','car','2026-10-29',{deadline:'2027-02-28',buyDate:'2026-10-29',price:3990,mode:'finance',deposit:1000,apr:20,months:12});near(r.required,1000,'upfront is deposit only');near(r.financeRemaining,2053.26,'four payments reduce principal, not by full payment amount');eq(r.payments,4,'four dated monthly payments through February');near(r.after,r.baseline-1000-4*274.65,'deposit and four payments reduce saving');near(B.goals(d,'ethan','2026-10-29')[0].saved,saved,'scenario cannot change actual savings');
 let other=B.goalScenario(d,'ethan','car','2026-10-29',{deadline:'2027-02-28',buyDate:'2027-02-28',price:3990,mode:'cash',sale:800,saleDate:'2027-03-01',loan:500,loanDate:'2027-02-28',repay:500,repayDate:'2027-02-28'});near(other.after,other.baseline-3990,'late sale excluded, same-day loan and repayment cancel');eq(other.conditional,true,'hypothetical proceeds clearly flagged');
}
// Reconciliation uses actual records and retains discrepancies; reviews are evidence snapshots.
{
 let t=basic();t.budgets=[];t.valuations.push({id:'closing',account:'e-main',date:'2026-11-01',amount:1920});t.exceptions.push({id:'paid',item:'pay',date:'2026-10-29',action:'paid'});t.transactions.push({id:'spend',person:'ethan',date:'2026-10-30',amount:80,account:'e-main'});let d=B.load(t,'2026-11-02'),r=B.reconcile(d,'ethan','2026-11-02'),row=r.accounts.find(x=>x.id==='e-main');near(row.expected,1920,'only paid salary and actual expense');near(row.difference,0,'bank agrees');let signature=r.signature;t.settings.push({person:'ethan',key:'reconcile.2026-10-29',value:JSON.stringify({date:'2026-11-02',signature,open:r.issues.length})});eq(B.reconcile(B.load(t,'2026-11-02'),'ethan','2026-11-02').changed,false,'review signature persists');t.transactions.push({id:'late',person:'ethan',date:'2026-10-31',amount:5,account:'e-main'});r=B.reconcile(B.load(t,'2026-11-02'),'ethan','2026-11-02');eq(r.changed,true,'late import invalidates review');near(r.accounts.find(x=>x.id==='e-main').difference,5,'discrepancy stays explicit');eq(t.valuations.find(x=>x.id==='closing').amount,1920,'no automatic balancing entry');
 t.exceptions=[];r=B.reconcile(B.load(t,'2026-11-02'),'ethan','2026-11-02');near(r.accounts.find(x=>x.id==='e-main').expected,-85,'unconfirmed salary is not actual income');
}
{
 let t=basic();t.valuations.find(x=>x.account==='e-food').amount=100;t.transactions.push({id:'large-shop',person:'ethan',date:'2026-10-29',amount:150,budget:'fun',account:'e-main'});let s=step(t);near(s.allocation,100,'existing pot cash reduces gross allocation');near(s.remaining,50,'opposing obligations can produce a withdrawal');eq(s.from,'e-food','withdrawal direction');let key=B.partialNetKey(s,25);t.moves.push({id:'back-half',person:'ethan',date:'2026-10-29',from:s.from,to:s.to,amount:25,key});near(step(t).remaining,25,'partial reverse instruction remains open');s=step(t);t.moves.push({id:'back-rest',person:'ethan',date:'2026-10-29',from:s.from,to:s.to,amount:25,key:s.key});near(B.balances(B.load(t,'2026-10-29'),'2026-10-29')['e-food'],50,'reverse partials leave actual budget balance');
}
{
 let t=basic();t.settings.push({person:'ethan',key:'lisa.guardFrom',value:'2026-10-29'},{person:'ethan',key:'lisa.paidBefore.e-lisa',value:3900});t.income.push({id:'gift',person:'ethan',name:'Direct contribution',account:'e-lisa',amount:50,unit:'once',start:'2027-04-02'});let d=B.load(t,'2026-10-29');near(B.planFor(d,'ethan',B.periodAt(d,'ethan','2026-10-29')).lines.find(x=>x.id==='lisa').amount,50,'future direct income reserves contribution allowance');near(B.lisa(d,'e-lisa','2026-10-29').onCourse,4000,'guarded yearly forecast totals 4000');
 t.settings.push({person:'ethan',key:'lisa.guardFrom.history',value:JSON.stringify([{from:'2026-10-29',on:true},{from:'2026-11-26',on:false}])});d=B.load(t,'2026-10-29');near(B.planFor(d,'ethan',B.periodAt(d,'ethan','2026-10-29')).lines.find(x=>x.id==='lisa').amount,50,'future off preserves current cap');near(B.planFor(d,'ethan',B.periodAt(d,'ethan','2026-11-26')).lines.find(x=>x.id==='lisa').amount,334,'future rule can be changed deliberately');
}
{
 let t=basic();t.settings.push({person:'ethan',key:'lisa.guardFrom',value:'2026-10-29'},{person:'ethan',key:'lisa.paidBefore.e-lisa',value:2004});near(B.lisa(B.load(t,'2026-10-29'),'e-lisa','2026-10-29').onCourse,4000,'repeated 334 contributions cap the final tax-year amount');
 let d=B.load(t,'2026-10-29'),before=B.today(d,'ethan','2026-10-29').safe;monitor(t);let s=step(t);d=B.load(t,'2026-10-29');let afterPurchase=B.today(d,'ethan','2026-10-29').safe;t.moves.push({id:'fund-monitor',person:'ethan',date:'2026-10-29',amount:s.remaining,from:s.from,to:s.to,key:s.key});near(B.today(B.load(t,'2026-10-29'),'ethan','2026-10-29').safe,afterPurchase,'net pot funding preserves daily allowance');eq(afterPurchase<before,true,'actual purchase reduces daily guide');
}
{
 let t=basic();t.settings.push({person:'ethan',key:'lisa.guardFrom',value:'2026-10-29'});t.moves.push({id:'part-lisa-1',person:'ethan',date:'2026-10-29',from:'e-main',to:'e-lisa',amount:100,key:'pay:2026-10-29:e-lisa'},{id:'part-lisa-2',person:'ethan',date:'2026-10-29',from:'e-main',to:'e-lisa',amount:234,key:'net:'+JSON.stringify({v:1,period:'2026-10-29',account:'e-lisa',offset:100,parts:[{key:'pay:2026-10-29:e-lisa',amount:234,reverse:false}]})},{id:'provider-statement',person:'ethan',date:'2026-10-30',from:'e-main',to:'e-lisa',amount:334,key:'lisa:in:oct'});let d=B.load(t,'2026-10-30');near(B.confirmedLisa(d,'ethan','2026-10-30').total,334,'provider total and two partial transfers count once');near(B.balances(d,'2026-10-30')['e-lisa'],334,'provider statement does not create extra cash');near(B.lisa(d,'e-lisa','2026-10-30').expectedBonusTotal,83.5,'bonus counted for actual partials once');
}
// A historical pot/budget mismatch must be funded before spare money is released.
{
 let t=basic();t.settings.find(x=>x.key==='start').value='2026-10-26';t.valuations.find(x=>x.account==='e-food').amount=100;t.valuations.push({id:'current-food',account:'e-food',date:'2026-10-29',amount:60,updated:1});t.transactions.push({id:'shop',person:'ethan',date:'2026-10-29',amount:150,budget:'fun',account:'e-main'});let s=step(t);near(s.fill,40,'remaining allowance catches an existing 40 pot gap');near(s.remaining,10,'one net withdrawal includes the budget catch-up');eq(s.from,'e-food','net direction retained');t.moves.push({id:'net-with-catchup',person:'ethan',date:'2026-10-29',from:s.from,to:s.to,amount:s.remaining,key:s.key,updated:2});let d=B.load(t,'2026-10-29');near(B.balances(d,'2026-10-29')['e-food'],50,'actual pot now equals 50 budget remaining');near(step(t).fill,0,'catch-up not requested twice');eq(B.todo(d,'ethan','2026-10-29').some(x=>/^back:fun:/.test(x.key)),false,'reimbursement accounted for once');
}
{
 let t=basic();t.settings.find(x=>x.key==='start').value='2026-10-26';t.valuations.find(x=>x.account==='e-food').amount=200;t.valuations.push({id:'current-food',account:'e-food',date:'2026-10-29',amount:100,updated:1});let d=B.load(t,'2026-10-29'),before=B.today(d,'ethan','2026-10-29').safe,forecast=B.goalForecast(d,'ethan','car','2026-10-29','2027-02-28').projected,s=step(t);near(s.allocation,0,'original payday needs no new allocation');near(s.remaining,100,'later cash gap still produces a funding instruction');near(s.fill,100,'cash gap distinguished from budget allocation');t.moves.push({id:'fill-only',person:'ethan',date:'2026-10-29',from:s.from,to:s.to,amount:s.remaining,key:s.key,updated:2});d=B.load(t,'2026-10-29');near(B.today(d,'ethan','2026-10-29').safe,before,'catch-up funding preserves daily affordability');near(B.goalForecast(d,'ethan','car','2026-10-29','2027-02-28').projected,forecast,'moving existing cash to meet budget cannot create car savings');near(step(t).fill,0,'funded target stays complete');
}
// A payday move made a penny short (a rounding slip in the bank) is done: no 1p instruction is left.
{
 let t=basic();t.moves.push({id:'lisa-made',person:'ethan',date:'2026-10-29',amount:333.99,from:'e-main',to:'e-lisa',key:'pay:2026-10-29:e-lisa'},{id:'fun-made',person:'ethan',date:'2026-10-29',amount:199.5,from:'e-main',to:'e-food',key:'pay:2026-10-29:e-food'});
 let d=B.load(t,'2026-10-30'),j=B.paydaySteps(d,'ethan','2026-10-30',B.periodAt(d,'ethan','2026-10-30'));
 eq(j.steps.filter(x=>x.account==='e-lisa'||x.account==='e-food').map(x=>[x.account,x.remaining]),[['e-food',0],['e-lisa',0]].filter(x=>j.steps.some(y=>y.account===x[0])),'pennies short counts as funded');
 eq(B.todo(d,'ethan','2026-10-30').filter(x=>x.payday&&x.type==='move'&&x.amount<1).length,0,'no move of pennies in To do');
 t.moves.find(x=>x.id==='fun-made').amount=150;d=B.load(t,'2026-10-30');near(B.paydaySteps(d,'ethan','2026-10-30').steps.find(x=>x.account==='e-food').remaining,50,'a real shortfall is still asked for');
}
// The LISA guard with family paying straight in: each top-up counts once (paid in once its day has come, still to come
// after), so the guard never allows more than £4,000 in the tax year, and it says the same as with the guard off
{
 const mk=g=>{const t=fixture();t.loans=[];if(g)t.settings.push({person:'ethan',key:'lisa.guardFrom',value:'2026-10-26'});t.settings.push({person:'ethan',key:'lisa.paidBefore.e-lisa',value:2600});t.income.push({id:'e-par',person:'ethan',name:'Family LISA top-up',amount:167,account:'e-lisa',unit:'month',on:'1',start:'2026-11-01'});t.moves.push({id:'m1',date:'2026-10-29',person:'ethan',from:'e-main',to:'e-lisa',amount:300,key:'pay:2026-10-29:e-lisa'});return t;};
 const off=B.lisa(B.load(mk(false),'2026-12-04'),'e-lisa','2026-12-04'),d=B.load(mk(true),'2026-12-04'),on=B.lisa(d,'e-lisa','2026-12-04');
 near(on.paidThisYear,off.paidThisYear,'guard: a top-up whose day has come is paid in');
 near(on.paidThisYear,2600+300+2*167,'guard: paid in is what went in before, the payday move and the November and December top-ups');
 near(on.expectedBonusTotal,off.expectedBonusTotal,'guard: the bonus to come counts the top-ups too');
 const line=B.planFor(d,'ethan',B.periodAt(d,'ethan','2026-12-04')).lines.find(l=>l.id==='e-lisa-b');
 near(line.amount,4000-(2600+300+2*167)-4*167,'guard: this payday\'s LISA saving leaves room only for the top-ups still to come');
 assert(on.onCourse<=4000.005,'guard: on course is never over £4,000: '+on.onCourse);n++;
}
// D7: the LISA guard is on unless it's been turned off: with nothing set, planned LISA saving is kept within £4,000
{
 const t=basic();t.settings=t.settings.filter(x=>!/^lisa\./.test(x.key));t.settings.push({person:'ethan',key:'lisa.paidBefore.e-lisa',value:3900});
 let d=B.load(t,'2026-10-29');
 eq(B.planningRule(d,'ethan','lisa.guardFrom','2026-10-29'),'2026-10-29','D7: the guard is on from the day you started');
 near(B.planFor(d,'ethan',B.periodAt(d,'ethan','2026-10-29')).lines.find(x=>x.id==='lisa').amount,100,'D7: so this payday asks for only the £100 of allowance left');
 t.settings.push({person:'ethan',key:'lisa.guardFrom.history',value:JSON.stringify([{from:'2026-10-29',on:false}])});d=B.load(t,'2026-10-29');
 eq(B.planningRule(d,'ethan','lisa.guardFrom','2026-10-29'),'','D7: turned off, it stays off');
 near(B.planFor(d,'ethan',B.periodAt(d,'ethan','2026-10-29')).lines.find(x=>x.id==='lisa').amount,334,'D7: and the full saving is planned');
}
console.log('All '+n+' planning checks passed: net cash conservation, partial/returned transfers, LISA caps, purchases, finance scenarios and reconciliation.');
