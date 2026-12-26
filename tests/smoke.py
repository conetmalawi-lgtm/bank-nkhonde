"""Smoke test. From the package folder run:
     pip install playwright && playwright install chromium
     python3 tests/smoke.py
It starts a local web server, opens the app in a phone-sized and a desktop browser,
enters a loan, checks the due date and the automatic 30% penalty, and checks that the
app still opens with the network switched off."""
import http.server, socketserver, threading, os, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a,directory=ROOT,**k)
    def log_message(s,*a): pass
srv = socketserver.TCPServer(("127.0.0.1",0),H); port = srv.server_address[1]
threading.Thread(target=srv.serve_forever,daemon=True).start()
URL = f"http://127.0.0.1:{port}/index.html"
ok = True
def check(name,cond,extra=""):
    global ok; ok &= bool(cond); print(("PASS " if cond else "FAIL ")+name, extra)
def setv(pg,row,label,val): pg.fill(f"tbody tr:nth-child({row}) td[data-label='{label}'] input",str(val)); 

with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width":1200,"height":800}); pg = ctx.new_page(); errs=[]
    pg.on("pageerror",lambda e:errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(500)
    check("styles loaded", pg.evaluate("getComputedStyle(document.querySelector('header')).borderBottomWidth")=="4px")
    # January: Bertha borrows 500,000 and repays 100,000
    setv(pg,1,"New loan",500000); setv(pg,1,"Repaid",100000)
    check("loan due in March", "Due Mar" in pg.inner_text("tbody tr:nth-child(1) td[data-label='Loan due']"))
    pg.click("a.tab:has-text('Feb')"); pg.wait_for_timeout(200); setv(pg,1,"Repaid",200000)
    pg.click("a.tab:has-text('Mar')"); pg.wait_for_timeout(200); setv(pg,3,"Share",40000)
    final = pg.inner_text("tbody tr:nth-child(1) td[data-label='Final balance']").replace(",","")
    check("30% penalty added after due month (300,000 + 90,000)", final=="390000", final)
    pg.wait_for_timeout(300)
    check("service worker active", pg.evaluate("navigator.serviceWorker.ready.then(r=>!!r.active)"))
    ctx.set_offline(True); pg.reload(); pg.wait_for_timeout(500)
    check("opens offline", pg.locator("header h1").count()==1)
    pg.click("a.tab:has-text('Mar')"); pg.wait_for_timeout(300)
    check("data survives reload (March balance still 390,000)", pg.inner_text("tbody tr:nth-child(1) td[data-label='Final balance']").replace(",","")=="390000")
    check("no page errors", not errs, errs)
    m = b.new_context(viewport={"width":390,"height":800}, is_mobile=True, has_touch=True).new_page(); m.goto(URL); m.wait_for_timeout(300)
    check("phone card layout", m.evaluate("getComputedStyle(document.querySelector('table.grid.mon tbody tr')).display")=="block")
    b.close()
srv.shutdown(); sys.exit(0 if ok else 1)
