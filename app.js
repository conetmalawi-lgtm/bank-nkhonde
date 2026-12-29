/* Bank Nkhonde, application code. No build step and no dependencies.
   Where to look (search for these names):
     state and saving .... DEFAULT_STATE, persist(), markDirty(), backup(), restoreFile()
     calc() .............. all money rules: balances, loan due dates, penalties, year-end
     views ............... render(), renderMonth, renderLoans, renderYear, renderMembers,
                           renderAdmin, renderPaste, renderExport
     EXPORT .............. Excel (.xlsx) and Word (.docx) writers, PDF through print
   See README.md for the rules and the data model. */
var DEFAULT_STATE={
  "v": 2,
  "settings": {},
  "assume": false,
  "chargesToChifundo": false,
  "months": {}
};
(function(){
var MEMBERS_DEFAULT=[];
var MEMBERS=[],SEATS=[];
function seatIds(name,n){var a=[];for(var i=1;i<=n;i++)a.push(n>1?name+" "+i:name);return a;}
function buildSeats(){MEMBERS=S.members.map(function(m){return[m[0],m[1]];});SEATS=[];MEMBERS.forEach(function(m){seatIds(m[0],m[1]).forEach(function(id){SEATS.push({id:id,member:m[0]});});});}
function YR(){return Number(S.year)||2026;}
function CUR(){return S.cur||"MK";}
// Each year is a separate book. The open one is S.months; the others wait in S.books.
function changeYear(y){
  var b=S.books||(S.books={}),old=YR();if(y===old)return;
  b[old]=JSON.parse(JSON.stringify({months:S.months,members:S.members,settings:S.settings,chargeMember:S.chargeMember||"",chargesToChifundo:!!S.chargesToChifundo}));
  var n=b[y];S.year=y;S.months=n?n.months:{};
  if(n){S.members=n.members;S.settings=n.settings;S.chargesToChifundo=n.chargesToChifundo;if(n.chargeMember)S.chargeMember=n.chargeMember;else delete S.chargeMember;delete b[y];}
  buildSeats();markDirty();
}
// New groups start blank. The admin must type these before records can be entered.
var NEED=[["seed","seed"],["share","monthly share"],["rate","loan interest"],["pen","late penalty"],["dueMonths","months to repay a loan"]];
function missing(){return NEED.filter(function(n){return S.settings[n[0]]===undefined;}).map(function(n){return n[1];});}
function askAmounts(main){
  var x=missing();if(!x.length||RO())return false;
  main.append(el("p",{class:"hint",text:"Set your group's amounts first. Still blank: "+x.join(", ")+". Type 0 for anything your group does not use."}),el("button",{class:"btn",text:"Set amounts",onclick:function(){go("admin");}}));return true;
}
function DM(){var d=S.settings.dueMonths;return d===undefined?2:Math.max(1,Math.round(num(d)));}
function AUTO(){return S.autoPen!==false;}
function dueShort(d){if(d===undefined)return"";var y=YR()+Math.floor((d-1)/12);return MON[(d-1)%12].slice(0,3)+(y!==YR()?" "+y:"");}
function dueLabel(d){if(d===undefined)return"";var y=YR()+Math.floor((d-1)/12);return MON[(d-1)%12].slice(0,3)+" "+y;}
function ensureMembers(){if(!(S.v>=2)&&S.settings&&S.settings.dueMonths===undefined)S.settings.dueMonths=2;if(!S.members||!S.members.length)S.members=MEMBERS_DEFAULT.map(function(m){return[m[0],m[1]];});if(S.chargesToChifundo&&!S.chargeMember&&S.members.some(function(m){return m[0]==="Chifundo";}))S.chargeMember="Chifundo";/* older saved records */buildSeats();}
var MON=["January","February","March","April","May","June","July","August","September","October","November","December"];
var S=JSON.parse(JSON.stringify(DEFAULT_STATE));var KEY=window.NK_KEY||"sharpminds_nkhonde_2026";
function RO(){return!!window.NK_READONLY;} // approved members can look but not change
function loadSaved(){try{var saved=localStorage.getItem(KEY);if(saved){var P=JSON.parse(saved);if(P&&P.months){if(!P.settings){P=Object.assign(JSON.parse(JSON.stringify(DEFAULT_STATE)),P);P.v=2;}S=P;}}}catch(e){}}
loadSaved();
function persist(){if(RO())return true;try{localStorage.setItem(KEY,JSON.stringify(S));if(window.NK_CHANGED)window.NK_CHANGED();return true;}catch(e){return false;}}
var dirty=false,artifactApi=null,saving=false,saveMsg="";
ensureMembers();
var app=document.getElementById("app");

function el(tag,props){
  var e=document.createElement(tag);props=props||{};
  Object.keys(props).forEach(function(k){
    if(k==="class")e.className=props[k];
    else if(k==="text")e.textContent=props[k];
    else if(k.indexOf("on")===0)e.addEventListener(k.slice(2),props[k]);
    else e.setAttribute(k,props[k]);
  });
  for(var i=2;i<arguments.length;i++){var c=arguments[i];if(c==null)continue;if(Array.isArray(c))c.forEach(function(x){if(x!=null)e.append(x.nodeType?x:document.createTextNode(x));});else e.append(c.nodeType?c:document.createTextNode(c));}
  return e;
}
function PP(){return S.settings.pen===undefined&&!(S.v>=2)?30:num(S.settings.pen);}
function num(v){var n=Number(v);return isFinite(n)?n:0;}
function fmt(n){n=n||0;var r=Math.round(n);if(Math.abs(n-r)<0.005)return r.toLocaleString("en-US");return n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});}
function monthObj(m){if(!S.months[m])S.months[m]={rows:{}};if(!S.months[m].rows)S.months[m].rows={};return S.months[m];}
function rowObj(m,seat){var mo=monthObj(m);if(!mo.rows[seat])mo.rows[seat]={};return mo.rows[seat];}
var FIELDS=["seed","share","loan","rate","late","repay","extra"];
function touched(m){var mo=S.months[m];if(!mo)return false;if(mo.charges!==undefined)return true;var rows=mo.rows||{};for(var s in rows){for(var i=0;i<FIELDS.length;i++){if(rows[s][FIELDS[i]]!==undefined)return true;}}return false;}

function calc(){
  var std=num(S.settings.share),sd=num(S.settings.seed),dr=num(S.settings.rate);
  var seats={};SEATS.forEach(function(s){seats[s.id]={member:s.member,seed:0,base:0,shpen:0,interest:0,penAdd:0,extra:0,lent:0,due:0,repaid:0,run:0,tr:[]};});
  var months={},cumCollected=0,cumLoaned=0,cumCharges=0,charges=0;
  for(var m=1;m<=12;m++){
    var mo=S.months[m]||{rows:{}},t=touched(m),mc={collected:0,loaned:0,share:0,repay:0,t:t,pens:{},bf:{},bal:{},over:{},cur:{},dueM:{}};
    SEATS.forEach(function(s){
      var r=(mo.rows||{})[s.id]||{},a=seats[s.id];
      var share=t?num(r.share):(S.assume?std:0);
      a.base+=Math.min(share,std);a.shpen+=Math.max(0,share-std);
      if(m===1){a.seed+=t?num(r.seed):(S.assume?sd:0);}
      var loan=num(r.loan),rate=r.rate===undefined?dr:num(r.rate);
      var rep=num(r.repay),nl=loan*(1+rate/100);if(nl>0)a.tr.push({mo:m,rem:nl,dueM:m+DM(),pd:false});var left=rep;a.tr.forEach(function(x){if(left>0&&x.rem>0){var u=Math.min(left,x.rem);x.rem-=u;left-=u;}});var cur=0;a.tr.forEach(function(x){cur+=x.rem;});var auto=0;if(t&&AUTO()){a.tr.forEach(function(x){if(!x.pd&&!x.pn&&x.dueM<=m&&x.rem>0.5){var q=x.rem*PP()/100;x.rem+=q;x.pd=true;auto+=q;}});}var man=(r.late&&auto===0)?cur*PP()/100:0;if(man>0)a.tr.push({mo:m,rem:man,dueM:m,pd:true,pn:true});var pen=auto+man;mc.pens[s.id]=pen;mc.bf[s.id]=a.run;mc.over[s.id]=left;mc.cur[s.id]=cur;var dm;a.tr.forEach(function(x){if(!x.pn&&x.rem>0.5&&(dm===undefined||x.dueM<dm))dm=x.dueM;});mc.dueM[s.id]=dm;
      a.run=cur+pen;mc.bal[s.id]=a.run;a.lent+=loan;a.interest+=loan*rate/100;a.penAdd+=pen;a.extra+=num(r.extra);
      a.due+=nl+pen;a.repaid+=rep;
      mc.collected+=num(r.seed)+num(r.share)+num(r.repay)+num(r.extra);mc.loaned+=num(r.loan);mc.share+=num(r.share);mc.repay+=num(r.repay);
    });
    mc.charges=num(mo.charges);charges+=mc.charges;
    cumCollected+=mc.collected;cumLoaned+=mc.loaned;mc.balance=cumCollected-cumLoaned;
    months[m]=mc;
  }
  var income=0,seedT=0,baseT=0,owes=0;
  SEATS.forEach(function(s){var a=seats[s.id];a.out=a.due-a.repaid;a.income=a.interest+a.penAdd+a.extra+a.shpen;income+=a.income;seedT+=a.seed;baseT+=a.base;owes+=Math.max(0,a.out);});
  var per=SEATS.length?income/SEATS.length:0,members=[];
  MEMBERS.forEach(function(mm){
    var o={name:mm[0],seats:mm[1],seed:0,shares:0,inc:per*mm[1],owes:0,charges:0};
    SEATS.forEach(function(s){if(s.member===mm[0]){o.seed+=seats[s.id].seed;o.shares+=seats[s.id].base;o.owes+=seats[s.id].out;}});
    if(S.chargesToChifundo&&MEMBERS.some(function(x){return x[0]===S.chargeMember;}))o.charges=charges/SEATS.length*mm[1]-(mm[0]===S.chargeMember?charges:0);
    o.take=o.seed+o.shares+o.inc-o.charges;o.net=o.take-o.owes;members.push(o);
  });
  return{seats:seats,months:months,income:income,seedT:seedT,baseT:baseT,owes:owes,per:per,members:members,charges:charges};
}

