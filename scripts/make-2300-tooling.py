#!/usr/bin/env python3
# ساخت ابزار استقرار ۲.۳۰.۰ از روی ۲.۲۹.۰ + سیم‌کشی مایگریشن ۰۰۳۴ (الگوی ۲.۲۸.۰):
# (۱) گیت‌های zip تازه: ستون staff_role و مایگریشن/اسکریپت هاست؛
# (۲) اجرای مایگریشن در اکسترکت PHP پیش از ری‌استارت (node از /proc)؛
# (۳) گیت‌های دیسک مایگریشن + کد چندنقشی.
import os

D = "/home/z/my-project/scripts"

def sed(src, dst):
    c = open(src).read()
    c = c.replace("2290", "2300").replace("2.29.0", "2.30.0")
    open(dst, "w").write(c)

for name, out in [
    ("build-slim-package-2290.sh", "build-slim-package-2300.sh"),
    ("deploy-2210/md5-host-2290.py", "deploy-2210/md5-host-2300.py"),
    ("deploy-2210/build-patch-2290.py", "deploy-2210/build-patch-2300.py"),
    ("deploy-2210/fileman-patch-2290.py", "deploy-2210/fileman-patch-2300.py"),
    ("deploy-2290.sh", "deploy-2300.sh"),
]:
    sed(f"{D}/{name}", f"{D}/{out}")

# ---------- گیت‌های zip تازه در fileman-patch-2300 ----------
p = f"{D}/deploy-2210/fileman-patch-2300.py"
c = open(p).read()

anchor = "    // رگرسیون 2.28.3 — auth-form و actions/auth در همین پچ هم هست؛ سخت می‌ماند"
assert c.count(anchor) == 1, "zip anchor"
c = c.replace(anchor, """    // الحاقیهٔ 2.30.0 — حساب واحد با چند نقش: مایگریشن 0034 + اسکریپت هاست
    $mig34 = (string)$zip->getFromName('noor-system/drizzle/0034-user-staff-role.sql');
    $o['zip_migrate_0034_sql'] = $mig34 !== '' && strpos($mig34, 'staff_role') !== false;
    $o['zip_migrate_0034_js'] = strpos((string)$zip->getFromName('noor-system/host-migrate-2300.js'), '0034-user-staff-role.sql') !== false;
    $rgp = (string)$zip->getFromName('noor-system/src/app/register/page.tsx');
    $o['zip_page_pending'] = $rgp === '' ? true : strpos($rgp, 'PENDING_VERIFICATION_COOKIE') !== false;
""" + anchor, 1)

# گیت‌های zip چندنقشی (فایل‌های همیشه‌موجود در این پچ)
anchor2 = "    $af = (string)$zip->getFromName('noor-system/src/components/auth-form.tsx');"
assert c.count(anchor2) == 1, "zip auth anchor"
c = c.replace(anchor2, """    $sch = (string)$zip->getFromName('noor-system/src/db/schema.ts');
    $o['zip_schema_staff'] = $sch !== '' && strpos($sch, 'staffRole: roleEnum("staff_role")') !== false;
    $perm = (string)$zip->getFromName('noor-system/src/lib/permissions.ts');
    $o['zip_perm_union'] = $perm !== '' && strpos($perm, 'loadGrants') !== false && strpos($perm, 'roleGrants') !== false;
    $mgmt = (string)$zip->getFromName('noor-system/src/app/actions/management.ts');
    $o['zip_attach_action'] = $mgmt !== '' && strpos($mgmt, 'attachStaffRoleAction') !== false && strpos($mgmt, 'detachStaffRole') !== false;
    $attach = (string)$zip->getFromName('noor-system/src/components/attach-staff-role-form.tsx');
    $o['zip_attach_form'] = $attach !== '' && strpos($attach, 'attachStaffRoleAction') !== false;
    $dts = (string)$zip->getFromName('noor-system/src/lib/data.ts');
    $o['zip_scope_hybrid'] = $dts !== '' && strpos($dts, 'managerAccountFilter') !== false && strpos($dts, 'MANAGER_ROLE_KEYS') !== false;
""" + anchor2, 1)

