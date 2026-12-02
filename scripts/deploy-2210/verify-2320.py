#!/usr/bin/env python3
# وریفای نهایی ۲.۳۲.۰ روی تولید + فهرست بقایای استاب‌ها؛ استاب خودش را حذف می‌کند.
import json, re, secrets, subprocess, sys, time

CREDS = "/home/z/my-project/scripts/.cp-creds"
JAR = "/tmp/cp-v2320.jar"
HDR = "/tmp/cp-v2320-hdr.txt"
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
$o = ['stubs' => [], 'patch_zip' => null, 'bk' => null, 'creds' => null];
foreach (glob($H . '/public_html/*.php') ?: [] as $f) $o['stubs'][] = basename($f);
$o['patch_zip'] = is_file($H . '/noor-patch-2320.zip') ? filesize($H . '/noor-patch-2320.zip') : null;
$o['bk'] = is_dir($H . '/bk-2320') ? count(glob($H . '/bk-2320/*') ?: []) : null;
$o['creds'] = is_file($H . '/noor-system/scripts/.cp-creds');
echo json_encode($o, JSON_UNESCAPED_SLASHES);
@unlink(__FILE__);
"""
open("/tmp/v2320.php", "w").write(STUB)
out = subprocess.run(["curl", "-sk", "--max-time", "120", "-b", JAR,
                      f"https://{HOST}:2083/{sess}/execute/Fileman/save_file_content",
                      "-H", "User-Agent: Mozilla/5.0",
                      "--data-urlencode", f"dir={HOME}/public_html",
                      "--data-urlencode", "file=v2320.php",
                      "--data-urlencode", "utf8=1",
                      "--data-urlencode", "content@/tmp/v2320.php"],
                     capture_output=True, text=True, errors="replace").stdout
print("stub:", "OK" if '"status":1' in out else out[:120], flush=True)
for attempt in range(4):
    out = subprocess.run(["curl", "-sk", "--max-time", "60", f"{BASE}/v2320.php?k={TOKEN}",
                          "-H", "User-Agent: Mozilla/5.0"],
                         capture_output=True, text=True, errors="replace").stdout
    if out.strip().startswith("{"):
        print("leftovers:", out[:600], flush=True)
        break
    print(f"probe try{attempt}:", out[:90].replace("\n", " "), flush=True)
    time.sleep(30 + 20 * attempt)

for i in range(6):
    r = subprocess.run(["curl", "-sk", "--max-time", "45", "-w", "\n%{http_code}",
                        f"{BASE}/login", "-H", "User-Agent: Mozilla/5.0"],
                       capture_output=True, text=True, errors="replace").stdout
    body, _, code = r.rpartition("\n")
    ok = code.strip() == "200" and "noor" in body.lower() or code.strip() == "200" and "<!DOCTYPE" in body.upper()
    print(f"/login try{i + 1}: code={code.strip()} size={len(body)}", flush=True)
    if code.strip() == "200":
        print("LOGIN_200_OK", flush=True)
        break
    time.sleep(25)
