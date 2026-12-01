#!/usr/bin/env python3
# ری‌استارت ۲.۳۱.۰ — آپلود اسکریپت kill (JS) + استاب PHP node-محور، فراخوانی صبور،
# نظارت سلامت. بدون posix_kill/escapeshellarg (روی هاست خاموش‌اند).
import json, re, subprocess, sys, time

CREDS = "/home/z/my-project/scripts/.cp-creds"
JAR = "/tmp/cp-sms.jar"
HDR = "/tmp/cp-sms-h.txt"
txt = open(CREDS).read()
HOST = re.search(r"CP_HOST='([^']+)'", txt).group(1)
USER = re.search(r"CP_USER='([^']+)'", txt).group(1)
PASS = re.search(r"CP_PASS='([^']+)'", txt).group(1)
HOME = f"/home/{USER}"

sess = None
for attempt in range(5):
    subprocess.run(["curl", "-sk", "--max-time", "40", "-c", JAR, "-D", HDR, "-o", "/dev/null",
                    f"https://{HOST}:2083/login", "--data-urlencode", f"user={USER}",
                    "--data-urlencode", f"pass={PASS}", "-H", "User-Agent: Mozilla/5.0"], check=False)
    try:
        m = re.search(r"cpsess\d+", open(HDR).read()); sess = m.group(0) if m else None
    except FileNotFoundError:
        sess = None
    if sess: break
    time.sleep(20)
if not sess:
    print(json.dumps({"error": "LOGIN_FAILED"})); sys.exit(1)
print("cpanel session ready", flush=True)

def save_file(name, content_path, directory, timeout=120):
    for attempt in range(4):
        out = subprocess.run(["curl", "-sk", "--max-time", str(timeout), "-b", JAR,
                              f"https://{HOST}:2083/{sess}/execute/Fileman/save_file_content",
                              "-H", "User-Agent: Mozilla/5.0",
                              "--data-urlencode", f"dir={directory}",
                              "--data-urlencode", f"file={name}",
                              "--data-urlencode", "utf8=1",
                              "--data-urlencode", f"content@{content_path}"],
                             capture_output=True, text=True).stdout
        if '"status":1' in out:
            print(f"SAVE {name}: OK", flush=True); return True
        print(f"SAVE {name} try{attempt}:", out[:110], flush=True)
        time.sleep(10 + 5 * attempt)
    return False

def hit(url, timeout=300):
    return subprocess.run(["curl", "-sk", "--max-time", str(timeout), "-H", "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64)", url],
                          capture_output=True, text=True).stdout

# ۱) اسکریپت kill (JS) در ریشهٔ اپ — اجرای مستقیم با node
up1 = save_file("restart-kill-2310.js", "/tmp/restart-kill-2310.js", f"{HOME}/noor-system")
# ۲) استاب PHP خودحذف‌شونده
up2 = save_file("restartnow2310.php", "/tmp/restart3-2310.php", f"{HOME}/public_html")
if not (up1 and up2):
    print(json.dumps({"error": "SAVE_FAILED"})); sys.exit(1)

# ۳) فراخوانی صبور — ضدرساب گاهی ۴۰۳/قطع می‌دهد؛ الگوی موفق: انتظار و تلاش دوباره
for attempt in range(6):
    raw = hit(f"https://{HOST}/restartnow2310.php?k=tR9Xm4Kp7Vb2Nw6Q", 90)
    print(f"rst try{attempt+1}: {raw[:140]}", flush=True)
    if "killed" in raw or '"raw"' in raw:
        print("RESTART_SENT", flush=True); break
    time.sleep(45)

# ۴) نظارت سلامت تا ۲.۳۱.۰
for attempt in range(10):
    time.sleep(18)
    h = hit(f"https://{HOST}/api/health/", 30)
    print(f"health try{attempt+1}: {h[:70]}", flush=True)
    if "2.31.0" in h:
        print("HEALTH_2310_OK", flush=True); break
