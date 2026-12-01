#!/usr/bin/env python3
# ساخت ابزار استقرار ۲.۳۰.۲ از روی ۲.۳۰.۱ — پچ کدمحور بدون مایگریشن تازه:
# (۱) گیت‌های zip تازه: کد بازگشت WebOTP (stripWebotpLine/isWebotpRejection) در messaging؛
# (۲) گیت‌های zip مایگریشن/کد ۲.۳۰.۱ به گیت دیسک واگذار می‌شوند (فایل‌ها در این پچ نیستند)؛
# (۳) گیت دیسک تازهٔ messaging + حفظ رگرسیون کامل ۲.۲۲ تا ۲.۳۰.۱.
import os

D = "/home/z/my-project"

def sed(src, dst):
    c = open(src).read()
    c = c.replace("2301", "2302").replace("2.30.1", "2.30.2")
    open(dst, "w").write(c)

for name, out in [
    ("scripts/build-slim-package-2301.sh", "scripts/build-slim-package-2302.sh"),
    ("scripts/deploy-2210/md5-host-2301.py", "scripts/deploy-2210/md5-host-2302.py"),
    ("scripts/deploy-2210/build-patch-2301.py", "scripts/deploy-2210/build-patch-2302.py"),
    ("scripts/deploy-2210/fileman-patch-2301.py", "scripts/deploy-2210/fileman-patch-2302.py"),
    ("scripts/deploy-2301.sh", "scripts/deploy-2302.sh"),
]:
    sed(f"{D}/{name}", f"{D}/{out}")

# ---------- fileman-patch-2302 ----------
p = f"{D}/scripts/deploy-2210/fileman-patch-2302.py"
c = open(p).read()

# ۱) گیت‌های zip: مایگریشن/کد ۲.۳۰.۱ → رگرسیون دیسکی؛ گیت‌های تازهٔ messaging
old = """    // الحاقیهٔ 2.30.2 — نام استاد رویداد: مایگریشن 0035 + اسکریپت هاست
    // (پچ تفاوتی است؛ مایگریشن 0034 در پچ نیست و روی دیسک هاست موجود است)
    $mig35 = (string)$zip->getFromName('noor-system/drizzle/0035-event-teacher-name.sql');
    $o['zip_migrate_0035_sql'] = $mig35 !== '' && strpos($mig35, 'teacher_name') !== false;
    $o['zip_migrate_0035_js'] = strpos((string)$zip->getFromName('noor-system/host-migrate-2302.js'), '0035-event-teacher-name.sql') !== false;"""
new = """    // الحاقیهٔ 2.30.2 — اصلاح پیامک کد تأیید: بازگشت بدون خط WebOTP
    // (پچ تفاوتی است؛ مایگریشن 0035 و host-migrate-2302 در این پچ نیستند — گیت دیسک)
    $msg2 = (string)$zip->getFromName('noor-system/src/lib/messaging.ts');
    $o['zip_messaging_strip'] = $msg2 !== '' && strpos($msg2, 'stripWebotpLine') !== false && strpos($msg2, 'isWebotpRejection') !== false;
    $o['zip_messaging_kvngr'] = $msg2 !== '' && strpos($msg2, 'sendSmsViaKavenegar') !== false && strpos($msg2, 'WEBOTP_LINE_RE') !== false;"""
assert c.count(old) == 1, "zip migrate gates"
c = c.replace(old, new)

# ۲) گیت‌های zip کد ۲.۳۰.۱ (اسکیما/اکشن/فرم/صفحه/زمان) → رگرسیون دیسکی؛ فقط build_id/نسخه بماند
old = """    $sch = (string)$zip->getFromName('noor-system/src/db/schema.ts');
    $o['zip_schema_teacher'] = $sch !== '' && strpos($sch, 'teacher_name') !== false;
    $evts = (string)$zip->getFromName('noor-system/src/app/actions/events.ts');
    $o['zip_event_action'] = $evts !== '' && strpos($evts, 'teacherName') !== false;
    $evf = (string)$zip->getFromName('noor-system/src/components/event-forms.tsx');
    $o['zip_event_form'] = $evf !== '' && strpos($evf, 'teacherName') !== false;
    $evp = (string)$zip->getFromName('noor-system/src/app/(workspace)/events/page.tsx');
    $o['zip_event_page'] = $evp !== '' && strpos($evp, 'GraduationCap') !== false;
    $tts = (string)$zip->getFromName('noor-system/src/lib/tehran-time.ts');
    $o['zip_shared_time'] = $tts !== '' && strpos($tts, 'tehranLocalInput') !== false;"""
new = """    // کد ۲.۳۰.۱ در این پچ تغییر نکرده است؛ رگرسیونش روی دیسک سنجیده می‌شود"""
assert c.count(old) == 1, "zip code gates"
c = c.replace(old, new)

# ۳) شرط گیت نهایی zip
old = "    if (!($o['zip_migrate_0035_sql'] && $o['zip_migrate_0035_js'] && $o['zip_schema_teacher'] && $o['zip_event_action'] && $o['zip_event_form'] && $o['zip_event_page'] && $o['zip_shared_time'] && $o['zip_build_id'] && $o['zip_standalone_version'] === '{VERSION}' && $o['zip_top_version'] === '{VERSION}')) throw new Exception('patch gate fail');"
new = "    if (!($o['zip_messaging_strip'] && $o['zip_messaging_kvngr'] && $o['zip_build_id'] && $o['zip_standalone_version'] === '{VERSION}' && $o['zip_top_version'] === '{VERSION}')) throw new Exception('patch gate fail');"
assert c.count(old) == 1, "zip gate condition"
c = c.replace(old, new)

