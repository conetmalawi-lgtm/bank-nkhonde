/* Screens before and around the app: welcome, sign up, log in, password reset, join or start a group,
   and the group window. The app (app.js) is only loaded after login. Passwords are never saved.
   All online work is in cloud.js. */
(function(){
var OLD="sharpminds_nkhonde_2026",NAME="Bank Nkhonde App",get=NK.get,put=NK.put,del=NK.del;
var root=document.getElementById("app"),bar=document.getElementById("account");
function el(tag,p){var e=document.createElement(tag);p=p||{};Object.keys(p).forEach(function(k){
  if(k==="text")e.textContent=p[k];else if(k.indexOf("on")===0)e.addEventListener(k.slice(2),p[k]);else e.setAttribute(k,p[k]);});
  for(var i=2;i<arguments.length;i++)if(arguments[i])e.append(arguments[i]);return e;}

/* ---------- screens ---------- */
function screen(){
  root.textContent="";bar.textContent="";
  var card=el("div",{"class":"authcard"});
  for(var i=0;i<arguments.length;i++)if(arguments[i])card.append(arguments[i]);
  root.append(el("div",{"class":"auth"},
    el("div",{"class":"authtop"},el("img",{src:"icons/icon-192.png",alt:"",width:"84",height:"84"}),el("h1",{text:NAME}),el("p",{"class":"sub",text:"Savings and loans records for your group"})),card,
    el("p",{"class":"dev"},"Developed by ",el("strong",{text:"Computer and Networking Solution"}),", Malawi")));
  window.scrollTo(0,0);
}
function link(t,f){return el("button",{type:"button","class":"linkbtn",text:t,onclick:f});}
function field(label,type,auto,id){
  var i=el("input",{type:type,id:id,"class":"txt",autocomplete:auto,required:"",maxlength:type==="email"?"120":"100"});
  if(type==="email")i.setAttribute("autocapitalize","none");
  var wrap=el("div",{"class":"fld"},el("label",{"for":id,text:label}),i);
  if(type==="password"){
    var b=el("button",{type:"button","class":"linkbtn show",text:"Show","aria-label":"Show "+label.toLowerCase()});
    b.addEventListener("click",function(){var s=i.type==="password";i.type=s?"text":"password";b.textContent=s?"Hide":"Show";b.setAttribute("aria-label",(s?"Hide ":"Show ")+label.toLowerCase());});
    wrap.append(b);
  }
  return{wrap:wrap,input:i};
}
function form(fields,button,busy,run,note){
  var m=el("p",{"class":"authmsg"+(note?" ok":""),role:"status",text:note||""}),b=el("button",{type:"submit","class":"btn",text:button});
  var f=el("form",{novalidate:""});fields.forEach(function(x){f.append(x.wrap);});f.append(m,b);
  function say(t,ok){m.textContent=t;m.className="authmsg"+(ok?" ok":"");}
  f.addEventListener("submit",function(e){
    e.preventDefault();if(b.disabled)return;say("");
    var p;try{p=run(say);}catch(x){say(x.message);return;}
    b.disabled=true;b.textContent=busy;
    p.catch(function(x){say(x.message);}).then(function(){b.disabled=false;b.textContent=button;});
  });
  return f;
}
function email(x){var v=x.input.value.trim();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)){x.input.focus();throw new Error("Type a full email address, such as name@gmail.com.");}return v;}

function welcome(){
  if(!NK.ready){screen(el("h2",{text:"Welcome"}),
    el("p",{"class":"authmsg",text:"Online accounts are not connected yet. The app owner needs to fill in config.js."}),
    el("button",{"class":"btn",text:"Continue without an account",onclick:function(){load(OLD);}}));return;}
  screen(el("h2",{text:"Welcome"}),el("p",{text:"Track shares, loans and year-end payouts, even with no internet."}),
    el("button",{"class":"btn",text:"Sign up",onclick:signup}),
    el("button",{"class":"btn ghost",text:"Log in",onclick:function(){login();}}),
    el("p",{"class":"small",text:"New here? Sign up first, then log in."}));
}
function signup(){
  var n=field("Full name","text","name","su-name"),e=field("Email","email","email","su-email"),p=field("Password","password","new-password","su-pass"),q=field("Confirm password","password","new-password","su-pass2");
  screen(el("h2",{text:"Create your account"}),form([n,e,p,q],"Sign up","Creating account...",function(){
    var name=n.input.value.trim();if(!name){n.input.focus();throw new Error("Type your name.");}
    var em=email(e);
    if(p.input.value.length<8){p.input.focus();throw new Error("Use at least 8 characters for the password.");}
    if(p.input.value!==q.input.value){q.input.focus();throw new Error("The two passwords are not the same.");}
    return NK.auth("signUp",{email:em,password:p.input.value,returnSecureToken:true}).then(function(r){
      return NK.auth("update",{idToken:r.idToken,displayName:name,returnSecureToken:false}).catch(function(){});
    }).then(function(){login(em,"Account created. Now log in.");});
  }),el("p",{"class":"small"},"Already have an account? ",link("Log in",function(){login();})),link("Back",welcome));
  n.input.focus();
}
function login(em,note){
  var e=field("Email","email","username","li-email"),p=field("Password","password","current-password","li-pass");
  screen(el("h2",{text:"Log in"}),form([e,p],"Log in","Logging in...",function(){
    var v=email(e);if(!p.input.value){p.input.focus();throw new Error("Type your password.");}
    return NK.login(v,p.input.value).then(enter);
  },note),link("Forgot password?",function(){reset(e.input.value.trim());}),el("p",{"class":"small"},"New here? ",link("Sign up",signup)),link("Back",welcome));
  e.input.focus();
}
function reset(em){
  var e=field("Email","email","username","rs-email");
  screen(el("h2",{text:"Reset your password"}),el("p",{text:"We will email you a link to choose a new password."}),form([e],"Send link","Sending...",function(say){
    var v=email(e),done=function(){say("If that email has an account, a link is on its way. Check your spam folder too.",true);};
    return NK.auth("sendOobCode",{requestType:"PASSWORD_RESET",email:v}).then(done,function(x){if(x.code==="EMAIL_NOT_FOUND")done();else throw x;});
  }),link("Back to log in",function(){login(e.input.value.trim());}));
  e.input.focus();
}

