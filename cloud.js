/* Online side of the app: login, the group's records, and keeping phones in step.
   Talks to Firebase Authentication and Cloud Firestore over their web APIs, with no libraries.
     users/{uid}              which group this person belongs to
     groups/{code}            owner, name, data (the whole record S as JSON text)
     groups/{code}/members/{uid}   name, email, status (pending or approved)
   Every phone keeps its own copy, so the app opens and works with no internet. */
window.NK=(function(){
var C=window.NK_CONFIG||{},key=(C.apiKey||"").trim(),proj=(C.projectId||"").trim();
var ID="https://identitytoolkit.googleapis.com/v1/accounts:",TK="https://securetoken.googleapis.com/v1/token?key=";
var ROOT="projects/"+proj+"/databases/(default)/documents",FS="https://firestore.googleapis.com/v1/";
var SESSION="nk_session",tok=null,tokEnd=0;
function get(k){try{return localStorage.getItem(k);}catch(e){return null;}}
function put(k,v){try{localStorage.setItem(k,v);return true;}catch(e){return false;}}
function del(k){try{localStorage.removeItem(k);}catch(e){}}
function read(k){try{return JSON.parse(get(k)||"null");}catch(e){return null;}}

var N={ready:!!(key&&proj),s:read(SESSION),get:get,put:put,del:del,onstatus:null,ongone:null,onlogin:null};
if(N.s&&(!N.s.uid||!N.s.rt))N.s=null;
function save(){put(SESSION,JSON.stringify(N.s));}
N.save=save;
N.recKey=function(){return"nk_records_"+N.s.uid;};
function metaKey(){return"nk_sync_"+N.s.uid;}

var MSG={EMAIL_EXISTS:"This email already has an account. Please log in instead.",
  INVALID_EMAIL:"That email address does not look right.",
  INVALID_LOGIN_CREDENTIALS:"The email or password is wrong. If you are new, sign up first.",
  USER_DISABLED:"This account has been switched off.",
  WEAK_PASSWORD:"Choose a longer password, at least 8 characters.",
  PASSWORD_DOES_NOT_MEET_REQUIREMENTS:"Choose a stronger password.",
  TOO_MANY_ATTEMPTS_TRY_LATER:"Too many tries. Wait a few minutes and try again.",
  OPERATION_NOT_ALLOWED:"Sign-up is not switched on yet. In Firebase, turn on Email/Password.",
  OFFLINE:"No internet connection. Connect and try again."};
MSG.EMAIL_NOT_FOUND=MSG.INVALID_PASSWORD=MSG.INVALID_LOGIN_CREDENTIALS;MSG.CONFIGURATION_NOT_FOUND=MSG.OPERATION_NOT_ALLOWED;
function fail(code,text,status){var e=new Error(text||MSG[code]||"Something went wrong. Please try again.");e.code=code;e.status=status;return e;}
function send(url,opt){
  var ab=window.AbortController?new AbortController():null,t=setTimeout(function(){if(ab)ab.abort();},20000);if(ab)opt.signal=ab.signal;
  return fetch(url,opt).then(function(r){return r.text().then(function(x){var j={};try{j=JSON.parse(x);}catch(e){}return{r:r,j:j};});})
    .then(function(o){clearTimeout(t);return o;},function(){clearTimeout(t);throw fail("OFFLINE");});
}
N.auth=function(what,body){
  return send(ID+what+"?key="+encodeURIComponent(key),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}).then(function(o){
    if(o.r.ok)return o.j;var c=String((o.j.error||{}).message||""),code=c.split(/[ :]/)[0];
    throw fail(code,/api key/i.test(c)?"The apiKey in config.js is not correct.":null);});
};
N.login=function(email,pw){return N.auth("signInWithPassword",{email:email,password:pw,returnSecureToken:true}).then(function(r){
  tok=r.idToken;tokEnd=Date.now()+(Number(r.expiresIn)||3600)*1000;
  function done(n){N.s={uid:r.localId,email:r.email,name:n||r.email,rt:r.refreshToken};save();}
  if(r.displayName)return done(r.displayName);
  return N.auth("lookup",{idToken:r.idToken}).then(function(l){done(((l.users||[])[0]||{}).displayName);},function(){done("");});});};
function token(){
  if(tok&&Date.now()<tokEnd-60000)return Promise.resolve(tok);
  return send(TK+encodeURIComponent(key),{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:"grant_type=refresh_token&refresh_token="+encodeURIComponent(N.s.rt)}).then(function(o){
    if(!o.r.ok){if(/TOKEN_EXPIRED|USER_DISABLED|USER_NOT_FOUND|INVALID_REFRESH_TOKEN/.test(String((o.j.error||{}).message)))throw fail("LOGIN","Please log in again.");throw fail("BUSY");}
    tok=o.j.id_token;tokEnd=Date.now()+(Number(o.j.expires_in)||3600)*1000;N.s.rt=o.j.refresh_token||N.s.rt;save();return tok;});
}
function db(method,path,body){return token().then(function(t){
  return send(FS+ROOT+path,{method:method,headers:{"Authorization":"Bearer "+t,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});}).then(function(o){
    if(o.r.ok)return o.j;var c=(o.j.error||{}).status||"",m=String((o.j.error||{}).message||"");
    if(o.r.status===404&&/database/i.test(m))throw fail("SETUP","The online database is not set up yet. In Firebase, create the Firestore database.",404);
    if(o.r.status===429)throw fail("BUSY","The free daily limit has been reached. Your records are safe on this phone and will be sent later.",429);
    throw fail(c,null,o.r.status);});}
function enc(o){var f={};Object.keys(o).forEach(function(k){f[k]={stringValue:String(o[k])};});return{fields:f};}
function dec(d){var o={};Object.keys(d.fields||{}).forEach(function(k){o[k]=d.fields[k].stringValue;});return o;}
function orNull(p,codes){return p.catch(function(e){if(codes.indexOf(e.status)>=0)return null;throw e;});}
function write(path,o,pre){var w={update:{name:ROOT+path,fields:enc(o).fields}};if(pre)w.currentDocument=pre;return w;}
function commit(w){return db("POST",":commit",{writes:w});}

/* ---------- groups ---------- */
// Works out where this person stands: owner, member, pending, removed or none
N.find=function(){
  return orNull(db("GET","/users/"+N.s.uid),[404]).catch(function(e){if(e.status===403)throw fail("SETUP","The access rules are not in place yet. In Firebase, publish the rules from firestore.rules.",403);throw e;}).then(function(u){
    var gid=u&&dec(u).gid;if(!gid)return"none";N.s.gid=gid;
    return orNull(db("GET","/groups/"+gid),[403,404]).then(function(g){
      if(g){var o=dec(g);N.s.group=o.name;N.s.role=o.owner===N.s.uid?"owner":"member";save();apply(g);return N.s.role;}
      return orNull(db("GET","/groups/"+gid+"/members/"+N.s.uid),[403,404]).then(function(m){if(m&&dec(m).status==="pending"){save();return"pending";}forget();return"removed";});
    });});
};
N.create=function(name,data){
  var A="ABCDEFGHJKMNPQRSTUVWXYZ23456789",r=crypto.getRandomValues(new Uint32Array(8)),g="";for(var i=0;i<8;i++)g+=A[r[i]%A.length];
  return commit([write("/groups/"+g,{owner:N.s.uid,name:name,data:data?clean(data):""},{exists:false}),write("/users/"+N.s.uid,{gid:g})]).catch(function(e){
    if(e.status===403)throw fail("SETUP","The access rules are not in place yet. In Firebase, publish the rules from firestore.rules.",403);throw e;}).then(N.find);
};
N.join=function(code){
  code=code.toUpperCase().replace(/[^A-Z0-9]/g,"");if(code.length!==8)return Promise.reject(fail("CODE","The group code has 8 letters and numbers. Check it with your admin."));
  var mp="/groups/"+code+"/members/"+N.s.uid,u=write("/users/"+N.s.uid,{gid:code});
  return orNull(db("GET",mp),[403,404]).then(function(m){return commit(m?[u]:[write(mp,{name:N.s.name,email:N.s.email,status:"pending"},{exists:false}),u]);})
    .catch(function(e){if(e.status===403)throw fail("CODE","No group has that code. Check it with your admin.");throw e;}).then(N.find);
};
N.leave=function(){return commit([{"delete":ROOT+"/groups/"+N.s.gid+"/members/"+N.s.uid},{"delete":ROOT+"/users/"+N.s.uid}]).then(forget);};
N.members=function(){return db("GET","/groups/"+N.s.gid+"/members?pageSize=300").then(function(r){return(r.documents||[]).map(function(d){var o=dec(d);o.id=d.name.split("/").pop();return o;});});};
N.approve=function(id){return db("PATCH","/groups/"+N.s.gid+"/members/"+id+"?updateMask.fieldPaths=status&currentDocument.exists=true",enc({status:"approved"}));};
N.remove=function(id){return db("DELETE","/groups/"+N.s.gid+"/members/"+id);};

/* ---------- keeping phones in step ---------- */
var edits=0,timer=null,busy=null,again=false;
function meta(){return read(metaKey())||{};}
function setMeta(m){put(metaKey(),JSON.stringify(m));}
function clean(t){try{var o=JSON.parse(t);delete o.pin;return JSON.stringify(o);}catch(e){return t;}} // the Admin PIN stays on the phone
function status(t,warn){N.text=t;N.warn=!!warn;if(N.onstatus)N.onstatus();}
function apply(doc){
  var d=dec(doc).data;
  if(d){try{var o=JSON.parse(d),mine=read(N.recKey());if(!o.months)throw 0;if(mine&&mine.pin&&N.s.role==="owner")o.pin=mine.pin;put(N.recKey(),JSON.stringify(o));}catch(e){throw fail("DATA","The online copy could not be read.");}}
  setMeta({base:doc.updateTime,dirty:false});
}
function forget(){del("nk_conflict_"+N.s.uid);del(N.recKey());del(metaKey());delete N.s.gid;delete N.s.role;delete N.s.group;save();}
function download(text){put("nk_conflict_"+N.s.uid,text);var a=document.createElement("a");a.href=URL.createObjectURL(new Blob([text],{type:"application/json"}));a.download="bank-nkhonde-other-copy-"+new Date().toISOString().slice(0,10)+".json";document.body.append(a);a.click();a.remove();}
function now(){return new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});}
function push(){
  var n=edits,m=meta(),text=clean(get(N.recKey())||"");
  return db("PATCH","/groups/"+N.s.gid+"?updateMask.fieldPaths=data&mask.fieldPaths=name&currentDocument.updateTime="+encodeURIComponent(m.base),enc({data:text})).then(function(d){
    setMeta({base:d.updateTime,dirty:edits!==n});if(edits!==n)again=true;},function(e){
    if(e.code!=="FAILED_PRECONDITION"&&e.code!=="ABORTED")throw e;
    return db("GET","/groups/"+N.s.gid).then(function(d){
      var theirs=dec(d).data||"",mine=clean(get(N.recKey())||"");
      if(theirs===mine||theirs===text){setMeta({base:d.updateTime,dirty:theirs!==mine});again=again||theirs!==mine;return;}
      if(confirm("These records were also changed on another phone.\n\nPress OK to keep the records on THIS phone.\nPress Cancel to use the records from the OTHER phone.\n\nThe copy you do not keep is downloaded as a backup file.")){
        if(theirs)download(theirs);setMeta({base:d.updateTime,dirty:true});again=true;
      }else{download(mine);apply(d);if(window.NK_RELOAD)window.NK_RELOAD();}
    });});
}
function pull(){
  return db("GET","/groups/"+N.s.gid+"?mask.fieldPaths=name").then(function(h){
    N.s.group=dec(h).name;save();if(h.updateTime===meta().base)return;
    return db("GET","/groups/"+N.s.gid).then(function(d){if(meta().dirty){again=true;return;}apply(d);if(window.NK_RELOAD)window.NK_RELOAD();});});
}
N.sync=function(){
  if(!N.s||!N.s.gid||!N.s.role)return Promise.resolve();
  if(busy){again=true;return busy;}
  clearTimeout(timer);again=false;
  var up=N.s.role==="owner"&&meta().dirty;status(up?"Sending to your online copy...":"Checking for newer records...");
  busy=(up?push():pull()).then(function(){status(N.s.role==="owner"?"Saved online at "+now()+".":"Up to date at "+now()+". Only the admin can change records.");},function(e){
    if(e.code==="LOGIN"){status("Please log in again.",true);if(N.onlogin)N.onlogin();return;}
    if(e.status===403||e.status===404){if(N.s.role==="member"){forget();if(N.ongone)N.ongone();return;}status("Saved on this phone, but not online. Check the Firebase setup.",true);return;}
    status(e.code==="OFFLINE"?(N.s.role==="owner"?(meta().dirty?"No internet. Saved on this phone, and will go online later.":"No internet. Showing the copy on this phone."):"No internet. Showing the last copy."):"Saved on this phone. "+e.message,true);
  }).then(function(){busy=null;if(again){again=false;return N.sync();}});
  return busy;
};
N.dirty=function(){return!!(N.s&&meta().dirty);};
N.known=function(){return!!(N.s&&N.s.gid&&N.s.role&&meta().base);};
window.NK_CHANGED=function(){if(!N.s||!N.s.role)return;edits++;var m=meta();m.dirty=true;setMeta(m);N.text="Saving...";N.warn=false;clearTimeout(timer);timer=setTimeout(N.sync,1500);};
window.addEventListener("online",function(){N.sync();});
document.addEventListener("visibilitychange",function(){if(N.known()&&N.opened)N.sync();});
N.logout=function(){if(N.s&&!N.dirty()){del(N.recKey());del(metaKey());del("nk_conflict_"+N.s.uid);}del(SESSION);N.s=null;};
return N;
})();
