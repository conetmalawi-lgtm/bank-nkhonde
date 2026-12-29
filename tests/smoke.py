"""Browser test with several "phones". Needs: pip install playwright, and the Firebase login emulator on port 9099:
     npx firebase emulators:start --only auth --project demo-nk
     python3 tests/smoke.py
Firestore is a small stand-in here that copies the meaning of firestore.rules. It does not run the real rules file."""
import http.server, socketserver, threading, os, sys, json, re, base64, urllib.request, urllib.error, datetime
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright
ROOT=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..");SHOTS=os.environ.get("SHOTS");KEY="";PORT=int(os.environ.get("PORT","0"))
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a,directory=ROOT,**k)
    def log_message(s,*a): pass
    def do_GET(s):
        if s.path.startswith("/config.js"):
            b=('window.NK_CONFIG={apiKey:"%s",projectId:"%s"};'%(KEY,KEY and "demo-nk")).encode();s.send_response(200);s.send_header("Content-Type","text/javascript");s.send_header("Content-Length",str(len(b)));s.end_headers();s.wfile.write(b)
        else: super().do_GET()
class T(socketserver.ThreadingTCPServer): daemon_threads=True;allow_reuse_address=True
srv=T(("127.0.0.1",PORT),H);threading.Thread(target=srv.serve_forever,daemon=True).start()
URL=f"http://127.0.0.1:{srv.server_address[1]}/"
ok=True
def check(n,c,x=""):
    global ok;ok&=bool(c);print(("PASS " if c else "FAIL ")+n,x)
def emu(route):
    r=route.request;u=urlparse(r.url);q=urllib.request.Request(f"http://127.0.0.1:9099/{u.hostname}{u.path}?{u.query}",data=(r.post_data or "").encode(),method="POST",headers={"Content-Type":r.headers.get("content-type","application/json")})
    try:
        with urllib.request.urlopen(q) as x: st,b=x.status,x.read()
    except urllib.error.HTTPError as e: st,b=e.code,e.read()
    route.fulfill(status=st,body=b,headers={"content-type":"application/json","access-control-allow-origin":"*"})