/* ---------- views ---------- */
var view="home",lastMonth=0;
// Months opens the month last looked at, or this month if the open year is this year
function openMonth(){var d=new Date();return lastMonth||(d.getFullYear()===YR()?d.getMonth()+1:1);}
function route(){var h=location.hash.replace("#","");if(/^month-(1[0-2]|[1-9])$/.test(h)||h==="home"||h==="loans"||h==="year-end"||h==="members"||h==="admin"||h==="paste"||h==="export")view=h;else view="home";if(RO()&&(view==="members"||view==="admin"||view==="paste"))view="home";render();}
window.addEventListener("hashchange",route);
function go(v){if(location.hash==="#"+v)route();else location.hash="#"+v;}

var storeOk=true,lastSaved="";
function markDirty(){storeOk=persist();lastSaved=new Date().toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});var b=document.getElementById("savebar");if(b)updateSaveBar(b);}
function updateSaveBar(b){
  b.textContent="";var nk=window.NK&&NK.opened?NK:null;
  b.className=storeOk&&!(nk&&nk.warn)?"savebar":"savebar warn";
  b.append(el("span",{text:storeOk&&nk?(nk.text||""):storeOk?("Saved on this device"+(lastSaved?" at "+lastSaved:"")+". Press Backup now and then."):"This browser would not save. Use Backup to keep your work."}));
}
function backup(){
  var blob=new Blob([JSON.stringify(S)],{type:"application/json"});var a=document.createElement("a");
  a.href=URL.createObjectURL(blob);a.download="bank-nkhonde-backup-"+new Date().toISOString().slice(0,10)+".json";document.body.append(a);a.click();a.remove();
}
function restoreFile(f){
  var r=new FileReader();r.onload=function(){try{var P=JSON.parse(r.result);if(!P||!P.months||!P.settings)throw 0;if(!confirm("Replace everything in the app with this backup?"))return;S=P;ensureMembers();persist();render();}catch(e){alert("That file is not a Bank Nkhonde backup.");}};r.readAsText(f);
}
// Left panel: always showing on a computer, opened with the menu button on a phone
var menuOpen=false,acct=document.getElementById("account");
function setMenu(on){
  var was=menuOpen;menuOpen=on;document.body.classList.toggle("menu",on);
  var b=document.getElementById("menubtn");if(!b)return;b.setAttribute("aria-expanded",on?"true":"false");
  if(on&&!was)document.querySelector(".shut").focus();else if(was&&!on)b.focus({preventScroll:true});
}
document.addEventListener("keydown",function(e){if(e.key==="Escape"&&menuOpen)setMenu(false);});
function render(){
  app.textContent="";
  function own(x){return RO()?"":x;}
  var bar=el("div",{id:"savebar",class:"savebar"});updateSaveBar(bar);
  function item(v,text){return el("a",{href:"#"+v,class:"tab"+(view===v||(v.indexOf("month-")===0&&view.indexOf("month-")===0)?" act":""),text:text,onclick:function(){setMenu(false);}});}
  function act(text,f){return el("button",{type:"button",class:"tab",text:text,onclick:function(){setMenu(false);f();}});}
  var nav=el("nav",{class:"side",id:"side","aria-label":"Menu"},
    el("div",{class:"brand"},el("img",{src:"icons/icon-192.png",alt:"",width:"38",height:"38"}),el("strong",{text:"Bank Nkhonde"}),el("button",{type:"button",class:"shut",text:"\u00d7","aria-label":"Close menu",onclick:function(){setMenu(false);}})),
    item("home","Home"),el("div",{class:"cap",text:"Records "+YR()}),item("month-"+openMonth(),"Months"),item("loans","Loans"),item("year-end","Year-end"),item("export","Export"));
  if(!RO())nav.append(el("div",{class:"cap",text:"Manage"}),item("members","Members"),item("paste","Paste from WhatsApp"),item("admin","Admin"));
  nav.append(el("div",{class:"cap",text:"Safe copy"}),act("Backup",backup));
  if(!RO())nav.append(act("Restore",function(){document.getElementById("restore").click();}));
  if(acct)nav.append(acct);
  var head=el("header",{},el("button",{type:"button",class:"menubtn",id:"menubtn","aria-label":"Open menu","aria-controls":"side",onclick:function(){setMenu(true);}},el("span"),el("span"),el("span")),
    el("div",{},el("h1",{text:(window.NK&&NK.s&&NK.s.group)||"Bank Nkhonde"}),el("p",{class:"sub",text:"Savings and loans record"})));
  var main=el("main");
  app.append(el("div",{class:"shell"},nav,el("div",{class:"scrim",onclick:function(){setMenu(false);}}),el("div",{class:"page"},head,bar,main)));setMenu(menuOpen);
  var ri=el("input",{type:"file",id:"restore",accept:".json,application/json",style:"display:none"});ri.addEventListener("change",function(){if(ri.files[0])restoreFile(ri.files[0]);ri.value="";});app.append(ri);
  if(view==="home")renderHome(main);else if(view==="loans")renderLoans(main);else if(view==="year-end")renderYear(main);else if(view==="members")renderMembers(main);else if(view==="admin")renderAdmin(main);else if(view==="paste")renderPaste(main);else if(view==="export")renderExport(main);else renderMonth(main,Number(view.split("-")[1]));
  if(RO()&&view.indexOf("month-")===0){main.querySelectorAll("input").forEach(function(i){i.disabled=true;i.placeholder="";});main.querySelectorAll("button,p.hint").forEach(function(x){x.remove();});if(!S.members.length)main.append(el("p",{class:"hint",text:"The group admin has not added any records yet."}));}
  
}