/* ---------- after login ---------- */
function out(){return link("Log out",logout);}
function logout(){
  function done(){NK.logout();location.replace(location.pathname);}
  if(!NK.dirty()){done();return;}
  NK.sync().then(function(){
    if(!NK.dirty()||confirm("Your latest changes are not online yet because there is no connection. They stay on this phone and go online when you log in here again.\n\nLog out anyway?"))done();});
}
function enter(){
  if(NK.known()){open();return Promise.resolve();}
  screen(el("p",{role:"status",text:"Getting your records..."}));
  return NK.find().then(route,function(e){
    if(e.code==="LOGIN"){NK.logout();login("","Please log in again.");return;}
    screen(el("h2",{text:"Could not get your records"}),el("p",{"class":"authmsg",text:e.message}),el("button",{"class":"btn",text:"Try again",onclick:enter}),out());});
}
function route(r){
  if(r==="owner"||r==="member")open();
  else if(r==="pending")screen(el("h2",{text:"Waiting for approval"}),el("p",{text:"Your request was sent. When your group admin approves it, the records will open here."}),
    el("button",{"class":"btn",text:"Check again",onclick:enter}),link("Cancel request",function(){NK.leave().then(function(){choose();},function(e){alert(e.message);});}),out());
  else choose(r==="removed"?"You are not in that group any more, or your request was declined.":"");
}
function choose(note){
  screen(el("h2",{text:"Hello, "+NK.s.name}),note?el("p",{"class":"authmsg",text:note}):null,el("p",{text:"Is your group already using the app?"}),
    el("button",{"class":"btn",text:"Join my group",onclick:joinScreen}),el("button",{"class":"btn ghost",text:"Start a new group",onclick:newScreen}),
    el("p",{"class":"small",text:"Only the group's record keeper should start a new group."}),out());
}
function joinScreen(){
  var c=field("Group code","text","off","jn-code");c.input.setAttribute("autocapitalize","characters");
  screen(el("h2",{text:"Join your group"}),el("p",{text:"Ask your group admin for the 8-character code."}),form([c],"Ask to join","Sending...",function(){return NK.join(c.input.value).then(route);}),link("Back",function(){choose();}));
  c.input.focus();
}
function newScreen(){
  var n=field("Group name","text","off","nw-name");n.input.setAttribute("maxlength","60");
  function pick(label,id,list){var s=el("select",{id:id,"class":"txt"});s.append(el("option",{value:"",text:"Choose"}));list.forEach(function(x){s.append(el("option",{value:x[0],text:x[1]}));});return{wrap:el("div",{"class":"fld"},el("label",{"for":id,text:label}),s),input:s};}
  var d=new Date(),ty=d.getFullYear(),y=pick("Year","nw-year",[ty-1,ty,ty+1].map(function(v){return[String(v),String(v)];}));
  var cu=pick("Currency","nw-cur",[["MK","Malawi kwacha (MK)"],["ZMW","Zambian kwacha (ZMW)"],["TZS","Tanzanian shilling (TZS)"],["KES","Kenyan shilling (KES)"],["UGX","Ugandan shilling (UGX)"],["RWF","Rwandan franc (RWF)"],["MZN","Mozambican metical (MZN)"],["ZAR","South African rand (ZAR)"],["BWP","Botswana pula (BWP)"],["NGN","Nigerian naira (NGN)"],["GHS","Ghanaian cedi (GHS)"],["USD","US dollar (USD)"]]);
  screen(el("h2",{text:"Start a new group"}),el("p",{text:"You will be the admin: only you can change the records and approve members. After this, type your seed, share and interest on the Admin tab."}),form([n,y,cu],"Create group","Creating...",function(){
    var v=n.input.value.trim();if(!v){n.input.focus();throw new Error("Type the group's name.");}
    if(!y.input.value){y.input.focus();throw new Error("Choose the year.");}
    if(!cu.input.value){cu.input.focus();throw new Error("Choose the currency.");}
    var old=get(OLD),use=old&&confirm("This phone already has group records.\n\nPut them in "+v+"? They keep their own year.\n\nPress Cancel to start empty.");
    if(use){try{NK.put(NK.recKey(),JSON.stringify({pin:JSON.parse(old).pin,months:{}}));}catch(e){}}
    var data=JSON.stringify({v:2,months:{},year:Number(y.input.value),cur:cu.input.value});
    if(use){data=old;try{var o=JSON.parse(old);o.year=o.year||2026;o.cur=cu.input.value;data=JSON.stringify(o);}catch(e){}}
    return NK.create(v,data).then(function(r){if(use)del(OLD);route(r);});
  }),link("Back",function(){choose();}));
  n.input.focus();
}

