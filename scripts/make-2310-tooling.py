#!/usr/bin/env python3
# ساخت ابزار استقرار ۲.۳۱.۰ از روی ۲.۳۰.۲ — پچ کدمحور بدون مایگریشن تازه:
# گیت‌های zip تازه: مارکرهای امنیتی (MFA اجبار/ثبت‌نام، allowlist دامنه، IDOR
# کلاس‌ها) + نسخهٔ دوگانهٔ 2.31.0؛ بقیهٔ رگرسیون‌ها روی گیت دیسک می‌مانند.
import os

D = "/home/z/my-project"

def sed(src, dst):
    c = open(src).read()
    c = c.replace("2302", "2310").replace("2.30.2", "2.31.0")
    open(dst, "w").write(c)

for name, out in [
    ("scripts/build-slim-package-2302.sh", "scripts/build-slim-package-2310.sh"),
    ("scripts/deploy-2210/md5-host-2302.py", "scripts/deploy-2210/md5-host-2310.py"),
    ("scripts/deploy-2210/build-patch-2302.py", "scripts/deploy-2210/build-patch-2310.py"),
    ("scripts/deploy-2210/fileman-patch-2302.py", "scripts/deploy-2210/fileman-patch-2310.py"),
    ("scripts/deploy-2302.sh", "scripts/deploy-2310.sh"),
]:
    sed(f"{D}/{name}", f"{D}/{out}")

# ---------- fileman-patch-2310: گیت‌های امنیتی تازه ----------
p = f"{D}/scripts/deploy-2210/fileman-patch-2310.py"
c = open(p).read()

old = """    // الحاقیهٔ 2.30.2 — اصلاح پیامک کد تأیید: بازگشت بدون خط WebOTP
    // (پچ تفاوتی است؛ مایگریشن 0035 و host-migrate-2302 در این پچ نیستند — گیت دیسک)
    $msg2 = (string)$zip->getFromName('noor-system/src/lib/messaging.ts');
    $o['zip_messaging_strip'] = $msg2 !== '' && strpos($msg2, 'stripWebotpLine') !== false && strpos($msg2, 'isWebotpRejection') !== false;
    $o['zip_messaging_kvngr'] = $msg2 !== '' && strpos($msg2, 'sendSmsViaKavenegar') !== false && strpos($msg2, 'WEBOTP_LINE_RE') !== false;"""
new = """    // الحاقیهٔ 2.31.0 — ممیزی امنیتی جامع: مارکرهای اجبار MFA، allowlist دامنه
    // و رفع IDOR؛ رگرسیون WebOTP ۲.۳۰.۲ به گیت دیسک واگذار می‌شود.
    $msg2 = (string)$zip->getFromName('noor-system/src/lib/messaging.ts');
    $o['zip_messaging_strip'] = $msg2 !== '' && strpos($msg2, 'stripWebotpLine') !== false;
    $aut2 = (string)$zip->getFromName('noor-system/src/lib/auth.ts');
    $o['zip_auth_mfa_gate'] = $aut2 !== '' && strpos($aut2, 'mfa-setup') !== false && strpos($aut2, 'mfaRequiredForAccount') !== false;
    $act2 = (string)$zip->getFromName('noor-system/src/app/actions/auth.ts');
    $o['zip_login_enroll'] = $act2 !== '' && strpos($act2, 'mfa_enrollment_started') !== false && strpos($act2, 'login-ip:') !== false;
    $req2 = (string)$zip->getFromName('noor-system/src/lib/request-url.ts');
    $o['zip_host_allowlist'] = $req2 !== '' && strpos($req2, 'hostAllowed') !== false && strpos($req2, 'APP_ALLOWED_HOSTS') !== false;
    $cls2 = (string)$zip->getFromName('noor-system/src/app/actions/classes.ts');
    $o['zip_class_idor'] = $cls2 !== '' && strpos($cls2, 'eq(classSessions.classId, classId)') !== false;
    $mgm2 = (string)$zip->getFromName('noor-system/src/app/actions/management.ts');
    $o['zip_mgmt_scope'] = $mgm2 !== '' && strpos($mgm2, 'staffTargetScope') !== false;"""