function inp(m,seat,field,ph,wide){
  var r=((S.months[m]||{}).rows||{})[seat]||{};var v=r[field];
  var i=el("input",{type:"number",inputmode:"decimal",step:"any",placeholder:ph||"",class:"num"+(wide?" w":"")});
  if(v!==undefined)i.value=v;
  i.addEventListener("input",function(){var o=rowObj(m,seat);if(i.value==="")delete o[field];else o[field]=Number(i.value);markDirty();updateMonthCalc(m);});
  return i;
}
var cellRefs={};
function renderMonth(main,m){
  cellRefs={};
  lastMonth=m;
  var pick=el("select",{id:"mfilter",class:"txt","aria-label":"Month"});
  MON.forEach(function(n,i){var o=el("option",{value:String(i+1),text:n+(touched(i+1)?" \u2713":"")});if(i+1===m)o.selected=true;pick.append(o);});
  pick.addEventListener("change",function(){go("month-"+pick.value);});
  function step(to,sign,word){return to<1||to>12?el("span",{class:"off","aria-hidden":"true",text:sign}):el("a",{href:"#month-"+to,text:sign,"aria-label":word+" month, "+MON[to-1]});}
  main.append(el("div",{class:"mhead"},el("h2",{text:MON[m-1]+" "+YR()}),el("div",{class:"step"},step(m-1,"\u2039","Previous"),pick,step(m+1,"\u203a","Next"))));
  if(!S.members.length){main.append(el("p",{class:"hint",text:"Add your group's members first, then come back here."}),el("button",{class:"btn",text:"Add members",onclick:function(){go("members");}}));return;}
  if(askAmounts(main))return;
  main.append(el("p",{class:"hint",text:"Leave Rate % blank to use your group's interest of "+num(S.settings.rate)+"%."}));
  if(!touched(m)&&m===1)main.append(el("p",{class:"hint",text:"Start here. Press 'Fill standard amounts' to put the usual seed and share against every seat, then add loans and repayments from the month's summary and press Save."}));
  var tools=el("div",{class:"tools"},
    el("button",{class:"btn ghost",text:"Fill standard amounts",onclick:function(){SEATS.forEach(function(s){var o=rowObj(m,s.id);if(o.share===undefined)o.share=num(S.settings.share);if(m===1&&o.seed===undefined)o.seed=num(S.settings.seed);});markDirty();render();}}),
    el("label",{class:"inline"},"Bank charges this month ("+CUR()+") ",(function(){var i=el("input",{type:"number",step:"any",class:"num",inputmode:"decimal"});var c=(S.months[m]||{}).charges;if(c!==undefined)i.value=c;i.addEventListener("input",function(){var mo=monthObj(m);if(i.value==="")delete mo.charges;else mo.charges=Number(i.value);markDirty();updateMonthCalc(m);});return i;})()));
  main.append(tools);
  var head=["Seat"];if(m===1)head.push("Seed");head.push("Share","Owed from before","New loan","Rate %","Repaid","Balance after repaid","Late (+"+PP()+"%)","Extra interest paid","Final balance","Loan due");
  var tb=el("table",{class:"grid"}),thead=el("thead"),trh=el("tr");
  head.forEach(function(h,i){var th=el("th",{text:h});if(h==="Rate %")th.title="Interest rate for this month's new loan. Blank uses the default ("+S.settings.rate+"%).";if(h==="Final balance")th.title="What the member owes at the end of the month: the balance after repaid, plus the late charge if ticked.";if(h==="Balance after repaid")th.title="Owed from before, plus any new loan with its interest, minus what was repaid. The late charge is worked out on this amount.";if(h==="Owed from before")th.title="What the member owed at the end of last month. Repayments are taken off this first.";if(h.indexOf("Late")===0)th.title="A loan must be paid in full by its due month. If something is still owing after that month, the late charge is added automatically. You can also tick this to add it by hand.";if(h==="Extra interest paid")th.title="Interest paid in cash on its own, such as payments towards a target.";trh.append(th);});
  thead.append(trh);tb.append(thead);var tbody=el("tbody");
  SEATS.forEach(function(s){
    var tr=el("tr");tr.append(el("td",{class:"seat",text:s.id}));
    if(m===1)tr.append(el("td",{},inp(m,s.id,"seed","")));
    var bfc=el("td",{class:"due"});cellRefs["bf:"+s.id]=bfc;var curc=el("td",{class:"due"});cellRefs["cur:"+s.id]=curc;
    tr.append(el("td",{},inp(m,s.id,"share","")),bfc,el("td",{},inp(m,s.id,"loan","",true)),el("td",{},inp(m,s.id,"rate","")),el("td",{},inp(m,s.id,"repay","",true)),curc,lateCell(m,s.id),el("td",{},inp(m,s.id,"extra","")));
    var due=el("td",{class:"due",text:""});cellRefs[s.id]=due;var dtd=el("td",{class:"due dcol"});cellRefs["dueM:"+s.id]=dtd;tr.append(due,dtd);tbody.append(tr);
  });
  tb.append(tbody);tb.className="grid mon";Array.prototype.forEach.call(tbody.rows,function(r){Array.prototype.forEach.call(r.cells,function(c,i){c.setAttribute("data-label",head[i]||"");});});
  var tf=el("tfoot"),trf=el("tr",{class:"tot"});trf.append(el("td",{text:"Total"}));
  var tots={};var cols=m===1?["seed","share","bf","loan","","repay","cur","pen","extra","due",""]:["share","bf","loan","","repay","cur","pen","extra","due",""];
  cols.forEach(function(c){var td=el("td",{class:"r"});if(c)tots[c]=td;trf.append(td);});
  Array.prototype.forEach.call(trf.cells,function(c,i){c.setAttribute("data-label",i?head[i]:"");});tf.append(trf);tb.append(tf);cellRefs._tot=tots;
  main.append(el("div",{class:"scroll"},tb));
  var sum=el("div",{class:"cards",id:"msum"});main.append(sum);
  updateMonthCalc(m);
}
function lateCell(m,seat){
  var r=((S.months[m]||{}).rows||{})[seat]||{};var c=el("input",{type:"checkbox"});c.checked=!!r.late;
  var sp=el("span",{class:"penamt"});cellRefs["pen:"+seat]=sp;
  c.addEventListener("change",function(){var o=rowObj(m,seat);if(c.checked)o.late=true;else delete o.late;markDirty();updateMonthCalc(m);});
  return el("td",{class:"latec"},c,sp);
}
function updateMonthCalc(m){
  var C=calc(),mc=C.months[m],T={seed:0,share:0,bf:0,loan:0,pen:0,repay:0,extra:0,due:0,cur:0};
  SEATS.forEach(function(s){
    var r=((S.months[m]||{}).rows||{})[s.id]||{},pen=mc.pens[s.id]||0,bf=mc.bf[s.id]||0,bal=mc.bal[s.id]||0,over=mc.over[s.id]||0,cur=mc.cur[s.id]||0;T.cur+=cur;if(cellRefs["cur:"+s.id])cellRefs["cur:"+s.id].textContent=cur>0.5?fmt(cur):"";
    T.seed+=num(r.seed);T.share+=num(r.share);T.bf+=bf;T.loan+=num(r.loan);T.pen+=pen;T.repay+=num(r.repay);T.extra+=num(r.extra);T.due+=bal;
    var bc=cellRefs[s.id];if(bc){bc.textContent=bal>0.5?fmt(bal):(over>0.5?"Overpaid "+fmt(over):"");bc.className="due"+(bal>0.5?" owe":"");}
    if(cellRefs["bf:"+s.id])cellRefs["bf:"+s.id].textContent=bf>0.5?fmt(bf):"";
    if(cellRefs["pen:"+s.id])cellRefs["pen:"+s.id].textContent=pen?"+"+fmt(pen):"";
    var dcl=cellRefs["dueM:"+s.id];if(dcl){var dmv=mc.dueM[s.id],ov=dmv!==undefined&&dmv<=m;dcl.textContent=dmv===undefined?"":(ov?"Overdue "+dueShort(dmv):"Due "+dueShort(dmv));dcl.title=dmv===undefined?"":(ov?"This loan was due in "+dueLabel(dmv)+" and is not fully paid.":"Due in "+dueLabel(dmv)+".");dcl.className="due dcol"+(ov?" owe":"");}
  });
  var tt=cellRefs._tot||{};Object.keys(tt).forEach(function(k){tt[k].textContent=T[k]?fmt(T[k]):"";});
  var box=document.getElementById("msum");if(!box)return;box.textContent="";
  function card(l,v,cls){return el("div",{class:"card "+(cls||"")},el("div",{class:"lab",text:l}),el("div",{class:"val",text:CUR()+" "+fmt(v)}));}
  box.append(card("Total collected",mc.collected),card("Loans issued out",mc.loaned),card("Bank charges",mc.charges),card("Left in account (running)",mc.balance));
}

function applySeatMap(map){Object.keys(S.months).forEach(function(m){var rows=S.months[m].rows||{},nr={};Object.keys(rows).forEach(function(id){var n=(id in map)?map[id]:id;if(n)nr[n]=rows[id];});S.months[m].rows=nr;});}
function seatHasData(id){for(var m in S.months){var r=(S.months[m].rows||{})[id];if(r){for(var i=0;i<FIELDS.length;i++){if(r[FIELDS[i]]!==undefined)return true;}}}return false;}
function memberHasData(idx){return seatIds(S.members[idx][0],S.members[idx][1]).some(seatHasData);}
function nameError(name,n,except){
  name=(name||"").trim();if(!name)return "Type a name.";if(!(n>=1&&n<=30&&n===Math.floor(n)))return "Seats must be a whole number from 1 to 30.";
  var mine=seatIds(name,n).map(function(x){return x.toLowerCase();});
  for(var i=0;i<S.members.length;i++){if(i===except)continue;var theirs=seatIds(S.members[i][0],S.members[i][1]).map(function(x){return x.toLowerCase();});
    if(S.members[i][0].toLowerCase()===name.toLowerCase()||mine.some(function(x){return theirs.indexOf(x)>=0;}))return "Another member already uses the name "+name+".";}
  return "";
}
function setMember(idx,name,n){
  name=name.trim();var old=S.members[idx],oldIds=seatIds(old[0],old[1]),newIds=seatIds(name,n),map={};
  for(var i=newIds.length;i<oldIds.length;i++){if(seatHasData(oldIds[i]))return "Seat "+oldIds[i]+" has entries, so it cannot be removed. Clear its entries first.";}
  oldIds.forEach(function(id,i){map[id]=i<newIds.length?newIds[i]:null;});
  applySeatMap(map);if(S.chargeMember===old[0])S.chargeMember=name;
  S.members[idx]=[name,n];buildSeats();markDirty();return "";
}
function removeMember(idx){
  var old=S.members[idx],map={};seatIds(old[0],old[1]).forEach(function(id){map[id]=null;});applySeatMap(map);
  if(S.chargeMember===old[0])delete S.chargeMember;S.members.splice(idx,1);buildSeats();markDirty();
}
function renderMembers(main){
  main.append(el("h2",{text:"Members and seats"}));
  main.append(el("p",{class:"hint",text:"Add a new member, rename someone, or change how many seats a member has. Entries already made follow the new name. A seat can only be removed once it has no entries."}));
  var msg=el("p",{class:"warn",text:""});
  var tb=el("table",{class:"grid ro mem"}),hr=el("tr");["Member","Seats",""].forEach(function(h){hr.append(el("th",{text:h}));});tb.append(el("thead",{},hr));
  var bd=el("tbody");
  S.members.forEach(function(mm,idx){
    var ni=el("input",{type:"text",class:"txt",value:mm[0],maxlength:"30"}),si=el("input",{type:"number",class:"num",min:"1",max:"30",value:String(mm[1])});
    function commit(){var e=nameError(ni.value,Number(si.value),idx);if(!e)e=setMember(idx,ni.value,Number(si.value));if(e){msg.textContent=e;ni.value=mm[0];si.value=mm[1];}else{render();}}
    ni.addEventListener("change",commit);si.addEventListener("change",commit);
    var act=el("td",{class:"r"});
    function askBtn(){act.textContent="";act.append(el("button",{class:"btn ghost",text:"Remove",onclick:function(){
      act.textContent="";var has=memberHasData(idx);
      act.append(el("span",{class:"warn",text:has?"Delete "+mm[0]+" and all their entries? ":"Remove "+mm[0]+"? "}),el("button",{class:"btn",text:"Yes, remove",onclick:function(){removeMember(idx);render();}}),el("button",{class:"btn ghost",text:"Cancel",onclick:askBtn}));}}));}
    askBtn();
    bd.append(el("tr",{},el("td",{class:"seat"},ni),el("td",{class:"r"},si),act));
  });
  tb.append(bd);main.append(el("div",{class:"scroll"},tb));
  var tot=0;S.members.forEach(function(m){tot+=m[1];});
  main.append(el("p",{class:"hint",text:S.members.length+" members, "+tot+" seats in total."}));
  main.append(el("h3",{text:"Add a new member"}));
  var an=el("input",{type:"text",class:"txt",placeholder:"Name",maxlength:"30"}),as=el("input",{type:"number",class:"num",min:"1",max:"30"});
  var add=el("button",{class:"btn",text:"Add member",onclick:function(){var e=nameError(an.value,Number(as.value),-1);if(e){msg.textContent=e;return;}S.members.push([an.value.trim(),Number(as.value)]);buildSeats();markDirty();render();}});
  main.append(el("div",{class:"tools"},an,el("label",{class:"inline"},"Seats ",as),add));
  main.append(msg);
}

