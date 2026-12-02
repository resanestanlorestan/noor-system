#!/usr/bin/env python3
# درایور مستقل ری‌استارت ۲.۳۲.۰ — پس از اکسترکت موفق پچ، فقط kill فرایند
# next-server لازم است تا Passenger از دیسک (کد تازه) دوباره بالا بیاید.
# الگو از fileman-patch-2320.py: استاب PHP کوچک + حلقهٔ /proc + نظارت سلامت.
import json, re, secrets, subprocess, sys, time

CREDS = "/home/z/my-project/scripts/.cp-creds"
JAR = "/tmp/cp-rst2320.jar"
HDR = "/tmp/cp-rst2320-hdr.txt"
BASE = "https://pouyafarhadi.ir"

txt = open(CREDS).read()
HOST = re.search(r"CP_HOST='([^']+)'", txt).group(1)
USER = re.search(r"CP_USER='([^']+)'", txt).group(1)
PASS = re.search(r"CP_PASS='([^']+)'", txt).group(1)
HOME = f"/home/{USER}"

sess = None
for attempt in range(5):
    subprocess.run(["curl", "-sk", "--max-time", "40", "-c", JAR, "-D", HDR, "-o", "/dev/null",
                    f"https://{HOST}:2083/login",
                    "--data-urlencode", f"user={USER}", "--data-urlencode", f"pass={PASS}",
                    "-H", "User-Agent: Mozilla/5.0"], check=False)
    try:
        m = re.search(r"cpsess\d+", open(HDR).read())
        sess = m.group(0) if m else None
    except FileNotFoundError:
        sess = None
    if sess:
        break
    time.sleep(20 + 10 * attempt)
if not sess:
    sys.exit("LOGIN_FAILED")
print("session ready", flush=True)


def save_file(name, content_path, directory, timeout=120):
    out = subprocess.run(["curl", "-sk", "--max-time", str(timeout), "-b", JAR,
                          f"https://{HOST}:2083/{sess}/execute/Fileman/save_file_content",
                          "-H", "User-Agent: Mozilla/5.0",
                          "--data-urlencode", f"dir={directory}",
                          "--data-urlencode", f"file={name}",
                          "--data-urlencode", "utf8=1",
                          "--data-urlencode", f"content@{content_path}"],
                         capture_output=True, text=True, errors="replace").stdout
    ok = '"status":1' in out
    print(f"SAVE {name}:", "OK" if ok else out[:110].replace("\n", " "), flush=True)
    return ok


def hit(url, timeout=90):
    out = subprocess.run(["curl", "-sk", "--max-time", str(timeout), "-w", "\n%{http_code}",
                          url, "-H", "User-Agent: Mozilla/5.0"],
                         capture_output=True, text=True, errors="replace").stdout
    text, _, code = out.rpartition("\n")
    return code.strip(), text


RS_TOKEN = secrets.token_hex(16)
RS = f"""<?php
header('Content-Type: application/json');
$T = '{RS_TOKEN}';
if (!hash_equals($T, $_GET['t'] ?? '')) {{ http_response_code(403); exit; }}
function sh($c, $t=15){{ $d=[1=>['pipe','w'],2=>['pipe','w']]; $p=proc_open($c,$d,$pipes); stream_set_blocking($pipes[1],false); stream_set_blocking($pipes[2],false); $o=''; $e=time()+$t; while(time()<$e){{ $r=[$pipes[1],$pipes[2]]; $w=null; $x=null; if(!stream_select($r,$w,$x,1))continue; foreach($r as $s){{ $o.=fread($s,4096);}} if(!proc_get_status($p)['running'])break; }} proc_close($p); return $o; }}
$before = sh("for p in /proc/[0-9]*/; do c=\\$(readlink \\${{p}}cwd 2>/dev/null); case \\\"\\$c\\\" in */noor-system*) echo \\\"PID=\\$(basename \\$p) \\$(cat \\${{p}}comm 2>/dev/null)\\\";; esac; done | head -4");
$kill = sh("for p in /proc/[0-9]*/; do cwd=\\$(readlink \\${{p}}cwd 2>/dev/null); case \\\"\\$cwd\\\" in */noor-system*) comm=\\$(cat \\${{p}}comm 2>/dev/null); case \\\"\\$comm\\\" in next-server*) kill -9 \\$(basename \\$p) 2>/dev/null && echo \\\"killed \\$(basename \\$p)\\\";; esac;; esac; done", 12);
echo json_encode(['before'=>trim($before), 'kill'=>trim($kill)]);
@unlink(__FILE__);
"""
open("/tmp/rst2320b.php", "w").write(RS)

killed = False
for attempt in range(5):
    if not save_file("rst2320b.php", "/tmp/rst2320b.php", f"{HOME}/public_html"):
        time.sleep(45 + 30 * attempt)
        continue
    time.sleep(2)
    code, body = hit(f"{BASE}/rst2320b.php?t={RS_TOKEN}", 90)
    print(f"RESTART try{attempt + 1} code={code}:", body[:200], flush=True)
    if code == "200" and "killed" in body:
        killed = True
        break
    if code == "000":
        # اتصال در میانهٔ kill افتاد یا ضدربات؛ سلامت را می‌سنجیم تا تکلیف روشن شود
        hc, hb = hit(f"{BASE}/api/health/", 45)
        if "2.32.0" in hb:
            killed = True
            break
    time.sleep(45 + 30 * attempt)

time.sleep(15)
final = None
for i in range(15):
    code, h = hit(f"{BASE}/api/health/?adv={i}{int(time.time())}", 45)
    print(f"health try {i + 1} code={code}:", h[:80], flush=True)
    try:
        final = json.loads(h)
    except Exception:
        final = None
    if final and final.get("version") == "2.32.0":
        print("HEALTH_2320_OK", flush=True)
        break
    time.sleep(20)
lc, lp = hit(f"{BASE}/login", 45)
print(f"/login code={lc}:", "OK" if lp.strip().startswith("<!DOCTYPE") or "login" in lp.lower() else lp[:80], flush=True)
print("FINAL:", json.dumps(final, ensure_ascii=False), flush=True)
if not (final and final.get("version") == "2.32.0"):
    sys.exit("HEALTH_STILL_OLD")
