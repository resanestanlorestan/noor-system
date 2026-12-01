#!/usr/bin/env python3
# ساخت ابزار استقرار ۲.۳۰.۱ از روی ۲.۳۰.۰ + سیم‌کشی مایگریشن ۰۰۳۵ (نام استاد رویداد):
# (۱) گیت‌های zip تازه: ستون teacher_name و مایگریشن/اسکریپت هاست؛
# (۲) اجرای مایگریشن در اکسترکت PHP پیش از ری‌استارت (همان الگوی ۲.۳۰.۰)؛
# (۳) گیت‌های دیسک مایگریشن + رگرسیون چندنقشیِ ۲.۳۰.۰ روی دیسک.
import os

D = "/home/z/my-project/scripts"

def sed(src, dst):
    c = open(src).read()
    c = c.replace("2300", "2301").replace("2.30.0", "2.30.1")
    open(dst, "w").write(c)

for name, out in [
    ("build-slim-package-2300.sh", "build-slim-package-2301.sh"),
    ("deploy-2210/md5-host-2300.py", "deploy-2210/md5-host-2301.py"),
    ("deploy-2210/build-patch-2300.py", "deploy-2210/build-patch-2301.py"),
    ("deploy-2210/fileman-patch-2300.py", "deploy-2210/fileman-patch-2301.py"),
    ("deploy-2300.sh", "deploy-2301.sh"),
]:
    sed(f"{D}/{name}", f"{D}/{out}")

# ---------- fileman-patch-2301: گیت‌های ۰۰۳۴ → ۰۰۳۵ و کد تازه ----------
p = f"{D}/deploy-2210/fileman-patch-2301.py"
c = open(p).read()

# ۱) گیت zip مایگریشن: 0034/staff_role → 0035/teacher_name
old = """    // الحاقیهٔ 2.30.1 — حساب واحد با چند نقش: مایگریشن 0034 + اسکریپت هاست
    $mig34 = (string)$zip->getFromName('noor-system/drizzle/0034-user-staff-role.sql');
    $o['zip_migrate_0034_sql'] = $mig34 !== '' && strpos($mig34, 'staff_role') !== false;
    $o['zip_migrate_0034_js'] = strpos((string)$zip->getFromName('noor-system/host-migrate-2301.js'), '0034-user-staff-role.sql') !== false;"""
new = """    // الحاقیهٔ 2.30.1 — نام استاد رویداد: مایگریشن 0035 + اسکریپت هاست
    // (پچ تفاوتی است؛ مایگریشن 0034 در پچ نیست و روی دیسک هاست موجود است)
    $mig35 = (string)$zip->getFromName('noor-system/drizzle/0035-event-teacher-name.sql');
    $o['zip_migrate_0035_sql'] = $mig35 !== '' && strpos($mig35, 'teacher_name') !== false;
    $o['zip_migrate_0035_js'] = strpos((string)$zip->getFromName('noor-system/host-migrate-2301.js'), '0035-event-teacher-name.sql') !== false;"""
assert c.count(old) == 1, "zip migrate gates"
c = c.replace(old, new)

# ۲) گیت‌های zip کد ۲.۳۰.۰ → کد ۲.۳۰.۱ (فایل‌های این پچ)
old = """    $sch = (string)$zip->getFromName('noor-system/src/db/schema.ts');
    $o['zip_schema_staff'] = $sch !== '' && strpos($sch, 'staffRole: roleEnum("staff_role")') !== false;
    $perm = (string)$zip->getFromName('noor-system/src/lib/permissions.ts');
    $o['zip_perm_union'] = $perm !== '' && strpos($perm, 'loadGrants') !== false && strpos($perm, 'roleGrants') !== false;
    $mgmt = (string)$zip->getFromName('noor-system/src/app/actions/management.ts');
    $o['zip_attach_action'] = $mgmt !== '' && strpos($mgmt, 'attachStaffRoleAction') !== false && strpos($mgmt, 'detachStaffRole') !== false;
    $attach = (string)$zip->getFromName('noor-system/src/components/attach-staff-role-form.tsx');
    $o['zip_attach_form'] = $attach !== '' && strpos($attach, 'attachStaffRoleAction') !== false;
    $dts = (string)$zip->getFromName('noor-system/src/lib/data.ts');
    $o['zip_scope_hybrid'] = $dts !== '' && strpos($dts, 'managerAccountFilter') !== false && strpos($dts, 'MANAGER_ROLE_KEYS') !== false;"""