/* ---------- home: the first page after login ---------- */
function plural(n,w){return n+" "+w+(n===1?"":"s");}
function renderHome(main){
  var C=calc(),d=new Date(),ny=d.getFullYear(),M=ny===YR()?d.getMonth()+1:(ny>YR()?12:1),last=0,m;
  for(m=1;m<=12;m++)if(touched(m))last=m;
  var nk=window.NK&&NK.opened?NK:null,nm=nk&&nk.s.name.indexOf("@")<0?nk.s.name.trim().split(/\s+/)[0]:"";
  main.append(el("h2",{class:"hello",text:nm?"Welcome, "+nm:"Welcome"}),
    el("p",{class:"asof",text:last?"Your group's position from the records up to "+MON[last-1]+" "+YR()+".":(RO()?"The group admin has not added any records yet.":"Follow these steps to get your group ready.")}));

  // A new group: what to do first
  if(!last){
    if(RO())return;
    var noAmt=missing().length>0,noMem=!S.members.length,ol=el("ol",{class:"steps"});
    [[!noAmt,"Set your group's amounts","Seed, monthly share, interest, penalty and time to repay.","Set amounts",function(){go("admin");},true],
     [!noMem,"Add your members","Type each name and how many seats they hold.","Add members",function(){go("members");},true],
     [false,"Record your first month","Enter shares, loans and repayments.","Open "+MON[M-1],function(){go("month-"+M);},!noAmt&&!noMem]].forEach(function(x){
      var next=!x[0]&&x[5]&&!ol.querySelector(".btn:not(.ghost)");
      ol.append(el("li",{class:x[0]?"done":""},el("div",{},el("strong",{text:x[1]}),el("p",{text:x[2]})),x[0]?el("span",{class:"ok",text:"\u2713 Done"}):(x[5]?el("button",{class:"btn"+(next?"":" ghost"),text:x[3],onclick:x[4]}):"")));});
    if(nk&&nk.openGroup)ol.append(el("li",{},el("div",{},el("strong",{text:"Invite members"}),el("p",{text:"Share the group code so they can see the records on their phones."})),el("button",{class:"btn ghost",text:"Get the code",onclick:nk.openGroup})));
    main.append(ol);return;
  }

  function card(lab,val,to,warn){return el("a",{class:"card",href:"#"+to},el("div",{class:"lab",text:lab}),el("div",{class:"val"+(warn?" warn":""),text:CUR()+" "+fmt(val)}));}
  main.append(el("div",{class:"cards"},card("Left in account",C.months[last].balance,"month-"+last),card("Loans still owing",C.owes,"loans",C.owes>0.5),
    card("Interest and penalties",C.income,"year-end"),card("Collected in "+MON[M-1],C.months[M].collected,"month-"+M)));

  main.append(el("div",{class:"quick"},el("button",{class:"btn",text:(RO()?"View ":"Record ")+MON[M-1],onclick:function(){go("month-"+M);}}),
    el("button",{class:"btn ghost",text:"See loans",onclick:function(){go("loans");}}),el("button",{class:"btn ghost",text:"Year-end payouts",onclick:function(){go("year-end");}}),
    nk&&nk.openGroup&&!RO()?el("button",{class:"btn ghost",text:"Invite members",onclick:nk.openGroup}):""));

  // What needs doing
  var ul=el("ul",{class:"todo"});
  function row(kind,title,text,f){ul.append(el("li",{class:kind},el("button",{type:"button",onclick:f},el("span",{},el("strong",{text:title}),el("span",{class:"more",text:text})),el("span",{class:"go","aria-hidden":"true",text:"\u203a"}))));}
  function owing(test){var l=[];SEATS.forEach(function(s){var a=0;C.seats[s.id].tr.forEach(function(x){if(x.rem>0.5&&test(x))a+=x.rem;});if(a>0.5)l.push([s.id,a]);});return l.sort(function(a,b){return b[1]-a[1];});}
  function names(l){return l.slice(0,3).map(function(x){return x[0]+": "+CUR()+" "+fmt(x[1]);}).join(", ")+(l.length>3?" and "+(l.length-3)+" more":"");}
  if(nk&&nk.waiting&&nk.openGroup&&!RO())row("info",plural(nk.waiting,"person").replace("persons","people")+" waiting to join","Approve only people you know.",nk.openGroup);
  function late(x){return x.pd||x.pn||x.dueM<M;}
  var over=owing(late),due=owing(function(x){return !late(x)&&x.dueM===M;});
  if(over.length)row("bad",plural(over.length,"overdue loan"),names(over),function(){go("loans");});
  if(due.length)row("soon",plural(due.length,"loan")+" due in "+MON[M-1],names(due),function(){go("loans");});
  var rows=(S.months[M]||{}).rows||{},no=SEATS.filter(function(s){return !num((rows[s.id]||{}).share);});
  if(no.length)row("soon",plural(no.length,"seat")+" with no share recorded for "+MON[M-1],no.slice(0,3).map(function(s){return s.id;}).join(", ")+(no.length>3?" and "+(no.length-3)+" more":""),function(){go("month-"+M);});
  main.append(el("h3",{text:"Needs attention"}));
  if(ul.children.length)main.append(ul);else main.append(el("p",{class:"clear",text:"\u2713 Everything is up to date for "+MON[M-1]+"."}));
}

function renderLoans(main){
  var C=calc();
  main.append(el("h2",{text:"Loans tracker"}));
  var open=SEATS.filter(function(s){return C.seats[s.id].out>0.5;});
  var totOut=0;open.forEach(function(s){totOut+=C.seats[s.id].out;});
  main.append(el("div",{class:"cards"},el("div",{class:"card"},el("div",{class:"lab",text:"Total still owing"}),el("div",{class:"val warn",text:CUR()+" "+fmt(totOut)})),el("div",{class:"card"},el("div",{class:"lab",text:"Members with a balance"}),el("div",{class:"val",text:String(open.length)}))));
  var any=SEATS.some(function(s){return C.seats[s.id].lent>0;});
  if(!any){main.append(el("p",{class:"hint",text:"No loans entered yet. Add new loans and repayments in the month tabs and they will appear here."}));return;}
  main.append(el("h3",{text:"Balance by seat"}));
  var tb=el("table",{class:"grid ro"}),th=el("tr");["Seat","Lent","Interest + penalty","Total due","Repaid","Still owes"].forEach(function(h){th.append(el("th",{text:h}));});
  tb.append(el("thead",{},th));var bd=el("tbody");
  SEATS.forEach(function(s){var a=C.seats[s.id];if(!a.lent&&!a.penAdd)return;
    var tr=el("tr");tr.append(el("td",{class:"seat",text:s.id}),el("td",{class:"r",text:fmt(a.lent)}),el("td",{class:"r",text:fmt(a.interest+a.penAdd)}),el("td",{class:"r",text:fmt(a.due)}),el("td",{class:"r",text:fmt(a.repaid)}),el("td",{class:"r"+(a.out>0.5?" warn":""),text:a.out>0.5?fmt(a.out):(a.out<-0.5?"Overpaid "+fmt(-a.out):"Cleared")}));bd.append(tr);});
  tb.append(bd);main.append(el("div",{class:"scroll"},tb));
  main.append(el("h3",{text:"All loans issued"}));
  var t2=el("table",{class:"grid ro"}),h2=el("tr");["Month","Seat","Loan","Rate %","Interest","Total due","Due","Status"].forEach(function(h){h2.append(el("th",{text:h}));});
  t2.append(el("thead",{},h2));var b2=el("tbody");
  for(var m=1;m<=12;m++){var mo=S.months[m];if(!mo)continue;SEATS.forEach(function(s){var r=(mo.rows||{})[s.id];if(!r||!num(r.loan))return;var rate=r.rate===undefined?num(S.settings.rate):num(r.rate),int=num(r.loan)*rate/100;var tl=(C.seats[s.id].tr||[]).filter(function(x){return !x.pn&&x.mo===m;})[0];
    b2.append(el("tr",{},el("td",{text:MON[m-1].slice(0,3)}),el("td",{class:"seat",text:s.id}),el("td",{class:"r",text:fmt(num(r.loan))}),el("td",{class:"r",text:String(rate)}),el("td",{class:"r",text:fmt(int)}),el("td",{class:"r",text:fmt(num(r.loan)+int)}),el("td",{class:"r",text:tl?dueLabel(tl.dueM):""}),el("td",{class:"r"+(tl&&tl.rem>=0.5&&tl.pd?" warn":""),text:!tl?"":(tl.rem<0.5?(tl.pd?"Paid (late)":"Paid"):(tl.pd?"Overdue, "+PP()+"% added":"Open"))})));});}
  t2.append(b2);main.append(el("div",{class:"scroll"},t2));
}