/* ---------- the group window ---------- */
var gbtn;
function count(){if(NK.s&&NK.s.role==="owner")NK.members().then(function(l){var p=l.filter(function(m){return m.status==="pending";}).length;document.body.classList.toggle("waiting",p>0);var ch=NK.waiting!==p;NK.waiting=p;if(ch&&NK.onwaiting)NK.onwaiting();if(gbtn)gbtn.textContent=p?"Group ("+p+" waiting)":"Group";},function(){});}
function groupWindow(){
  var d=el("dialog",{"class":"grp"}),body=el("div",{"class":"authcard"}),msg=el("p",{"class":"authmsg",role:"status"});
  function close(){d.close();}
  d.addEventListener("close",function(){d.remove();count();});d.append(body);document.body.append(d);d.showModal();
  function act(p){msg.textContent="";p.then(draw,function(e){msg.textContent=e.message;});}
  function person(m){
    var row=el("div",{"class":"person"},el("div",{},el("strong",{text:m.name||"No name"}),el("div",{"class":"mail",text:m.email})));
    if(m.status==="pending")row.append(el("button",{"class":"btn",text:"Approve",onclick:function(){act(NK.approve(m.id));}}),el("button",{"class":"btn ghost",text:"Decline",onclick:function(){act(NK.remove(m.id));}}));
    else row.append(el("button",{"class":"btn ghost",text:"Remove",onclick:function(){if(confirm("Remove "+m.name+"? They will no longer see the records."))act(NK.remove(m.id));}}));
    return row;
  }
  function draw(){
    body.textContent="";body.append(el("h2",{text:NK.s.group||"Group"}));
    if(NK.s.role!=="owner"){
      body.append(el("p",{text:"You can see the records. Only the group admin can change them."}),msg,el("button",{"class":"btn ghost",text:"Leave this group",onclick:function(){if(confirm("Leave this group? You will need approval to join again."))NK.leave().then(function(){location.replace(location.pathname);},function(e){msg.textContent=e.message;});}}),el("button",{"class":"btn",text:"Close",onclick:close}));return;}
    var url=location.origin+location.pathname,text="Join "+NK.s.group+" on the Bank Nkhonde App: "+url+" Sign up, log in, choose Join my group and type this code: "+NK.s.gid;
    body.append(el("p",{text:"Members join with this code:"}),el("div",{"class":"code",text:NK.s.gid}),
      el("a",{"class":"btn",href:"https://wa.me/?text="+encodeURIComponent(text),target:"_blank",rel:"noopener",text:"Share on WhatsApp"}),
      el("p",{"class":"mail",text:"Approve only people you know. Check with them that the request is theirs. Approved members see the whole group's records."}),msg);
    var list=el("div",{},el("p",{text:"Loading members..."}));body.append(list,el("button",{"class":"btn ghost",text:"Close",onclick:close}));
    NK.members().then(function(l){list.textContent="";
      [["pending","Waiting for approval"],["approved","Members who can view"]].forEach(function(k){var x=l.filter(function(m){return m.status===k[0];});if(x.length){list.append(el("h3",{text:k[1]+" ("+x.length+")"}));x.forEach(function(m){list.append(person(m));});}});
      if(!l.length)list.append(el("p",{text:"Nobody has asked to join yet."}));
    },function(e){list.textContent="";msg.textContent=e.message;});
  }
  draw();
}

/* ---------- open the app ---------- */
function load(k){window.NK_KEY=k;root.textContent="";var c=document.createElement("script");c.src="app.js";document.body.append(c);}
function open(){
  NK.opened=true;NK.openGroup=groupWindow;window.NK_READONLY=NK.s.role!=="owner";
  gbtn=el("button",{"class":"linkbtn",text:"Group",onclick:groupWindow});
  bar.textContent="";bar.append(el("span",{"class":"who",text:NK.s.name}),gbtn,el("button",{"class":"linkbtn",text:"Log out",onclick:logout}));
  NK.onlogin=function(){alert("Please log in again to update your records.");NK.logout();location.replace(location.pathname);};
  NK.ongone=function(){location.replace(location.pathname);};
  load(NK.recKey());NK.sync().then(count);
}
if(NK.ready&&NK.s)enter();else welcome();
})();