new = """    $sch = (string)$zip->getFromName('noor-system/src/db/schema.ts');
    $o['zip_schema_teacher'] = $sch !== '' && strpos($sch, 'teacher_name') !== false;
    $evts = (string)$zip->getFromName('noor-system/src/app/actions/events.ts');
    $o['zip_event_action'] = $evts !== '' && strpos($evts, 'teacherName') !== false;
    $evf = (string)$zip->getFromName('noor-system/src/components/event-forms.tsx');
    $o['zip_event_form'] = $evf !== '' && strpos($evf, 'teacherName') !== false;
    $evp = (string)$zip->getFromName('noor-system/src/app/(workspace)/events/page.tsx');
    $o['zip_event_page'] = $evp !== '' && strpos($evp, 'GraduationCap') !== false;
    $tts = (string)$zip->getFromName('noor-system/src/lib/tehran-time.ts');
    $o['zip_shared_time'] = $tts !== '' && strpos($tts, 'tehranLocalInput') !== false;"""
assert c.count(old) == 1, "zip code gates"
c = c.replace(old, new)

# ۳) شرط گیت نهایی zip
old = "    if (!($o['zip_migrate_0034_sql'] && $o['zip_migrate_0034_js'] && $o['zip_schema_staff'] && $o['zip_perm_union'] && $o['zip_attach_action'] && $o['zip_attach_form'] && $o['zip_scope_hybrid'] && $o['zip_build_id'] && $o['zip_standalone_version'] === '{VERSION}' && $o['zip_top_version'] === '{VERSION}')) throw new Exception('patch gate fail');"
new = "    if (!($o['zip_migrate_0035_sql'] && $o['zip_migrate_0035_js'] && $o['zip_schema_teacher'] && $o['zip_event_action'] && $o['zip_event_form'] && $o['zip_event_page'] && $o['zip_shared_time'] && $o['zip_build_id'] && $o['zip_standalone_version'] === '{VERSION}' && $o['zip_top_version'] === '{VERSION}')) throw new Exception('patch gate fail');"
assert c.count(old) == 1, "zip gate condition"
c = c.replace(old, new)

# ۴) اسکریپت مایگریشن در اکسترکت: host-migrate-2301 + 0035
old = "$migProc = proc_open($node . ' ' . $APP . '/host-migrate-2301.js 2>&1', [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $migPipes);"
assert c.count(old) == 1, "migrate proc already renamed by sed"
# کامنت بالای بلاک مایگریشن (متن پس از sed)
old = "    // الحاقیهٔ 2.30.1 — مایگریشن 0034 پیش از ری‌استارت؛ node از /proc فرایند"
new = "    // الحاقیهٔ 2.30.1 — مایگریشن 0035 پیش از ری‌استارت؛ node از /proc فرایند"
assert c.count(old) == 1, "migrate comment"
c = c.replace(old, new)

# ۵) گیت‌های دیسک: ۰۰۳۴ → رگرسیون دیسکی (فایل روی هاست هست) + تازه‌های ۰۰۳۵
old = """    // الحاقیهٔ 2.30.1 روی دیسک — مایگریشن و کد چندنقشی
    $o['disk_migrate_0034_sql'] = is_file($APP . '/drizzle/0034-user-staff-role.sql') && strpos((string)@file_get_contents($APP . '/drizzle/0034-user-staff-role.sql'), 'staff_role') !== false;
    $o['disk_migrate_0034_js'] = is_file($APP . '/host-migrate-2301.js');"""
new = """    // الحاقیهٔ 2.30.1 روی دیسک — مایگریشن و کد نام استاد + رگرسیون دیسکی 2.30.0
    $o['disk_migrate_0034_sql'] = is_file($APP . '/drizzle/0034-user-staff-role.sql') && strpos((string)@file_get_contents($APP . '/drizzle/0034-user-staff-role.sql'), 'staff_role') !== false;
    $o['disk_migrate_0035_sql'] = is_file($APP . '/drizzle/0035-event-teacher-name.sql') && strpos((string)@file_get_contents($APP . '/drizzle/0035-event-teacher-name.sql'), 'teacher_name') !== false;
    $o['disk_migrate_0035_js'] = is_file($APP . '/host-migrate-2301.js');"""
assert c.count(old) == 1, "disk gates"
c = c.replace(old, new)