assert c.count(old) == 1, "zip security gates"
c = c.replace(old, new)

old = "    if (!$emptyPatch && !($o['zip_messaging_strip'] && $o['zip_messaging_kvngr'] && $o['zip_build_id'] && $o['zip_standalone_version'] === '{VERSION}' && $o['zip_top_version'] === '{VERSION}')) throw new Exception('patch gate fail');"
new = "    if (!$emptyPatch && !($o['zip_messaging_strip'] && $o['zip_auth_mfa_gate'] && $o['zip_login_enroll'] && $o['zip_host_allowlist'] && $o['zip_class_idor'] && $o['zip_mgmt_scope'] && $o['zip_build_id'] && $o['zip_standalone_version'] === '{VERSION}' && $o['zip_top_version'] === '{VERSION}')) throw new Exception('patch gate fail');"
assert c.count(old) == 1, "zip gate condition"
c = c.replace(old, new)

# گیت دیسک تازهٔ امنیتی + شرط ok
old = "    $o['disk_messaging_strip'] = strpos((string)@file_get_contents($APP . '/src/lib/messaging.ts'), 'stripWebotpLine') !== false && strpos((string)@file_get_contents($APP . '/src/lib/messaging.ts'), 'isWebotpRejection') !== false;"
new = """    $o['disk_messaging_strip'] = strpos((string)@file_get_contents($APP . '/src/lib/messaging.ts'), 'stripWebotpLine') !== false && strpos((string)@file_get_contents($APP . '/src/lib/messaging.ts'), 'isWebotpRejection') !== false;
    $o['disk_auth_mfa_gate'] = strpos((string)@file_get_contents($APP . '/src/lib/auth.ts'), 'mfa-setup') !== false;
    $o['disk_login_enroll'] = strpos((string)@file_get_contents($APP . '/src/app/actions/auth.ts'), 'mfa_enrollment_started') !== false;
    $o['disk_host_allowlist'] = strpos((string)@file_get_contents($APP . '/src/lib/request-url.ts'), 'APP_ALLOWED_HOSTS') !== false;
    $o['disk_mgmt_scope'] = strpos((string)@file_get_contents($APP . '/src/app/actions/management.ts'), 'staffTargetScope') !== false;"""
assert c.count(old) == 1, "disk security gates"
c = c.replace(old, new)

old = " && $o['disk_messaging_strip']"
new = " && $o['disk_messaging_strip'] && $o['disk_auth_mfa_gate'] && $o['disk_login_enroll'] && $o['disk_host_allowlist'] && $o['disk_mgmt_scope']"
assert c.count(old) == 1, "ok condition"
c = c.replace(old, new)
open(p, "w").write(c)

# ---------- اسلیم: گیت‌های امنیتی ----------
p2 = f"{D}/scripts/build-slim-package-2310.sh"
c2 = open(p2).read()
old = '''echo "=== 2.30.2 code gates: sms webotp fallback ==="'''
new = '''echo "=== 2.31.0 code gates: security hardening ==="
grep -c "mfaRequiredForAccount" noor-system/src/lib/mfa.ts >/dev/null && echo "MFA GATE OK"
grep -c "hostAllowed" noor-system/src/lib/request-url.ts >/dev/null && echo "HOST ALLOWLIST OK"
grep -c "staffTargetScope" noor-system/src/app/actions/management.ts >/dev/null && echo "MGMT SCOPE OK"
echo "=== 2.30.2 code gates: sms webotp fallback ==="'''
assert c2.count(old) == 1, "slim gates"
c2 = c2.replace(old, new)
open(p2, "w").write(c2)

for f in ["scripts/deploy-2210/md5-host-2310.py", "scripts/deploy-2210/build-patch-2310.py", "scripts/deploy-2210/fileman-patch-2310.py"]:
    os.system(f"python3 -m py_compile {D}/{f}")
os.system(f"chmod +x {D}/scripts/deploy-2310.sh {D}/scripts/build-slim-package-2310.sh")
print("2310 tooling ready")
