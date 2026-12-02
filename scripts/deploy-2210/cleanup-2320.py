#!/usr/bin/env python3
# پاک‌سازی استاب‌های قدیمی دوره‌های قبلی روی public_html + گزارش نهایی؛ خودحذف.
import json, re, secrets, subprocess, sys, time

CREDS = "/home/z/my-project/scripts/.cp-creds"
JAR = "/tmp/cp-c2320.jar"
HDR = "/tmp/cp-c2320-hdr.txt"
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

TOKEN = secrets.token_hex(12)
STUB = f"""<?php
header('Content-Type: application/json');
$K = '{TOKEN}';
if (!hash_equals($K, $_GET['k'] ?? '')) {{ http_response_code(403); exit; }}
$H = '{HOME}';
$stale = ['rc2192.php','rc2193.php','rst2310.php','rst2320.php','start2193.php','start2194.php','wipe2193.php','v2320.php','ex2320p.php','mh2320.php','rst2320b.php'];
$removed = [];
foreach ($stale as $f) {{ if (is_file($H . '/public_html/' . $f) && @unlink($H . '/public_html/' . $f)) $removed[] = $f; }}
$o = ['removed' => $removed, 'remaining' => [], 'bk2320' => count(glob($H . '/bk-2320/*') ?: [])];
foreach (glob($H . '/public_html/*.php') ?: [] as $f) $o['remaining'][] = basename($f);
echo json_encode($o, JSON_UNESCAPED_SLASHES);
@unlink(__FILE__);
"""
open("/tmp/c2320.php", "w").write(STUB)
out = subprocess.run(["curl", "-sk", "--max-time", "120", "-b", JAR,
                      f"https://{HOST}:2083/{sess}/execute/Fileman/save_file_content",
                      "-H", "User-Agent: Mozilla/5.0",
                      "--data-urlencode", f"dir={HOME}/public_html",
                      "--data-urlencode", "file=c2320.php",
                      "--data-urlencode", "utf8=1",
                      "--data-urlencode", "content@/tmp/c2320.php"],
                     capture_output=True, text=True, errors="replace").stdout
print("stub:", "OK" if '"status":1' in out else out[:120], flush=True)
for attempt in range(4):
    out = subprocess.run(["curl", "-sk", "--max-time", "60", f"{BASE}/c2320.php?k={TOKEN}",
                          "-H", "User-Agent: Mozilla/5.0"],
                         capture_output=True, text=True, errors="replace").stdout
    if out.strip().startswith("{"):
        print("cleanup:", out[:500], flush=True)
        break
    print(f"cleanup try{attempt}:", out[:90].replace("\n", " "), flush=True)
    time.sleep(30 + 20 * attempt)
