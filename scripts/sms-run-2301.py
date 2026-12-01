#!/usr/bin/env python3
# اجرای آزمون پنل پیامک روی هاست — یک لاگین cPanel برای همهٔ گام‌ها:
# آپلود smsrun2301.php با save_file، فراخوانی وب، چاپ نتیجه.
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
    return subprocess.run(["curl", "-sk", "--max-time", str(timeout), url],
                          capture_output=True, text=True).stdout

if not save_file("smsrun2301.php", "/home/z/my-project/scripts/smsrun2301.php", f"{HOME}/public_html"):
    print(json.dumps({"error": "SAVE_FAILED"})); sys.exit(1)
raw = hit(f"https://{HOST}/smsrun2301.php?k=tR9Xm4Kp7Vb2Nw6Q")
print(raw[:2400])