D={};N=[0];BASE="projects/demo-nk/databases/(default)/documents"
def stamp(): N[0]+=1;return "2026-01-01T00:00:%02d.%06dZ"%(N[0]//1000000,N[0])
def fake(route):
    r=route.request;H={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"*"}
    if r.method=="OPTIONS": return route.fulfill(status=204,headers=H)
    def bad(st,c): route.fulfill(status=st,headers=H,json={"error":{"status":c,"message":c}})
    tk=r.headers["authorization"][7:].split(".")[1];cl=json.loads(base64.urlsafe_b64decode(tk+"=="));me,em=cl["user_id"],cl["email"]
    u=urlparse(r.url);q=parse_qs(u.query);p=u.path.split("/documents",1)[1]
    val=lambda d,k:d["fields"].get(k,{}).get("stringValue");owner=lambda g:f"/groups/{g}" in D and val(D[f"/groups/{g}"],"owner")==me
    def allowed(op,p,new=None):
        if m:=re.fullmatch(r"/users/(\w+)",p): return m[1]==me
        if m:=re.fullmatch(r"/groups/(\w+)",p):
            mm=D.get(f"/groups/{m[1]}/members/{me}")
            if op=="get": return owner(m[1]) or (p in D and bool(mm) and val(mm,"status")=="approved")
            if op=="create": return new["owner"]["stringValue"]==me
            return op=="update" and owner(m[1]) and new["owner"]["stringValue"]==me
        m=re.fullmatch(r"/groups/(\w+)/members/?(\w*)",p)
        if op=="get": return m[2]==me or owner(m[1])
        if op=="list": return owner(m[1])
        if op=="create": return m[2]==me and f"/groups/{m[1]}" in D and set(new)<={"name","email","status"} and new["status"]["stringValue"]=="pending" and new["email"]["stringValue"]==em
        if op=="update": return owner(m[1])
        return m[2]==me or owner(m[1])
    out=lambda p:{"name":BASE+p,**D[p]}
    if p==":commit":
        W=r.post_data_json["writes"]
        for w in W:
            if "delete" in w:
                if not allowed("delete",w["delete"][len(BASE):]): return bad(403,"PERMISSION_DENIED")
            else:
                x=w["update"]["name"][len(BASE):];f=w["update"]["fields"]
                if not allowed("update" if x in D else "create",x,f): return bad(403,"PERMISSION_DENIED")
        for w in W:
            if "delete" in w: D.pop(w["delete"][len(BASE):],None)
            else: D[w["update"]["name"][len(BASE):]]={"fields":w["update"]["fields"],"updateTime":stamp()}
        return route.fulfill(headers=H,json={})
    if r.method=="GET":
        if p.endswith("/members"):
            if not allowed("list",p): return bad(403,"PERMISSION_DENIED")
            return route.fulfill(headers=H,json={"documents":[out(k) for k in D if k.startswith(p+"/")]})
        if not allowed("get",p): return bad(403,"PERMISSION_DENIED")
        return route.fulfill(headers=H,json=out(p)) if p in D else bad(404,"NOT_FOUND")
    if r.method=="DELETE":
        if not allowed("delete",p): return bad(403,"PERMISSION_DENIED")
        D.pop(p,None);return route.fulfill(headers=H,json={})
    f={**D.get(p,{"fields":{}})["fields"],**r.post_data_json["fields"]}
    if not allowed("update",p,f): return bad(403,"PERMISSION_DENIED")
    pre=q.get("currentDocument.updateTime")
    if pre and pre[0]!=D[p]["updateTime"]: return bad(400,"FAILED_PRECONDITION")
    D[p]={"fields":f,"updateTime":stamp()};route.fulfill(headers=H,json=out(p))
errs=[];answer=[True]
def phone(b,seed=None):
    c=b.new_context(viewport={"width":390,"height":800},is_mobile=True,has_touch=True,accept_downloads=True)
    c.route(re.compile(r"identitytoolkit|securetoken"),emu);c.route("**/firestore.googleapis.com/**",fake)
    g=c.new_page();g.on("pageerror",lambda e:errs.append(str(e)));g.on("dialog",lambda d:d.accept() if answer[0] else d.dismiss());g.goto(URL);g.wait_for_timeout(300);return c,g
def signup(g,n,e):
    g.click(".btn:has-text('Sign up')");g.fill("#su-name",n);g.fill("#su-email",e);g.fill("#su-pass","password1");g.fill("#su-pass2","password1");g.click("form .btn");g.wait_for_selector("#li-pass")
def login(g,e):
    if not g.locator("#li-email").count(): g.click(".btn:has-text('Log in')")
    g.fill("#li-email",e);g.fill("#li-pass","password1");g.click("form .btn");g.wait_for_timeout(1000)
def setv(g,l,v): g.fill(f"tbody tr:nth-child(1) td[data-label='{l}'] input",str(v))
def menu(g):
    if g.locator("#menubtn").is_visible() and g.get_attribute("#menubtn","aria-expanded")!="true": g.click("#menubtn");g.wait_for_timeout(300)
def month(g,m): menu(g);g.click("a.tab:has-text('Months')");g.wait_for_timeout(100);g.select_option("#mfilter",str("JanFebMarAprMayJunJulAugSepOctNovDec".index(m)//3+1));g.wait_for_timeout(200)
def cell(g,l): return g.inner_text(f"tbody tr:nth-child(1) td[data-label='{l}']").replace(",","")
def loan(g): return g.input_value("tbody tr:nth-child(1) td[data-label='New loan'] input")
def shot(g,n):
    if SHOTS: g.screenshot(path=f"{SHOTS}/{n}.png")
with sync_playwright() as p:
    exe=os.environ.get("CHROME");b=p.chromium.launch(**({"executable_path":exe} if exe else {}))
    c,g=phone(b);g.click("text=Continue without an account");g.wait_for_timeout(300);check("works before Firebase is connected",g.locator("h2:has-text('Welcome')").count()==1 and g.locator(".steps li").count()==3);c.close()
    KEY="fake-key"
    ca,A=phone(b);A.evaluate("localStorage.setItem('sharpminds_nkhonde_2026',JSON.stringify({v:1,settings:{seed:150000,share:40000,rate:20,pen:30,dueMonths:2},assume:true,chargesToChifundo:true,chargeMember:'Mary',pin:'4821',members:[['Mary',2],['John',1]],months:{1:{charges:3000,rows:{}}}}))");A.reload();A.wait_for_timeout(300)
    A.click(".btn:has-text('Log in')");login(A,"admin@example.com");check("cannot log in before sign up","sign up first" in A.inner_text(".authmsg"))
    A.click("text=Back");signup(A,"Admin","admin@example.com");login(A,"admin@example.com")
    check("new user asked to join or start a group",A.locator(".btn:has-text('Start a new group')").count()==1);shot(A,"1")
    A.click("text=Start a new group");A.fill("#nw-name","Test Group");A.select_option("#nw-year",str(datetime.date.today().year));A.select_option("#nw-cur","MK");A.click("form .btn");A.wait_for_timeout(1200)
    gid=[k for k in D if k.startswith("/groups/")][0].split("/")[2];data=lambda:D["/groups/"+gid]["fields"]["data"]["stringValue"]
    check("records already on the phone go online","Mary" in data());check("Admin PIN is not sent online","4821" not in data() and "4821" in A.evaluate("JSON.stringify(localStorage)"))
    A.evaluate("location.hash='year-end'");A.wait_for_timeout(200);t=A.inner_text("tbody")
    check("bank charges refunded and split over seats","-1,000" in t and "1,000" in t.replace("-1,000",""))
    month(A,"Jan");setv(A,"New loan",500000);setv(A,"Repaid",100000);A.wait_for_timeout(2500);check("saved online","Saved online" in A.inner_text("#savebar"),A.inner_text("#savebar").split("\n")[0]);shot(A,"2")
    ca2,A2=phone(b);login(A2,"admin@example.com");check("login opens Home",A2.inner_text("h2")=="Welcome, Admin" and A2.locator(".cards .card").count()==4,A2.inner_text("h2"));mm=A2.evaluate("calc_=[...document.querySelectorAll('.cards .val')].map(x=>x.textContent)");check("Home figures",mm[1]=="MK 500,000" and mm[0]=="MK -400,000",mm);month(A2,"Jan");check("SECOND PHONE, same login: records are there",loan(A2)=="500000")
    month(A2,"Feb");setv(A2,"Repaid",200000);month(A2,"Mar");setv(A2,"Share",40000);check("30% penalty rule unchanged",cell(A2,"Final balance")=="390000");A2.wait_for_timeout(2500)
    A.evaluate("NK.sync()");A.wait_for_timeout(800);month(A,"Mar");check("change on phone 2 reaches phone 1",cell(A,"Final balance")=="390000")
    # member
    cm,M=phone(b);signup(M,"Member","member@example.com");login(M,"member@example.com");M.click("text=Join my group");M.fill("#jn-code","ZZZZZZZZ");M.click("form .btn");M.wait_for_timeout(600);check("wrong code refused","No group" in M.inner_text(".authmsg"))
    M.fill("#jn-code",gid.lower());M.click("form .btn");M.wait_for_timeout(900);check("member waits for approval",M.locator("text=Waiting for approval").count()==1 and "Mary" not in M.evaluate("JSON.stringify(localStorage)"));shot(M,"3")
    A.reload();A.wait_for_timeout(1500);check("menu button shows someone is waiting",A.evaluate("document.body.classList.contains('waiting')"));check("Home tells the admin someone is waiting",A.evaluate("(location.hash='home',1)") and (A.wait_for_timeout(300) or "1 person waiting to join" in A.inner_text("main")));check("admin sees the request","1 waiting" in A.text_content("#account"));check("names shown, not only emails",A.text_content("#account .who")=="Admin" and "'Member'" in str(D));menu(A);A.click("#account >> text=Group");A.wait_for_timeout(500);shot(A,"4");A.click("text=Approve >> nth=-1");A.wait_for_timeout(600);A.click(".grp >> text=Close");A.wait_for_timeout(300)
    M.click("text=Check again");M.wait_for_timeout(1200);month(M,"Jan");check("approved member sees the records",loan(M)=="500000");shot(M,"5")
    check("member cannot change anything",M.locator("main input:enabled").count()==0 and M.locator("a:has-text('Admin')").count()==0 and M.locator("text=Restore").count()==0)
    for v in ["loans","year-end","export","admin","members"]:
        M.evaluate("v=>location.hash=v",v);M.wait_for_timeout(100);check("member view: "+v,"NaN" not in M.inner_text("main") and M.locator("text=Add member").count()==0)
    cm2,M2=phone(b);login(M2,"member@example.com");check("member Home has no admin actions","View " in M2.inner_text(".quick") and "Invite" not in M2.inner_text("main") and "waiting" not in M2.inner_text("main"));month(M2,"Jan");check("MEMBER ON A DIFFERENT PHONE finds the records",loan(M2)=="500000")
    check("menu closes after choosing",M2.get_attribute("#menubtn","aria-expanded")=="false" and not M2.locator("#side").is_visible())
    check("one Months item in the panel",M2.locator(".side a.tab:has-text('Months')").count()==1 and M2.locator(".side a.tab").count()==5,M2.locator(".side a.tab").count())
    M2.click(".step a >> nth=-1");M2.wait_for_timeout(200);check("next month button",M2.inner_text("h2").startswith("February"));menu(M2);M2.click("a.tab:has-text('Loans')");M2.wait_for_timeout(200);menu(M2);M2.click("a.tab:has-text('Months')");M2.wait_for_timeout(200);check("Months reopens the month last viewed",M2.inner_text("h2").startswith("February") and M2.input_value("#mfilter")=="2")
    # offline
    M2.reload();M2.wait_for_timeout(1200);cm2.set_offline(True);M2.reload();M2.wait_for_timeout(1000);check("opens offline",M2.locator(".side").count()==1);cm2.set_offline(False)
    ca.unroute("**/firestore.googleapis.com/**");ca.route("**/firestore.googleapis.com/**",lambda r:r.abort())
    month(A,"Jan");setv(A,"New loan",700000);A.wait_for_timeout(2000);check("offline change kept on phone","go online later" in A.inner_text("#savebar") and "700000" not in data())
    ca.unroute("**/firestore.googleapis.com/**");ca.route("**/firestore.googleapis.com/**",fake);A.evaluate("window.dispatchEvent(new Event('online'))");A.wait_for_timeout(1000);check("goes online when internet returns","700000" in data())
    # year, currency
    A.evaluate("location.hash='admin'");A.wait_for_timeout(200);A.fill("input[placeholder='Enter PIN']","4821");A.click("main >> text=Open");A.wait_for_timeout(200)
    A.fill("#cur","zmw");A.press("#cur","Tab");A.wait_for_timeout(200);check("currency changes everywhere","ZMW" in A.inner_text("main") and "MK " not in A.inner_text(".cards"));shot(A,"6")
    A.select_option("#yr","2027");A.wait_for_timeout(300);month(A,"Jan");check("new year starts empty, members kept",A.inner_text("h2")=="January 2027" and loan(A)=="" and "Mary" in A.inner_text("tbody"))
    setv(A,"New loan",1000);month(A,"Dec");setv(A,"New loan",50);A.evaluate("location.hash='loans'");A.wait_for_timeout(200);check("due date runs into the next year","Feb 2028" in A.inner_text("main"))
    A.evaluate("location.hash='admin'");A.wait_for_timeout(200);A.select_option("#yr","2026");A.wait_for_timeout(300);month(A,"Jan");check("old year comes back complete",loan(A)=="700000" and A.inner_text("h2")=="January 2026")
    check("new year kept too",json.loads(A.evaluate("localStorage.getItem(NK.recKey())"))["books"]["2027"]["months"]["1"]["rows"]["Mary 1"]["loan"]==1000)
    A.evaluate("location.hash='paste'");A.wait_for_timeout(200);A.fill("textarea","John repaid ZMW 2500");A.click("text=Read >> nth=-1");A.wait_for_timeout(200);check("paste understands the currency","2,500" in A.inner_text("main"))
    for k in ["months","all"]:
        A.evaluate("location.hash='export'");A.wait_for_timeout(200);A.select_option("main select >> nth=0",k);A.wait_for_timeout(200)
        with A.expect_download() as dl: A.click("main >> text=Excel >> nth=-1")
        check("export file name: "+k,"2026" in dl.value.suggested_filename,dl.value.suggested_filename)
    A.wait_for_timeout(2500)
    cn,Q=phone(b);check("CONET credit on welcome","Computer and Networking Solution" in Q.inner_text("body"));shot(Q,"7");signup(Q,"New","new@example.com");login(Q,"new@example.com");Q.click(".btn:has-text('Start a new group')");Q.fill("#nw-name","Lusaka Group");check("start-group fields are blank",Q.input_value("#nw-year")=="" and Q.input_value("#nw-cur")=="");Q.click("form .btn");Q.wait_for_timeout(200);check("year must be chosen","Choose the year" in Q.inner_text(".authmsg"));Q.select_option("#nw-year","%d"%datetime.date.today().year);Q.select_option("#nw-cur","TZS");shot(Q,"8");Q.click("form .btn");Q.wait_for_timeout(1200)
    check('new group Home shows the setup steps',Q.locator('.steps li').count()==4 and Q.locator('.cards').count()==0);Q.evaluate("location.hash='admin'");Q.wait_for_timeout(200);check("new group uses its year and currency",Q.input_value("#cur")=="TZS" and Q.input_value("#yr")==str(datetime.date.today().year))
    check("amounts start blank",Q.evaluate("[...document.querySelectorAll('main .settings input[type=number]')].map(i=>i.value+i.placeholder).join('')")=="" and Q.locator("main .settings input[type=number]").count()==5)
    Q.evaluate("location.hash='members'");Q.wait_for_timeout(200);check("seats start blank",Q.input_value("main .tools input[type=number]")=="");Q.fill("input[placeholder=Name]","Ruth");Q.fill("main .tools input[type=number]","1");Q.click("text=Add member >> nth=-1");Q.wait_for_timeout(200)
    month(Q,"Jan");check("records blocked until amounts are set","Still blank: seed" in Q.inner_text("main") and Q.locator("tbody").count()==0);Q.click("text=Set amounts");Q.wait_for_timeout(200)
    for i,v in enumerate([5000,1000,10,0,1]): Q.locator("main .settings input[type=number]").nth(i).fill(str(v))
    month(Q,"Jan");check("month fields blank, no grey figures",Q.evaluate("[...document.querySelectorAll('tbody input[type=number]')].map(i=>i.value+i.placeholder).join('')")=="");shot(Q,"9")
    setv(Q,"New loan",1000);check("typed rules are used (10%, due in 1 month)",cell(Q,"Final balance")=="1100" and "Feb" in cell(Q,"Loan due"))
    Q.evaluate("location.hash='year-end'");Q.wait_for_timeout(200);check("year-end shows only what was entered","5,000" not in Q.inner_text("main") and "NaN" not in Q.inner_text("main"))
    Q.wait_for_timeout(2500);Q.reload();Q.wait_for_timeout(1200);month(Q,"Jan");check("amounts kept after reopening",cell(Q,"Final balance")=="1100")
    # both phones changed
    month(A2,"Jan");setv(A2,"New loan",900000);answer[0]=False
    with A2.expect_download() as dl: A2.wait_for_timeout(2500)
    check("clash: asks, and backs up the copy not kept",loan(A2)=="700000" and "700000" in data() and "900000" in open(dl.value.path()).read());answer[0]=True
    # removal and log out
    menu(A);A.click("#account >> text=Group");A.wait_for_timeout(500);A.click(".person >> text=Remove");A.wait_for_timeout(600);A.click(".grp >> text=Close")
    M.evaluate("NK.sync()");M.wait_for_timeout(1500);check("removed member loses the records",M.locator(".side").count()==0 and "Mary" not in M.evaluate("JSON.stringify(localStorage)"))
    menu(A2);A2.click("#account >> text=Log out");A2.wait_for_timeout(800);check("log out clears the phone",A2.locator(".auth").count()==1 and "Mary" not in A2.evaluate("JSON.stringify(localStorage)"))
    login(A2,"admin@example.com");month(A2,"Jan");check("records return after logging in again",loan(A2)=="700000")
    A.set_viewport_size({"width":1280,"height":800});month(A,"Jan");r=A.evaluate("[document.querySelector('.page').getBoundingClientRect(),document.querySelector('.side').getBoundingClientRect()].map(x=>[x.left,x.top])");check("computer: records sit beside the panel",r[0][0]>=230 and abs(r[0][1])<2 and r[1][0]==0 and not A.locator("#menubtn").is_visible(),r)
    check("password never stored","password1" not in A.evaluate("JSON.stringify(localStorage)"));check("no page errors",not errs,errs);b.close()
srv.shutdown();sys.exit(0 if ok else 1)