# ۶) شرط ok نهایی دیسک: گیت‌های تازهٔ ۰۰۳۵ + حفظ رگرسیون‌های قبلی
old = "        && $o['disk_migrate_0034_sql'] && $o['disk_migrate_0034_js'] && $o['disk_schema_staff'] && $o['disk_attach_action'] && $o['disk_attach_page'] && $o['disk_attach_form'] && $o['disk_scope_hybrid']"
new = "        && $o['disk_migrate_0034_sql'] && $o['disk_migrate_0035_sql'] && $o['disk_migrate_0035_js'] && $o['disk_schema_staff'] && $o['disk_attach_action'] && $o['disk_attach_page'] && $o['disk_attach_form'] && $o['disk_scope_hybrid'] && $o['disk_schema_teacher'] && $o['disk_event_page_teacher']"
assert c.count(old) == 1, "ok condition"
c = c.replace(old, new)

# گیت‌های دیسک کد تازه (بعد از disk_scope_hybrid)
old = "    $o['disk_scope_hybrid'] = strpos((string)@file_get_contents($APP . '/src/lib/data.ts'), 'managerAccountFilter') !== false;"
new = """    $o['disk_scope_hybrid'] = strpos((string)@file_get_contents($APP . '/src/lib/data.ts'), 'managerAccountFilter') !== false;
    $o['disk_schema_teacher'] = strpos((string)@file_get_contents($APP . '/src/db/schema.ts'), 'teacher_name') !== false;
    $o['disk_event_page_teacher'] = strpos((string)@file_get_contents($APP . '/src/app/(workspace)/events/page.tsx'), 'GraduationCap') !== false;"""
assert c.count(old) == 1, "disk code gates"
c = c.replace(old, new)
open(p, "w").write(c)

# ---------- اسلیم: گیت‌های ۲.۳۰.۰ → تازه + رگرسیون ----------
p2 = f"{D}/build-slim-package-2301.sh"
c2 = open(p2).read()
old = '''echo "=== 2.30.1 code gates: dual-role account ==="
grep -c 'staffRole: roleEnum("staff_role")' noor-system/src/db/schema.ts && echo "SCHEMA STAFF OK"
grep -c "attachStaffRoleAction" noor-system/src/app/actions/management.ts && echo "ATTACH ACTION OK"
test -f noor-system/src/components/attach-staff-role-form.tsx && echo "ATTACH FORM OK"
test -f "noor-system/src/app/(workspace)/users/attach/page.tsx" && echo "ATTACH PAGE OK"
grep -c "managerAccountFilter" noor-system/src/lib/data.ts && echo "SCOPE HYBRID OK"
grep -c "roleGrants" noor-system/src/lib/permissions.ts && echo "PERM UNION OK"
test -f noor-system/drizzle/0034-user-staff-role.sql && echo "MIGRATE SQL OK"
grep -c "0034-user-staff-role.sql" noor-system/host-migrate-2301.js && echo "MIGRATE JS OK"'''
new = '''echo "=== 2.30.1 code gates: event teacher name ==="
grep -c 'teacher_name' noor-system/src/db/schema.ts && echo "SCHEMA TEACHER OK"
grep -c "teacherName" noor-system/src/app/actions/events.ts && echo "EVENT ACTION OK"
grep -c "teacherName" noor-system/src/components/event-forms.tsx && echo "EVENT FORM OK"
grep -c "GraduationCap" "noor-system/src/app/(workspace)/events/page.tsx" && echo "EVENT PAGE OK"
test -f noor-system/src/lib/tehran-time.ts && echo "SHARED TIME OK"
test -f noor-system/drizzle/0035-event-teacher-name.sql && echo "MIGRATE SQL OK"
grep -c "0035-event-teacher-name.sql" noor-system/host-migrate-2301.js && echo "MIGRATE JS OK"
echo "=== 2.30.0 regression gates: dual-role account ==="
grep -c 'staffRole: roleEnum("staff_role")' noor-system/src/db/schema.ts && echo "SCHEMA STAFF OK"
grep -c "attachStaffRoleAction" noor-system/src/app/actions/management.ts && echo "ATTACH ACTION OK"
test -f noor-system/src/components/attach-staff-role-form.tsx && echo "ATTACH FORM OK"
test -f noor-system/drizzle/0034-user-staff-role.sql && echo "MIGRATE 0034 SQL OK"'''
assert c2.count(old) == 1, "slim gates"
c2 = c2.replace(old, new)
open(p2, "w").write(c2)

for f in ["deploy-2210/md5-host-2301.py", "deploy-2210/build-patch-2301.py", "deploy-2210/fileman-patch-2301.py"]:
    os.system(f"python3 -m py_compile {D}/{f}")
os.system(f"chmod +x {D}/deploy-2301.sh {D}/build-slim-package-2301.sh")
print("2301 tooling ready")
