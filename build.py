#!/usr/bin/env python3
"""Build TDS Field Prep into single-file pages.

    python3 build.py            # writes index.html (SHOP) and dist-app/ (APP)
    python3 build.py --app-out ../tds-field-prep-app

The SHOP edition keeps everything. The APP edition (for field techs) has every
//#SHOP ... //#END, /*#SHOP*/ ... /*#END*/ and <!--#SHOP--> ... <!--#END-->
block removed, so cut files and the quote helper are not in the techs' page at all.
"""
import argparse, datetime, pathlib, re, shutil, time

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "src"


def strip(text, keep):
    drop = "APP" if keep == "SHOP" else "SHOP"
    pats = [
        (r"//#%s\n.*?//#END\n", r"//#(SHOP|APP)\n|//#END\n"),
        (r"/\*#%s\*/.*?/\*#END\*/", r"/\*#(SHOP|APP)\*/|/\*#END\*/"),
        (r"<!--#%s-->.*?<!--#END-->", r"<!--#(SHOP|APP)-->|<!--#END-->"),
    ]
    for block, marker in pats:
        text = re.sub(r"[ \t]*" + block % drop if block.startswith("//") else block % drop, "", text, flags=re.S)
        text = re.sub(r"[ \t]*" + marker if marker.startswith("//") else marker, "", text)
    return text


def page(edition):
    title = "TDS Field Prep SHOP" if edition == "SHOP" else "TDS Field Prep"
    desc = ("A branded field tool for HVAC sheet metal: build duct pieces, runs with taps and fittings, "
            "and racks and stands in 3D, then send TDS a print for a quote.")
    if edition == "SHOP":
        desc += " Shop version: also opens a tech's job file and makes flat pattern DXFs for the plasma table and a quote helper."
    logo = (SRC / "vendor/logo.txt").read_text().strip()
    date = datetime.date.today().strftime("%b %-d %Y")
    body = (SRC / "body.html").read_text().replace("@@LOGO@@", logo).replace("@@DATE@@", date)
    js = (SRC / "app.js").read_text().replace("@@EDITION@@", edition.lower())
    html = f"""<!DOCTYPE html>
<!-- © 2026 TDS Fabrication LLC. All rights reserved. Built from src/ by build.py; edit the source, not this file. -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{title}</title>
<meta name="author" content="TDS Fabrication LLC">
<meta name="copyright" content="© 2026 TDS Fabrication LLC. All rights reserved.">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="theme-color" content="#000000">
<meta name="claude:search" content="{desc}">
<style>{(SRC / "vendor/fonts.css").read_text()}</style>
<style>
{(SRC / "base.css").read_text()}
{(SRC / "app.css").read_text()}
</style>
<script>new MutationObserver(()=>{{for(const c of document.querySelectorAll('.stack td:not([data-l])')){{let i=0,p=c;while(p=p.previousElementSibling)i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''}}}}).observe(document,{{childList:true,subtree:true}})</script>
</head>
<body>
<img id="logoSrc" src="{logo}" alt="" hidden>
{body}
<script>{(SRC / "vendor/three.min.js").read_text()}</script>
<script>{(SRC / "vendor/OrbitControls.js").read_text()}</script>
<!--#SHOP--><script>{(SRC / "vendor/qrcode.js").read_text()}</script><!--#END-->
<script>
{js}
</script>
<script>if("serviceWorker" in navigator)addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{{}}))</script>
</body>
</html>
"""
    return strip(html, edition)


def sw(name):
    return f"""// © 2026 TDS Fabrication LLC. VERSION changes on every build so phones pick up the new page.
const VERSION='{name}-{int(time.time())}';
const FILES=['./','index.html','manifest.webmanifest','icon-192.png','icon-512.png','apple-touch-icon.png'];
self.addEventListener('install',e=>{{e.waitUntil(caches.open(VERSION).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))}});
self.addEventListener('activate',e=>{{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==VERSION).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))}});
self.addEventListener('fetch',e=>{{if(e.request.method!=='GET')return;
  e.respondWith(fetch(e.request).then(r=>{{const cp=r.clone();caches.open(VERSION).then(c=>c.put(e.request,cp));return r}}).catch(()=>caches.match(e.request,{{ignoreSearch:true}}).then(r=>r||caches.match('index.html'))))}});
"""


def manifest(name, short):
    return ('{"name":"%s","short_name":"%s","start_url":"./","scope":"./","display":"standalone",'
            '"background_color":"#000000","theme_color":"#000000","icons":[{"src":"icon-192.png","sizes":"192x192","type":"image/png"},'
            '{"src":"icon-512.png","sizes":"512x512","type":"image/png","purpose":"any maskable"}]}\n') % (name, short)


def write(out, edition):
    out.mkdir(parents=True, exist_ok=True)
    (out / "index.html").write_text(page(edition))
    if edition == "SHOP":
        (out / "sw.js").write_text(sw("field-prep-shop"))
        (out / "manifest.webmanifest").write_text(manifest("TDS Field Prep SHOP", "TDS Prep Shop"))
    else:
        (out / "sw.js").write_text(sw("field-prep-app"))
        (out / "manifest.webmanifest").write_text(manifest("TDS Field Prep", "TDS Prep"))
        for f in ["icon-192.png", "icon-512.png", "apple-touch-icon.png", ".nojekyll"]:
            shutil.copy(ROOT / f, out / f)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--app-out", default=str(ROOT / "dist-app"))
    a = ap.parse_args()
    write(ROOT, "SHOP")
    write(pathlib.Path(a.app_out), "APP")
    print("built SHOP ->", ROOT / "index.html", "| APP ->", a.app_out)