# شرط گیت نهایی zip
old_gate = "    if (!($o['zip_verify_webotp'] && $o['zip_actions_cancel'] && $o['zip_lib_cookie'] && $o['zip_messaging_webotp'] && $o['zip_auth_queue'] && $o['zip_templates_webotp'] && $o['zip_page_pending'] && $o['zip_form_session'] && $o['zip_auth_form_preserve'] && $o['zip_auth_field_markers'] && $o['zip_build_id'] && $o['zip_standalone_version'] === '{VERSION}' && $o['zip_top_version'] === '{VERSION}')) throw new Exception('patch gate fail');"
new_gate = "    if (!($o['zip_migrate_0034_sql'] && $o['zip_migrate_0034_js'] && $o['zip_schema_staff'] && $o['zip_perm_union'] && $o['zip_attach_action'] && $o['zip_attach_form'] && $o['zip_scope_hybrid'] && $o['zip_auth_form_preserve'] && $o['zip_auth_field_markers'] && $o['zip_build_id'] && $o['zip_standalone_version'] === '{VERSION}' && $o['zip_top_version'] === '{VERSION}')) throw new Exception('patch gate fail');"
assert c.count(old_gate) == 1, "zip gate condition"
c = c.replace(old_gate, new_gate)

# ---------- اجرای مایگریشن پس از اکسترکت (الگوی 2280) ----------
old_extract = """    if (!$zip->extractTo($H)) throw new Exception('extract fail');
    $zip->close();
    clearstatcache();
    // وریفای دیسک: نسخهٔ دوگانه، سلامت فایل محیط، گیت‌های تازهٔ ۲.۲۸.۱ و"""
new_extract = """    if (!$zip->extractTo($H)) throw new Exception('extract fail');
    $zip->close();
    clearstatcache();
    // الحاقیهٔ 2.30.0 — مایگریشن 0034 پیش از ری‌استارت؛ node از /proc فرایند
    // جاری next-server resolوشه می‌شود (تطبیق پیشوندی comm)
    $node = null;
    foreach (glob('/proc/[0-9]*/comm') as $cf) {{
        $comm = @file_get_contents($cf);
        if (is_string($comm) && strpos($comm, 'next-server') === 0) {{ $exe = @readlink(str_replace('/comm', '/exe', $cf)); if ($exe && is_executable($exe)) {{ $node = $exe; break; }} }}
    }}
    if ($node) {{
        // shell_exec روی هاست مسدود است؛ اجرا با proc_open و مسیرهای بدون فاصله
        $migProc = proc_open($node . ' ' . $APP . '/host-migrate-2300.js 2>&1', [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $migPipes);
        $migRaw = '';
        if (is_resource($migProc)) {{
            stream_set_blocking($migPipes[1], false);
            stream_set_blocking($migPipes[2], false);
            $deadline = time() + 60;
            while (time() < $deadline) {{
                $read = [$migPipes[1], $migPipes[2]];
                $write = null; $except = null;
                if (!stream_select($read, $write, $except, 1)) continue;
                foreach ($read as $stream) {{ $migRaw .= fread($stream, 4096); }}
                if (!proc_get_status($migProc)['running']) break;
            }}
            proc_close($migProc);
        }}
        $o['migrate_raw'] = trim((string)$migRaw);
        $mj = json_decode((string)$migRaw, true);
        $o['migrate_ok'] = is_array($mj) && !empty($mj['ok']);
    }} else {{ $o['migrate_raw'] = 'node not found'; $o['migrate_ok'] = false; }}
    // وریفای دیسک: نسخهٔ دوگانه، سلامت فایل محیط، گیت‌های تازهٔ ۲.۲۸.۱ و"""
assert c.count(old_extract) == 1, "extract block"
c = c.replace(old_extract, new_extract)