# ۴) حذف بلاک اجرای مایگریشن در اکسترکت (پچ بدون مایگریشن تازه) — اسپلایس لنگری
c = c.replace("    // الحاقیهٔ 2.30.2 — مایگریشن 0034 پیش از ری‌استارت؛ node از /proc فرایند",
              "    // الحاقیهٔ 2.30.2 — بدون مایگریشن تازه؛ ری‌استارت با node از /proc فرایند", 1)
start = c.find("    if ($node) {{")
end = c.find("    }} else {{ $o['migrate_raw'] = 'node not found'; $o['migrate_ok'] = false; }}")
assert start > 0 and end > start and c.count("    if ($node) {{") == 1, "migrate anchors"
end += len("    }} else {{ $o['migrate_raw'] = 'node not found'; $o['migrate_ok'] = false; }}")
c = c[:start] + "    if ($node) {{ $o['migrate_ok'] = true; $o['migrate_raw'] = 'no migration in 2.30.2'; }} else {{ $o['migrate_raw'] = 'node not found'; $o['migrate_ok'] = false; }}" + c[end:]

# ۵) گیت‌های دیسک: رگرسیون ۲.۳۰.۱ (فایل‌ها روی هاست) + گیت تازهٔ messaging
old = """    $o['disk_migrate_0034_sql'] = is_file($APP . '/drizzle/0034-user-staff-role.sql') && strpos((string)@file_get_contents($APP . '/drizzle/0034-user-staff-role.sql'), 'staff_role') !== false;
    $o['disk_migrate_0035_sql'] = is_file($APP . '/drizzle/0035-event-teacher-name.sql') && strpos((string)@file_get_contents($APP . '/drizzle/0035-event-teacher-name.sql'), 'teacher_name') !== false;
    $o['disk_migrate_0035_js'] = is_file($APP . '/host-migrate-2302.js');"""
new = """    $o['disk_migrate_0034_sql'] = is_file($APP . '/drizzle/0034-user-staff-role.sql') && strpos((string)@file_get_contents($APP . '/drizzle/0034-user-staff-role.sql'), 'staff_role') !== false;
    $o['disk_migrate_0035_sql'] = is_file($APP . '/drizzle/0035-event-teacher-name.sql') && strpos((string)@file_get_contents($APP . '/drizzle/0035-event-teacher-name.sql'), 'teacher_name') !== false;
    $o['disk_migrate_0035_js'] = is_file($APP . '/host-migrate-2302.js');
    $o['disk_messaging_strip'] = strpos((string)@file_get_contents($APP . '/src/lib/messaging.ts'), 'stripWebotpLine') !== false && strpos((string)@file_get_contents($APP . '/src/lib/messaging.ts'), 'isWebotpRejection') !== false;"""
assert c.count(old) == 1, "disk gates"
c = c.replace(old, new)

# ۶) شرط ok دیسک: گیت تازهٔ messaging
old = "        && $o['disk_migrate_0034_sql'] && $o['disk_migrate_0035_sql'] && $o['disk_migrate_0035_js'] && $o['disk_schema_staff'] && $o['disk_attach_action'] && $o['disk_attach_page'] && $o['disk_attach_form'] && $o['disk_scope_hybrid'] && $o['disk_schema_teacher'] && $o['disk_event_page_teacher']"
new = "        && $o['disk_migrate_0034_sql'] && $o['disk_migrate_0035_sql'] && $o['disk_migrate_0035_js'] && $o['disk_schema_staff'] && $o['disk_attach_action'] && $o['disk_attach_page'] && $o['disk_attach_form'] && $o['disk_scope_hybrid'] && $o['disk_schema_teacher'] && $o['disk_event_page_teacher'] && $o['disk_messaging_strip']"
assert c.count(old) == 1, "ok condition"
c = c.replace(old, new)
open(p, "w").write(c)

# ---------- اسلیم: گیت‌های تازهٔ messaging + رگرسیون ----------
p2 = f"{D}/scripts/build-slim-package-2302.sh"
c2 = open(p2).read()
old = '''echo "=== 2.30.2 code gates: event teacher name ==="'''
new = '''echo "=== 2.30.2 code gates: sms webotp fallback ==="
grep -c "stripWebotpLine" noor-system/src/lib/messaging.ts && echo "SMS STRIP OK"
grep -c "isWebotpRejection" noor-system/src/lib/messaging.ts && echo "SMS REJECTION OK"
echo "=== 2.30.1 code gates: event teacher name ==="'''
assert c2.count(old) == 1, "slim gates"
c2 = c2.replace(old, new)
open(p2, "w").write(c2)

for f in ["scripts/deploy-2210/md5-host-2302.py", "scripts/deploy-2210/build-patch-2302.py", "scripts/deploy-2210/fileman-patch-2302.py"]:
    os.system(f"python3 -m py_compile {D}/{f}")
os.system(f"chmod +x {D}/deploy-2302.sh {D}/build-slim-package-2302.sh")
print("2302 tooling ready")