function setting(label,key,suffix){
  var i=el("input",{type:"number",step:"any",class:"num w",inputmode:"decimal"});i.value=S.settings[key]===undefined?"":S.settings[key];if(S.locked)i.disabled=true;
  i.addEventListener("input",function(){if(i.value==="")delete S.settings[key];else S.settings[key]=Number(i.value)||0;markDirty();});
  return el("label",{class:"inline"},label+" ",i,suffix||"");
}
function chargeSetting(){
  var c=el("input",{type:"checkbox"});c.checked=!!S.chargesToChifundo;c.addEventListener("change",function(){S.chargesToChifundo=c.checked;markDirty();render();});
  var sel=el("select",{class:"txt"});var cur=S.chargeMember||"";if(!S.members.some(function(m){return m[0]===cur;}))cur="";sel.append(el("option",{value:"",text:"Choose a member"}));
  S.members.forEach(function(m){var o=el("option",{value:m[0],text:m[0]});if(m[0]===cur)o.selected=true;sel.append(o);});
  sel.addEventListener("change",function(){S.chargeMember=sel.value;if(!sel.value)delete S.chargeMember;markDirty();render();});
  return el("label",{class:"inline"},c," Bank charges are paid by ",sel,". At year-end, pay them back and split the cost across all seats");
}

var adminOpen=false;
function renderAdmin(main){
  main.append(el("h2",{text:"Admin"}));
  if(S.pin&&!adminOpen){
    var pi=el("input",{type:"password",class:"txt",placeholder:"Enter PIN",inputmode:"numeric"});
    var msg=el("span",{class:"warn"});
    var go=function(){if(pi.value===String(S.pin)){adminOpen=true;render();}else{msg.textContent="Wrong PIN.";}};
    pi.addEventListener("keydown",function(e){if(e.key==="Enter")go();});
    main.append(el("div",{class:"settings"},el("div",{text:"This page is protected. Enter the PIN to change amounts."}),pi,el("button",{class:"btn",text:"Open",onclick:go}),msg));
    return;
  }
  var seats=SEATS.length,sd=num(S.settings.seed),sh=num(S.settings.share);
  main.append(el("div",{class:"cards"},
    el("div",{class:"card"},el("div",{class:"lab",text:"Seats"}),el("div",{class:"val",text:String(seats)})),
    el("div",{class:"card"},el("div",{class:"lab",text:"Seed expected (January)"}),el("div",{class:"val",text:CUR()+" "+fmt(seats*sd)})),
    el("div",{class:"card"},el("div",{class:"lab",text:"Shares expected each month"}),el("div",{class:"val",text:CUR()+" "+fmt(seats*sh)})),
    el("div",{class:"card"},el("div",{class:"lab",text:"Seed + 12 months of shares"}),el("div",{class:"val",text:CUR()+" "+fmt(seats*(sd+12*sh))}))));
  main.append(el("p",{class:"hint",text:"Set the amounts once here. Every month uses them as the standard, and the year-end figures are worked out from them. Lock them when you are happy so nobody changes them by accident."}));
  var chk=function(label,key){var c=el("input",{type:"checkbox"});c.checked=!!S[key];if(S.locked)c.disabled=true;c.addEventListener("change",function(){S[key]=c.checked;markDirty();render();});return el("label",{class:"inline"},c," "+label);};
  var ac=el("input",{type:"checkbox"});ac.checked=S.autoPen!==false;if(S.locked)ac.disabled=true;ac.addEventListener("change",function(){S.autoPen=ac.checked;markDirty();render();});var acl=el("label",{class:"inline"},ac," Add the late penalty automatically when a loan is still unpaid after its due month");
  var cs=chargeSetting();if(S.locked){var q=cs.querySelectorAll("input,select");for(var k=0;k<q.length;k++)q[k].disabled=true;}
  var ys=el("select",{class:"txt",id:"yr"}),ny=new Date().getFullYear(),yl=[YR()];for(var yy=ny-1;yy<=ny+1;yy++)yl.push(yy);Object.keys(S.books||{}).forEach(function(k){yl.push(Number(k));});
  yl.filter(function(v,i){return yl.indexOf(v)===i;}).sort().forEach(function(v){var o=el("option",{value:String(v),text:String(v)+((S.books||{})[v]?" (has records)":"")});if(v===YR())o.selected=true;ys.append(o);});
  ys.addEventListener("change",function(){var y=Number(ys.value),has=(S.books||{})[y];
    if(confirm(has?"Open the "+y+" records? Your "+YR()+" records are kept.":"Start "+y+" with empty months?\n\nMembers and amounts are carried over. Your "+YR()+" records are kept, and you can come back to them here.\n\nLoans still unpaid in "+YR()+" are not carried over."))changeYear(y);render();});
  var cu=el("input",{type:"text",class:"txt",id:"cur",maxlength:"5",value:CUR(),style:"min-width:0;width:90px;flex:none"});cu.addEventListener("change",function(){var v=cu.value.trim().toUpperCase();if(!/^[A-Z$]{1,5}$/.test(v)){cu.value=CUR();return;}S.cur=v;markDirty();render();});if(S.locked){ys.disabled=true;cu.disabled=true;}
  main.append(el("div",{class:"settings"},
    el("label",{class:"inline"},"Year ",ys),el("label",{class:"inline"},"Currency ",cu," such as MK, ZMW, TZS, KES or USD. This changes the label, not the amounts."),
    setting("Seed per seat ("+CUR()+")","seed"),setting("Monthly share per seat ("+CUR()+")","share"),setting("Default loan interest (%)","rate"),setting("Late penalty (%)","pen"),setting("Months allowed to repay a loan","dueMonths"),acl,
    chk("Treat months with nothing entered as fully paid (use this to see December before it is in)","assume"),cs));
  var lk=el("button",{class:"btn"+(S.locked?" ghost":""),text:S.locked?"Unlock amounts":"Lock amounts",onclick:function(){S.locked=!S.locked;markDirty();render();}});
  main.append(el("h3",{text:"Lock"}),el("div",{class:"tools"},lk,el("span",{class:"hint",style:"margin:0",text:S.locked?"Amounts are locked.":"Amounts can be edited."})));
  main.append(el("h3",{text:"Fill every month"}));
  var fillBtn=el("button",{class:"btn ghost",text:"Fill standard amounts in all 12 months"});
  var note=el("span",{class:"hint",style:"margin:0",text:"Puts the seed (January) and the monthly share into every seat that is still blank. Anything you already typed stays."});
  fillBtn.addEventListener("click",function(){
    if(missing().length){note.textContent="Set the amounts above first. Still blank: "+missing().join(", ")+".";return;}
    if(fillBtn.dataset.sure!=="1"){fillBtn.dataset.sure="1";fillBtn.textContent="Yes, fill all months";note.textContent="Tap again to confirm.";return;}
    for(var m=1;m<=12;m++){SEATS.forEach(function(s){var o=rowObj(m,s.id);if(o.share===undefined)o.share=num(S.settings.share);if(m===1&&o.seed===undefined)o.seed=num(S.settings.seed);});}
    markDirty();render();
  });
  main.append(el("div",{class:"tools"},fillBtn,note));
  main.append(el("h3",{text:"PIN for this page"}));
  var pn=el("input",{type:"password",class:"txt",placeholder:S.pin?"New PIN":"Choose a PIN",inputmode:"numeric"});
  var pm=el("span",{class:"hint",style:"margin:0",text:S.pin?"A PIN is set. This stops casual changes only; it is not strong security.":"No PIN set."});
  var row=el("div",{class:"tools"},pn,el("button",{class:"btn",text:S.pin?"Change PIN":"Set PIN",onclick:function(){if(pn.value.length<3){pm.textContent="Use at least 3 digits.";return;}S.pin=pn.value;adminOpen=true;markDirty();render();}}));
  if(S.pin)row.append(el("button",{class:"btn ghost",text:"Remove PIN",onclick:function(){delete S.pin;markDirty();render();}}));
  row.append(pm);main.append(row);
}