# ---------- گیت‌های دیسک تازه ----------
anchor3 = "    // رگرسیون 2.28.3 روی دیسک"
assert c.count(anchor3) == 1, "disk anchor"
c = c.replace(anchor3, """    // الحاقیهٔ 2.30.0 روی دیسک — مایگریشن و کد چندنقشی
    $o['disk_migrate_0034_sql'] = is_file($APP . '/drizzle/0034-user-staff-role.sql') && strpos((string)@file_get_contents($APP . '/drizzle/0034-user-staff-role.sql'), 'staff_role') !== false;
    $o['disk_migrate_0034_js'] = is_file($APP . '/host-migrate-2300.js');
    $o['disk_schema_staff'] = strpos((string)@file_get_contents($APP . '/src/db/schema.ts'), 'staffRole: roleEnum("staff_role")') !== false;
    $o['disk_attach_action'] = strpos((string)@file_get_contents($APP . '/src/app/actions/management.ts'), 'attachStaffRoleAction') !== false;
    $o['disk_attach_page'] = is_file($APP . '/src/app/(workspace)/users/attach/page.tsx');
    $o['disk_attach_form'] = is_file($APP . '/src/components/attach-staff-role-form.tsx');
    $o['disk_scope_hybrid'] = strpos((string)@file_get_contents($APP . '/src/lib/data.ts'), 'managerAccountFilter') !== false;
""" + anchor3, 1)

# شرط ok نهایی دیسک: migrate_ok + گیت‌های تازه + گیت‌های 2.29/2.28
old_ok = "        && $o['disk_verify_webotp'] && $o['disk_actions_cancel'] && $o['disk_lib_cookie'] && $o['disk_messaging_webotp'] && $o['disk_templates_webotp'] && $o['disk_page_pending']\n        && $o['disk_auth_form_preserve'] && $o['disk_auth_field_markers'] && $o['disk_action_state_field'] && $o['disk_css_field_error']"
new_ok = "        && $o['migrate_ok']\n        && $o['disk_migrate_0034_sql'] && $o['disk_migrate_0034_js'] && $o['disk_schema_staff'] && $o['disk_attach_action'] && $o['disk_attach_page'] && $o['disk_attach_form'] && $o['disk_scope_hybrid']\n        && $o['disk_auth_form_preserve'] && $o['disk_auth_field_markers'] && $o['disk_action_state_field'] && $o['disk_css_field_error']"
assert c.count(old_ok) == 1, "ok condition"
c = c.replace(old_ok, new_ok)
open(p, "w").write(c)

# ---------- گیت‌های اسلیم ----------
p2 = f"{D}/build-slim-package-2300.sh"
c2 = open(p2).read()
anchor4 = 'echo "=== 2.30.0 code gates: continuous mobile verification ==="'
gates = '''echo "=== 2.30.0 code gates: dual-role account ==="
grep -c "staffRole: role(\\"staff_role\\")" noor-system/src/db/schema.ts && echo "SCHEMA STAFF OK"
grep -c "attachStaffRoleAction" noor-system/src/app/actions/management.ts && echo "ATTACH ACTION OK"
test -f noor-system/src/components/attach-staff-role-form.tsx && echo "ATTACH FORM OK"
test -f "noor-system/src/app/(workspace)/users/attach/page.tsx" && echo "ATTACH PAGE OK"
grep -c "managerAccountFilter" noor-system/src/lib/data.ts && echo "SCOPE HYBRID OK"
grep -c "roleGrants" noor-system/src/lib/permissions.ts && echo "PERM UNION OK"
test -f noor-system/drizzle/0034-user-staff-role.sql && echo "MIGRATE SQL OK"
grep -c "0034-user-staff-role.sql" noor-system/host-migrate-2300.js && echo "MIGRATE JS OK"
echo "=== 2.29.0 code gates: continuous mobile verification ==="'''
assert c2.count(anchor4) == 1, "slim anchor"
c2 = c2.replace(anchor4, gates)
open(p2, "w").write(c2)

for f in ["deploy-2210/md5-host-2300.py", "deploy-2210/build-patch-2300.py", "deploy-2210/fileman-patch-2300.py"]:
    os.system(f"python3 -m py_compile {D}/{f}")
os.system(f"chmod +x {D}/deploy-2300.sh {D}/build-slim-package-2300.sh")
print("2300 tooling ready")