var PS={m:1,text:"",items:null};
function parseAmt(s){if(!s)return NaN;s=String(s).toLowerCase().split(CUR().toLowerCase()).join("").replace(/mk|,|\s/g,"");var mult=1;if(/k$/.test(s)){mult=1000;s=s.slice(0,-1);}else if(/m$/.test(s)){mult=1000000;s=s.slice(0,-1);}var n=parseFloat(s);return isNaN(n)?NaN:Math.round(n*mult*100)/100;}
function parsePaste(text){
  var items=[],bad=[];
  var seatRe=SEATS.map(function(s){return{id:s.id,key:s.id.toLowerCase().replace(/\s+/g,"")};}).sort(function(a,b){return b.key.length-a.key.length;});
  function findSeat(low){for(var i=0;i<seatRe.length;i++){var words=seatRe[i].id.toLowerCase().split(/\s+/).map(function(w){return w.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");}).join("\\s*");var re=new RegExp("(^|[^a-z0-9])"+words+"(?![0-9])(?![a-z])","i");var mt=re.exec(low);if(mt)return{id:seatRe[i].id,rest:low.slice(0,mt.index+mt[1].length)+" "+low.slice(mt.index+mt[0].length)};}return null;}
  text.split(/\r?\n/).forEach(function(raw){
    var line=raw.trim();if(!line)return;
    line=line.replace(/^\[?\d{1,2}[\/\.-]\d{1,2}[\/\.-]\d{2,4},?\s*\d{1,2}:\d{2}(:\d{2})?\s*([ap]m)?\]?\s*[-–]?\s*/i,"");
    var cm=/^([^:]{1,40}):\s+(.*)$/.exec(line);if(cm&&findSeat(cm[2].toLowerCase()))line=cm[2];
    var low=line.toLowerCase().split(CUR().toLowerCase()+" ").join(" "),compact=low.replace(/\s+/g,"");
    var fs=findSeat(low),seat=fs?fs.id:null,rest=fs?fs.rest:low;
    var pairs=[],kre=/(seed|share|loan|repaid|repay|extra|late|charges?)\s*[:=\-]?\s*(?:mk\s*)?(\d[\d,\.]*\s*[km]?\b)?/gi,mm;
    while((mm=kre.exec(rest))){
      var k=mm[1].toLowerCase();k=k==="repay"?"repaid":k==="charge"?"charges":k;
      if(k==="late"){pairs.push({f:"late",v:1});continue;}
      var v=parseAmt(mm[2]);if(isNaN(v))continue;pairs.push({f:k,v:v});
    }
    if(!pairs.length){bad.push({raw:raw,why:"No amount and keyword found (seed, share, loan, repaid, late, extra, charges)."});return;}
    pairs.forEach(function(p){
      if(p.f==="charges"){items.push({raw:raw,f:"charges",v:p.v});return;}
      if(!seat){bad.push({raw:raw,why:"Could not tell which seat this is for. Use the seat name, such as John 1."});return;}
      items.push({raw:raw,seat:seat,f:p.f,v:p.v});
    });
  });
  var map={},out=[];
  items.forEach(function(it){var key=(it.seat||"")+"|"+it.f;if(map[key]!==undefined){if(it.f!=="late")out[map[key]].v+=it.v;}else{map[key]=out.length;out.push({seat:it.seat,f:it.f,v:it.v});}});
  return{items:out,bad:bad};
}
var FL={seed:"Seed",share:"Share",loan:"New loan",repaid:"Repaid",extra:"Extra interest",late:"Late (penalty)",charges:"Bank charges"};
function renderPaste(main){
  main.append(el("h2",{text:"Paste from WhatsApp"}));
  if(askAmounts(main))return;
  main.append(el("p",{class:"hint",text:"Copy the messages from the WhatsApp group, paste them below, choose the month and press Read. One entry per line, for example: Mary repaid 100000 / John 1 loan 500k / Grace late / Peter 2 share 40000 / charges 2500. Nothing is saved until you press Add to month."}));
  var sel=el("select",{class:"txt"});MON.forEach(function(n,i){var o=el("option",{value:String(i+1),text:n});if(i+1===PS.m)o.selected=true;sel.append(o);});
  sel.addEventListener("change",function(){PS.m=Number(sel.value);PS.items=null;render();});
  var ta=el("textarea",{class:"txt",rows:"9",placeholder:"Paste WhatsApp messages here",style:"width:100%;box-sizing:border-box;font-size:15px"});ta.value=PS.text;
  ta.addEventListener("input",function(){PS.text=ta.value;});
  main.append(el("div",{class:"tools"},el("label",{class:"inline"},"Month ",sel)));main.append(ta);
  main.append(el("div",{class:"tools"},el("button",{class:"btn",text:"Read",onclick:function(){PS.text=ta.value;PS.items=parsePaste(PS.text);render();}}),el("button",{class:"btn ghost",text:"Clear",onclick:function(){PS.text="";PS.items=null;render();}})));
  if(!PS.items)return;
  var R=PS.items;
  if(R.items.length){
    main.append(el("h3",{text:"Understood ("+R.items.length+")"}));
    var tb=el("table",{class:"grid ro"}),th=el("tr");["Seat","What","Amount","Currently"].forEach(function(h){th.append(el("th",{text:h}));});tb.append(el("thead",{},th));var bd=el("tbody");
    R.items.forEach(function(it){
      var cur="";if(it.f==="charges"){var c=(S.months[PS.m]||{}).charges;cur=c!==undefined?fmt(c):"";}else{var r=((S.months[PS.m]||{}).rows||{})[it.seat]||{};var key=it.f==="repaid"?"repay":it.f;if(r[key]!==undefined)cur=it.f==="late"?"ticked":fmt(r[key]);}
      bd.append(el("tr",{},el("td",{class:"seat",text:it.seat||"(whole group)"}),el("td",{text:FL[it.f]}),el("td",{class:"r",text:it.f==="late"?"tick":fmt(it.v)}),el("td",{class:"r"+(cur&&cur!=="ticked"&&Number(String(cur).replace(/,/g,""))!==it.v?" warn":""),text:cur?(cur+(cur!=="ticked"&&Number(String(cur).replace(/,/g,""))!==it.v?" (will be replaced)":"")):""})));
    });
    tb.append(bd);main.append(el("div",{class:"scroll"},tb));
    main.append(el("div",{class:"tools"},el("button",{class:"btn",text:"Add to "+MON[PS.m-1],onclick:function(){
      R.items.forEach(function(it){
        if(it.f==="charges"){monthObj(PS.m).charges=it.v;return;}
        var o=rowObj(PS.m,it.seat);
        if(it.f==="late")o.late=true;else if(it.f==="repaid")o.repay=it.v;else o[it.f]=it.v;
      });
      var n=R.items.length;PS.items=null;PS.text="";markDirty();location.hash="#month-"+PS.m;render();
    }})));
  }
  if(R.bad.length){
    main.append(el("h3",{text:"Not understood ("+R.bad.length+")"}));
    var ul=el("div",{class:"hint"});R.bad.forEach(function(b){ul.append(el("div",{text:b.raw+"  ->  "+b.why}));});main.append(ul);
  }
  if(!R.items.length&&!R.bad.length)main.append(el("p",{class:"hint",text:"Nothing to read. Paste some messages first."}));
}

/* ---------- Excel export ---------- */
var CRCT=(function(){var t=[],c,n,k;for(n=0;n<256;n++){c=n;for(k=0;k<8;k++)c=c&1?(0xEDB88320^(c>>>1)):(c>>>1);t[n]=c>>>0;}return t;})();
function crc32(u){var c=0xFFFFFFFF;for(var i=0;i<u.length;i++)c=CRCT[(c^u[i])&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0;}
function zipStore(files){
  var enc=new TextEncoder(),parts=[],cd=[],off=0;
  files.forEach(function(f){
    var name=enc.encode(f.name),data=enc.encode(f.text),crc=crc32(data);
    var h=new DataView(new ArrayBuffer(30));h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint16(8,0,true);h.setUint16(10,0,true);h.setUint16(12,33,true);h.setUint32(14,crc,true);h.setUint32(18,data.length,true);h.setUint32(22,data.length,true);h.setUint16(26,name.length,true);h.setUint16(28,0,true);
    parts.push(new Uint8Array(h.buffer),name,data);
    var c=new DataView(new ArrayBuffer(46));c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint16(10,0,true);c.setUint16(12,0,true);c.setUint16(14,33,true);c.setUint32(16,crc,true);c.setUint32(20,data.length,true);c.setUint32(24,data.length,true);c.setUint16(28,name.length,true);c.setUint32(42,off,true);
    cd.push(new Uint8Array(c.buffer),name);off+=30+name.length+data.length;
  });
  var cdLen=0;cd.forEach(function(x){cdLen+=x.length;});
  var e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cdLen,true);e.setUint32(16,off,true);
  return new Blob(parts.concat(cd,[new Uint8Array(e.buffer)]),{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
}
function xe(s){return String(s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});}
function colL(i){var s="";i++;while(i>0){var r=(i-1)%26;s=String.fromCharCode(65+r)+s;i=Math.floor((i-1)/26);}return s;}
function sheetXml(rows,widths){
  var x='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>';
  widths.forEach(function(w,i){x+='<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>';});
  x+='</cols><sheetData>';
  rows.forEach(function(r,ri){x+='<row r="'+(ri+1)+'">';r.forEach(function(c,ci){
    if(c===null||c===undefined||c==="")return;var ref=colL(ci)+(ri+1),st=0,v=c;
    if(typeof c==="object"){st=c.s;v=c.v;}
    if(typeof v==="number")x+='<c r="'+ref+'" s="'+(st||2)+'"><v>'+(Math.round(v*100)/100)+'</v></c>';
    else x+='<c r="'+ref+'" s="'+(st||0)+'" t="inlineStr"><is><t>'+xe(v)+'</t></is></c>';
  });x+='</row>';});
  return x+'</sheetData></worksheet>';
}

/* ---------- Reports and export ---------- */
var XS={kind:"months",from:1,to:12};
var KINDS=[["months","Months"],["loans","Loans"],["members","Members"],["year","Year-end"],["all","Everything"]];
function rangeLabel(f,t){return f===t?MON[f-1]:MON[f-1].slice(0,3)+" to "+MON[t-1].slice(0,3);}
function sumRow(rows,skip){var n=rows.length?rows[0].length:0,t=["Total"];for(var c=1;c<n;c++){if(skip&&skip.indexOf(c)>=0){t.push("");continue;}var s=0,any=false;rows.forEach(function(r){if(typeof r[c]==="number"){s+=r[c];any=true;}});t.push(any?s:"");}return t;}
function secMonth(C,m){
  var mc=C.months[m],head=["Seat"];if(m===1)head.push("Seed");
  head.push("Share","Owed from before","New loan","Rate %","Repaid","Balance after repaid","Late penalty","Extra interest","Final balance","Loan due");
  var rows=[];
  SEATS.forEach(function(s){var r=((S.months[m]||{}).rows||{})[s.id]||{},rate=r.rate===undefined?num(S.settings.rate):num(r.rate);
    var row=[s.id];if(m===1)row.push(num(r.seed));
    row.push(num(r.share),mc.bf[s.id]||0,num(r.loan),rate,num(r.repay),mc.cur[s.id]||0,mc.pens[s.id]||0,num(r.extra),mc.bal[s.id]||0,mc.dueM[s.id]===undefined?"":dueLabel(mc.dueM[s.id]));rows.push(row);});
  var ri=head.indexOf("Rate %");
  return{title:MON[m-1]+" "+YR(),sheet:MON[m-1],head:head,rows:rows,tot:sumRow(rows,[ri]),note:mc.charges?"Bank charges this month: "+CUR()+" "+fmt(mc.charges):""};
}
function secSummary(C,f,t){
  var rows=[];for(var m=f;m<=t;m++){var mc=C.months[m];if(!mc.t)continue;rows.push([MON[m-1],mc.collected,mc.loaned,mc.charges,mc.balance]);}
  if(!rows.length)return null;var tot=sumRow(rows,[4]);
  return{title:"Monthly summary, "+rangeLabel(f,t),sheet:"Summary",head:["Month","Total collected","Loans issued out","Bank charges","Left in account (running)"],rows:rows,tot:tot};
}
function secLoans(C,f,t){
  var out=[],rows=[];
  for(var m=f;m<=t;m++){var mo=S.months[m];if(!mo)continue;SEATS.forEach(function(s){var r=(mo.rows||{})[s.id];if(!r||!num(r.loan))return;var rate=r.rate===undefined?num(S.settings.rate):num(r.rate),i=num(r.loan)*rate/100;var tl=(C.seats[s.id].tr||[]).filter(function(x){return !x.pn&&x.mo===m;})[0];rows.push([MON[m-1].slice(0,3),s.id,num(r.loan),rate,i,num(r.loan)+i,tl?dueLabel(tl.dueM):"",!tl?"":(tl.rem<0.5?(tl.pd?"Paid (late)":"Paid"):(tl.pd?"Overdue, penalty added":"Open"))]);});}
  if(rows.length)out.push({title:"Loans issued, "+rangeLabel(f,t),sheet:"Loans issued",head:["Month","Seat","Loan","Rate %","Interest","Total due","Due","Status"],rows:rows,tot:["Total","",sumRow(rows)[2],"",sumRow(rows)[4],sumRow(rows)[5],"",""]});
  var ow=[],bal=C.months[t].bal;SEATS.forEach(function(s){var b=bal[s.id]||0;if(b>0.5)ow.push([s.id,b]);});
  if(ow.length)out.push({title:"Still owing at the end of "+MON[t-1],sheet:"Loans owing",head:["Seat","Owes"],rows:ow,tot:["Total",sumRow(ow)[1]]});
  return out;
}
function secMembers(C,f,t){
  var rows=[];
  MEMBERS.forEach(function(mm){var o={seed:0,share:0,loan:0,repay:0,extra:0,owes:0};
    SEATS.forEach(function(s){if(s.member!==mm[0])return;for(var m=f;m<=t;m++){var r=((S.months[m]||{}).rows||{})[s.id]||{};o.seed+=num(r.seed);o.share+=num(r.share);o.loan+=num(r.loan);o.repay+=num(r.repay);o.extra+=num(r.extra);}o.owes+=C.months[t].bal[s.id]||0;});
    rows.push([mm[0],mm[1],o.seed,o.share,o.loan,o.repay,o.extra,o.owes]);});
  return{title:"Members, "+rangeLabel(f,t),sheet:"Members",head:["Member","Seats","Seed","Shares","New loans","Repaid","Extra interest","Owes at end"],rows:rows,tot:sumRow(rows)};
}
function secYear(C){
  var rows=C.members.map(function(o){return[o.name,o.seats,o.seed,o.shares,o.inc,o.charges,o.take,o.owes,o.net];});
  return{title:"Year-end take-home (whole year)",sheet:"Year-end",head:["Member","Seats","Seed","Shares","Interest share","Charges (minus = refund)","Take-home","Still owes","Net if nothing more is paid"],rows:rows,tot:sumRow(rows)};
}
function buildReport(kind,f,t){
  var C=calc(),secs=[],s;
  if(kind==="months"||kind==="all"){s=secSummary(C,f,t);if(s)secs.push(s);for(var m=f;m<=t;m++)if(C.months[m].t)secs.push(secMonth(C,m));}
  if(kind==="loans"||kind==="all")secLoans(C,f,t).forEach(function(x){secs.push(x);});
  if(kind==="members"||kind==="all")secs.push(secMembers(C,f,t));
  if(kind==="year"||kind==="all")secs.push(secYear(C));
  if(!secs.length)secs.push({title:"Nothing to show",sheet:"Info",head:["Message"],rows:[["No entries for this period."]]});
  var kl=KINDS.filter(function(k){return k[0]===kind;})[0][1];
  return{title:"Bank Nkhonde, "+kl,sub:(kind==="year"?"Whole year "+YR():rangeLabel(f,t)+" "+YR())+"  |  Made "+new Date().toLocaleDateString(),secs:secs,file:"Bank-Nkhonde-"+kl.replace(/[^A-Za-z]/g,"")+"-"+(kind==="year"?YR():rangeLabel(f,t).replace(/ to /g,"-")+"-"+YR())};
}
function cellText(v,head){if(typeof v==="number")return(head==="Rate %"||head==="Seats")?String(v):fmt(v);return v===undefined||v===null?"":String(v);}
function reportHtml(R){
  var h="";R.secs.forEach(function(s){
    h+="<h3>"+xe(s.title)+"</h3><table class='rpt'><thead><tr>"+s.head.map(function(x){return"<th>"+xe(x)+"</th>";}).join("")+"</tr></thead><tbody>";
    s.rows.forEach(function(r){h+="<tr>"+r.map(function(v,i){return"<td"+(typeof v==="number"?" class='n'":"")+">"+xe(cellText(v,s.head[i]))+"</td>";}).join("")+"</tr>";});
    if(s.tot)h+="<tr class='tt'>"+s.tot.map(function(v,i){return"<td"+(typeof v==="number"?" class='n'":"")+">"+xe(cellText(v,s.head[i]))+"</td>";}).join("")+"</tr>";
    h+="</tbody></table>"+(s.note?"<p class='nt'>"+xe(s.note)+"</p>":"");});
  return h;
}
function ensureRptCss(){
  if(document.getElementById("rptcss"))return;var st=document.createElement("style");st.id="rptcss";
  st.textContent=".rpt{border-collapse:collapse;width:100%;font-size:13px;margin:4px 0 8px;background:var(--card,#fff)}.rpt th{background:#e2edf6;text-align:right;padding:6px 8px;border:1px solid #c6d5e2;color:#13222f}.rpt th:first-child{text-align:left}.rpt td{padding:5px 8px;border:1px solid #d6e1ea;color:#13222f}.rpt td.n{text-align:right;font-variant-numeric:tabular-nums}.rpt tr.tt td{font-weight:700;background:#eff5fa}.nt{color:#555;font-size:13px}#rptview{overflow-x:auto}@media print{body{background:#fff!important}#app{display:none!important}#printArea{display:block!important;color:#000}#printArea h1{font-size:20px;margin:0 0 2px}#printArea h3{font-size:14px;margin:14px 0 4px;break-after:avoid}#printArea .rpt{font-size:11px}#printArea tr{break-inside:avoid}}@media screen{#printArea{display:none}}@page{size:A4 landscape;margin:12mm}";
  document.head.append(st);
}
function dl(blob,name){var a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();}
function xlsxFromReport(R){
  var sheets=[],used={};
  R.secs.forEach(function(s){
    var nm=s.sheet.replace(/[\[\]\*\?\/\\:]/g,"").slice(0,31),k=1;while(used[nm.toLowerCase()]){k++;nm=nm.slice(0,28)+" "+k;}used[nm.toLowerCase()]=1;
    var rows=[s.head.map(function(t){return{s:1,v:t};})];
    s.rows.forEach(function(r){rows.push(r);});
    if(s.tot)rows.push(s.tot.map(function(v,i){return i===0||typeof v==="number"?{s:i===0?1:3,v:v}:"";}));
    if(s.note){rows.push([]);rows.push([s.note]);}
    var w=s.head.map(function(h,i){return i===0?18:16;});
    sheets.push({name:nm,x:sheetXml(rows,w)});
  });
  var ct='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>';
  var wb='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>';
  var rl='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
  var files=[];
  sheets.forEach(function(s,i){var n=i+1;ct+='<Override PartName="/xl/worksheets/sheet'+n+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';wb+='<sheet name="'+xe(s.name)+'" sheetId="'+n+'" r:id="rId'+n+'"/>';rl+='<Relationship Id="rId'+n+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+n+'.xml"/>';files.push({name:"xl/worksheets/sheet"+n+".xml",text:s.x});});
  var ns=sheets.length+1;rl+='<Relationship Id="rId'+ns+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  wb+='</sheets></workbook>';ct+='</Types>';
  var styles='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE2EDF6"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  var root='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  return zipStore([{name:"[Content_Types].xml",text:ct},{name:"_rels/.rels",text:root},{name:"xl/workbook.xml",text:wb},{name:"xl/_rels/workbook.xml.rels",text:rl},{name:"xl/styles.xml",text:styles}].concat(files));
}
function docxFromReport(R){
  function para(t,sz,b,after){return'<w:p><w:pPr><w:spacing w:before="0" w:after="'+(after||100)+'"/></w:pPr><w:r><w:rPr>'+(b?'<w:b/>':'')+'<w:sz w:val="'+sz+'"/></w:rPr><w:t xml:space="preserve">'+xe(t)+'</w:t></w:r></w:p>';}
  function cell(t,w,b,right,shade){return'<w:tc><w:tcPr><w:tcW w:w="'+w+'" w:type="dxa"/>'+(shade?'<w:shd w:val="clear" w:color="auto" w:fill="E2EDF6"/>':'')+'</w:tcPr><w:p><w:pPr><w:spacing w:before="20" w:after="20"/>'+(right?'<w:jc w:val="right"/>':'')+'</w:pPr><w:r><w:rPr>'+(b?'<w:b/>':'')+'<w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">'+xe(t)+'</w:t></w:r></w:p></w:tc>';}
  var body=para(R.title,36,true,60)+para(R.sub,20,false,200);
  R.secs.forEach(function(s){
    var n=s.head.length,w=Math.floor(14000/n),b0='<w:top w:val="single" w:sz="4" w:color="BBBBBB"/><w:left w:val="single" w:sz="4" w:color="BBBBBB"/><w:bottom w:val="single" w:sz="4" w:color="BBBBBB"/><w:right w:val="single" w:sz="4" w:color="BBBBBB"/><w:insideH w:val="single" w:sz="4" w:color="BBBBBB"/><w:insideV w:val="single" w:sz="4" w:color="BBBBBB"/>';
    body+=para(s.title,26,true,80)+'<w:tbl><w:tblPr><w:tblW w:w="'+(w*n)+'" w:type="dxa"/><w:tblBorders>'+b0+'</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>'+s.head.map(function(){return'<w:gridCol w:w="'+w+'"/>';}).join("")+'</w:tblGrid>';
    body+='<w:tr><w:trPr><w:tblHeader/></w:trPr>'+s.head.map(function(h,i){return cell(h,w,true,i>0,true);}).join("")+'</w:tr>';
    s.rows.forEach(function(r){body+='<w:tr><w:trPr><w:cantSplit/></w:trPr>'+r.map(function(v,i){return cell(cellText(v,s.head[i]),w,false,typeof v==="number");}).join("")+'</w:tr>';});
    if(s.tot)body+='<w:tr>'+s.tot.map(function(v,i){return cell(cellText(v,s.head[i]),w,true,typeof v==="number",true);}).join("")+'</w:tr>';
    body+='</w:tbl>'+para(s.note||"",18,false,160);
  });
  var doc='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+body+'<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="900" w:right="900" w:bottom="900" w:left="900" w:header="400" w:footer="400" w:gutter="0"/></w:sectPr></w:body></w:document>';
  var ct='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
  var root='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
  var b=zipStore([{name:"[Content_Types].xml",text:ct},{name:"_rels/.rels",text:root},{name:"word/document.xml",text:doc}]);
  return new Blob([b],{type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
}
function printPdf(R){
  ensureRptCss();var old=document.getElementById("printArea");if(old)old.remove();
  var a=document.createElement("div");a.id="printArea";a.innerHTML="<h1>"+xe(R.title)+"</h1><p>"+xe(R.sub)+"</p>"+reportHtml(R);document.body.append(a);
  window.addEventListener("afterprint",function(){var x=document.getElementById("printArea");if(x)x.remove();},{once:true});
  window.print();
}
function renderExport(main){
  ensureRptCss();
  if(XS.to<XS.from)XS.to=XS.from;
  main.append(el("h2",{text:"Export reports"}));
  main.append(el("p",{class:"hint",text:"Choose what to export and which months. Then download it as Excel or Word, or press PDF and choose 'Save as PDF' in the print window."}));
  var ks=el("select",{class:"txt"});KINDS.forEach(function(k){var o=el("option",{value:k[0],text:k[1]});if(k[0]===XS.kind)o.selected=true;ks.append(o);});
  ks.addEventListener("change",function(){XS.kind=ks.value;render();});
  var fs=el("select",{class:"txt"}),ts=el("select",{class:"txt"});
  MON.forEach(function(n,i){var o=el("option",{value:String(i+1),text:n});if(i+1===XS.from)o.selected=true;fs.append(o);var o2=el("option",{value:String(i+1),text:n});if(i+1===XS.to)o2.selected=true;ts.append(o2);});
  fs.addEventListener("change",function(){XS.from=Number(fs.value);if(XS.to<XS.from)XS.to=XS.from;render();});
  ts.addEventListener("change",function(){XS.to=Number(ts.value);if(XS.to<XS.from)XS.from=XS.to;render();});
  main.append(el("div",{class:"tools"},el("label",{class:"inline"},"Report ",ks),el("label",{class:"inline"},"From ",fs),el("label",{class:"inline"},"To ",ts)));
  if(XS.kind==="year")main.append(el("p",{class:"hint",text:"Year-end always covers the whole year, so the month range is not used."}));
  var R=buildReport(XS.kind,XS.from,XS.to);
  main.append(el("div",{class:"tools"},
    el("button",{class:"btn",text:"Excel",onclick:function(){try{dl(xlsxFromReport(R),R.file+".xlsx");}catch(e){alert("Could not make the Excel file: "+e.message);}}}),
    el("button",{class:"btn",text:"Word",onclick:function(){try{dl(docxFromReport(R),R.file+".docx");}catch(e){alert("Could not make the Word file: "+e.message);}}}),
    el("button",{class:"btn",text:"PDF",onclick:function(){printPdf(R);}})));
  main.append(el("h3",{text:"Preview"}));
  var pv=el("div",{id:"rptview"});pv.innerHTML=reportHtml(R);main.append(pv);
}
function renderYear(main){
  var C=calc();
  main.append(el("h2",{text:"Year-end take-home"}));
  var any=SEATS.some(function(s){return C.seats[s.id].lent>0||C.seats[s.id].seed>0;});
  main.append(el("div",{class:"cards"},
    el("div",{class:"card"},el("div",{class:"lab",text:"Seed money"}),el("div",{class:"val",text:CUR()+" "+fmt(C.seedT)})),
    el("div",{class:"card"},el("div",{class:"lab",text:"Monthly shares"}),el("div",{class:"val",text:CUR()+" "+fmt(C.baseT)})),
    el("div",{class:"card"},el("div",{class:"lab",text:"Interest and penalties earned"}),el("div",{class:"val",text:CUR()+" "+fmt(C.income)})),
    el("div",{class:"card"},el("div",{class:"lab",text:"Each seat's share of interest"}),el("div",{class:"val",text:CUR()+" "+fmt(C.per)}))));
  main.append(el("p",{class:"hint",text:"Take-home assumes every loan is paid back in full. Each seat gets its seed and shares back, plus an equal part of all interest and penalties. 'Still owes' and 'Net if nothing more is paid' show what happens if some loans stay unpaid."}));
  var tb=el("table",{class:"grid ro"}),th=el("tr");["Member","Seats","Seed","Shares","Interest share","Charges (minus = refund)","Take-home","Still owes","Net if nothing more is paid"].forEach(function(h){th.append(el("th",{text:h}));});
  tb.append(el("thead",{},th));var bd=el("tbody"),T={seed:0,shares:0,inc:0,charges:0,take:0,owes:0,net:0,seats:0};
  C.members.forEach(function(o){["seed","shares","inc","charges","take","owes","net","seats"].forEach(function(k){T[k]+=o[k];});
    bd.append(el("tr",{},el("td",{class:"seat",text:o.name}),el("td",{class:"r",text:String(o.seats)}),el("td",{class:"r",text:fmt(o.seed)}),el("td",{class:"r",text:fmt(o.shares)}),el("td",{class:"r",text:fmt(o.inc)}),el("td",{class:"r",text:o.charges?fmt(o.charges):""}),el("td",{class:"r strong",text:fmt(o.take)}),el("td",{class:"r"+(o.owes>0.5?" warn":""),text:o.owes>0.5?fmt(o.owes):""}),el("td",{class:"r",text:fmt(o.net)})));});
  tb.append(bd);tb.append(el("tfoot",{},el("tr",{class:"tot"},el("td",{text:"Total"}),el("td",{class:"r",text:String(T.seats)}),el("td",{class:"r",text:fmt(T.seed)}),el("td",{class:"r",text:fmt(T.shares)}),el("td",{class:"r",text:fmt(T.inc)}),el("td",{class:"r",text:T.charges?fmt(T.charges):""}),el("td",{class:"r",text:fmt(T.take)}),el("td",{class:"r",text:T.owes>0.5?fmt(T.owes):""}),el("td",{class:"r",text:fmt(T.net)}))));
  main.append(el("div",{class:"scroll"},tb));
  main.append(el("p",{class:"hint",text:"Seed, monthly share, interest and penalty amounts are set once on the Admin tab."}));
}


window.NK_RELOAD=function(){S=JSON.parse(JSON.stringify(DEFAULT_STATE));loadSaved();ensureMembers();route();}; // newer records arrived
if(window.NK)NK.onwaiting=function(){if(view==="home")render();};
if(window.NK)NK.onstatus=function(){var b=document.getElementById("savebar");if(b)updateSaveBar(b);};
route();
})();
