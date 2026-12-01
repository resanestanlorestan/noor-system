#!/usr/bin/env python3
# الحاقیهٔ ۲.۲۹.۰ — ساخت ابزار استقرار 2290 از روی 2283 و جای‌گذاری گیت‌های تازه:
# zip سخت: WebOTP/انصراف/کوکی/پیامک/صفحهٔ register/sessionStorage
# zip خالی‌پذیر: گیت‌های 2283 که فایلشان در این پچ نیست (action-state، css)
import re, os

D = "/home/z/my-project/scripts"

def sed(src, dst):
    c = open(src).read()
    c = c.replace("2283", "2290").replace("2.28.3", "2.29.0")
    open(dst, "w").write(c)

for name, out in [
    ("build-slim-package-2283.sh", "build-slim-package-2290.sh"),
    ("deploy-2210/md5-host-2283.py", "deploy-2210/md5-host-2290.py"),
    ("deploy-2210/build-patch-2283.py", "deploy-2210/build-patch-2290.py"),
    ("deploy-2210/fileman-patch-2283.py", "deploy-2210/fileman-patch-2290.py"),
    ("deploy-2283.sh", "deploy-2290.sh"),
]:
    sed(f"{D}/{name}", f"{D}/{out}")

# --- گیت‌های fileman-patch-2290.py ---
p = f"{D}/deploy-2210/fileman-patch-2290.py"
c = open(p).read()

old_zip = """    // گیت‌های سختِ ۲.۲۸.۳ — مدخل‌های تضمینیِ همین پچ
    $af = (string)$zip->getFromName('noor-system/src/components/auth-form.tsx');
    $o['zip_auth_form_preserve'] = $af === '' ? false : strpos($af, 'profiled') !== false && strpos($af, 'setLastState') !== false;
    $acts = (string)$zip->getFromName('noor-system/src/app/actions/auth.ts');
    $o['zip_auth_field_markers'] = $acts === '' ? false : strpos($acts, 'field: "password"') !== false && strpos($acts, 'field: "confirmation"') !== false;
    $asf = (string)$zip->getFromName('noor-system/src/lib/action-state.ts');
    $o['zip_action_state_field'] = $asf === '' ? false : strpos($asf, 'field?: string') !== false;
    $css = (string)$zip->getFromName('noor-system/src/app/workspace.css');
    $o['zip_css_field_error'] = $css === '' ? false : strpos($css, '.form-error.field-error') !== false;"""
new_zip = """    // گیت‌های سختِ 2.29.0 — مدخل‌های تضمینیِ همین پچ (تأیید پیوستهٔ موبایل)
    $mvf = (string)$zip->getFromName('noor-system/src/components/mobile-verify-form.tsx');
    $o['zip_verify_webotp'] = $mvf === '' ? false : strpos($mvf, 'OTPCredential') !== false && strpos($mvf, 'cancelPendingRegistrationAction') !== false;
    $mva = (string)$zip->getFromName('noor-system/src/app/actions/mobile-verification.ts');
    $o['zip_actions_cancel'] = $mva === '' ? false : strpos($mva, 'cancelPendingRegistrationAction') !== false && strpos($mva, 'clearPendingVerificationCookie') !== false;
    $mvl = (string)$zip->getFromName('noor-system/src/lib/mobile-verification.ts');
    $o['zip_lib_cookie'] = $mvl === '' ? false : strpos($mvl, 'PENDING_VERIFICATION_COOKIE') !== false && strpos($mvl, 'setPendingVerificationCookie') !== false;
    $msg = (string)$zip->getFromName('noor-system/src/lib/messaging.ts');
    $o['zip_messaging_webotp'] = $msg === '' ? false : strpos($msg, 'queueMobileVerificationSms') !== false && strpos($msg, 'ensureWebotpLine') !== false;
    $acts = (string)$zip->getFromName('noor-system/src/app/actions/auth.ts');
    $o['zip_auth_queue'] = $acts === '' ? false : strpos($acts, 'queueMobileVerificationSms') !== false && strpos($acts, 'setPendingVerificationCookie') !== false;
    $tpl = (string)$zip->getFromName('noor-system/src/lib/sms-templates.ts');
    $o['zip_templates_webotp'] = $tpl === '' ? false : strpos($tpl, 'webotp') !== false;
    $rgp = (string)$zip->getFromName('noor-system/src/app/register/page.tsx');
    $o['zip_page_pending'] = $rgp === '' ? false : strpos($rgp, 'PENDING_VERIFICATION_COOKIE') !== false && strpos($rgp, 'resolvePendingVerificationToken') !== false;
    $af = (string)$zip->getFromName('noor-system/src/components/auth-form.tsx');
    $o['zip_form_session'] = $af === '' ? false : strpos($af, 'REGISTER_PROFILE_KEY') !== false;
    // رگرسیون 2.28.3 — auth-form و actions/auth در همین پچ هم هست؛ سخت می‌ماند
    $o['zip_auth_form_preserve'] = $af === '' ? false : strpos($af, 'profiled') !== false && strpos($af, 'setLastState') !== false;
    $o['zip_auth_field_markers'] = $acts === '' ? false : strpos($acts, 'field: "password"') !== false && strpos($acts, 'field: "confirmation"') !== false;
    // رگرسیون 2.28.3 — این دو فایل در این پچ نیستند؛ خالی‌پذیر (گیت دیسک سخت است)
    $asf = (string)$zip->getFromName('noor-system/src/lib/action-state.ts');
    $o['zip_action_state_field'] = $asf === '' ? true : strpos($asf, 'field?: string') !== false;
    $css = (string)$zip->getFromName('noor-system/src/app/workspace.css');
    $o['zip_css_field_error'] = $css === '' ? true : strpos($css, '.form-error.field-error') !== false;"""
assert c.count(old_zip) == 1, "zip gates block not found"
c = c.replace(old_zip, new_zip)

old_gate = "    if (!($o['zip_auth_form_preserve'] && $o['zip_auth_field_markers'] && $o['zip_action_state_field'] && $o['zip_css_field_error'] && $o['zip_build_id'] && $o['zip_standalone_version'] === '{VERSION}' && $o['zip_top_version'] === '{VERSION}')) throw new Exception('patch gate fail');"
new_gate = "    if (!($o['zip_verify_webotp'] && $o['zip_actions_cancel'] && $o['zip_lib_cookie'] && $o['zip_messaging_webotp'] && $o['zip_auth_queue'] && $o['zip_templates_webotp'] && $o['zip_page_pending'] && $o['zip_form_session'] && $o['zip_auth_form_preserve'] && $o['zip_auth_field_markers'] && $o['zip_build_id'] && $o['zip_standalone_version'] === '{VERSION}' && $o['zip_top_version'] === '{VERSION}')) throw new Exception('patch gate fail');"
assert c.count(old_gate) == 1, "zip gate condition not found"
c = c.replace(old_gate, new_gate)

old_disk = """    // گیت‌های سخت ۲.۲۸.۳ روی دیسک
    $afD = (string)@file_get_contents($APP . '/src/components/auth-form.tsx');
    $o['disk_auth_form_preserve'] = strpos($afD, 'profiled') !== false && strpos($afD, 'setLastState') !== false;
    $actsD = (string)@file_get_contents($APP . '/src/app/actions/auth.ts');
    $o['disk_auth_field_markers'] = strpos($actsD, 'field: "password"') !== false && strpos($actsD, 'field: "confirmation"') !== false;
    $o['disk_action_state_field'] = strpos((string)@file_get_contents($APP . '/src/lib/action-state.ts'), 'field?: string') !== false;
    $o['disk_css_field_error'] = strpos((string)@file_get_contents($APP . '/src/app/workspace.css'), '.form-error.field-error') !== false;"""
new_disk = """    // گیت‌های سخت 2.29.0 روی دیسک
    $mvfD = (string)@file_get_contents($APP . '/src/components/mobile-verify-form.tsx');
    $o['disk_verify_webotp'] = strpos($mvfD, 'OTPCredential') !== false && strpos($mvfD, 'cancelPendingRegistrationAction') !== false;
    $mvaD = (string)@file_get_contents($APP . '/src/app/actions/mobile-verification.ts');
    $o['disk_actions_cancel'] = strpos($mvaD, 'cancelPendingRegistrationAction') !== false && strpos($mvaD, 'clearPendingVerificationCookie') !== false;
    $mvlD = (string)@file_get_contents($APP . '/src/lib/mobile-verification.ts');
    $o['disk_lib_cookie'] = strpos($mvlD, 'PENDING_VERIFICATION_COOKIE') !== false && strpos($mvlD, 'setPendingVerificationCookie') !== false;
    $msgD = (string)@file_get_contents($APP . '/src/lib/messaging.ts');
    $o['disk_messaging_webotp'] = strpos($msgD, 'queueMobileVerificationSms') !== false && strpos($msgD, 'ensureWebotpLine') !== false;
    $tplD = (string)@file_get_contents($APP . '/src/lib/sms-templates.ts');
    $o['disk_templates_webotp'] = strpos($tplD, 'webotp') !== false;
    $rgpD = (string)@file_get_contents($APP . '/src/app/register/page.tsx');
    $o['disk_page_pending'] = strpos($rgpD, 'PENDING_VERIFICATION_COOKIE') !== false && strpos($rgpD, 'resolvePendingVerificationToken') !== false;
    // رگرسیون 2.28.3 روی دیسک
    $afD = (string)@file_get_contents($APP . '/src/components/auth-form.tsx');
    $o['disk_auth_form_preserve'] = strpos($afD, 'profiled') !== false && strpos($afD, 'setLastState') !== false;
    $actsD = (string)@file_get_contents($APP . '/src/app/actions/auth.ts');
    $o['disk_auth_field_markers'] = strpos($actsD, 'field: "password"') !== false && strpos($actsD, 'field: "confirmation"') !== false;
    $o['disk_action_state_field'] = strpos((string)@file_get_contents($APP . '/src/lib/action-state.ts'), 'field?: string') !== false;
    $o['disk_css_field_error'] = strpos((string)@file_get_contents($APP . '/src/app/workspace.css'), '.form-error.field-error') !== false;"""
assert c.count(old_disk) == 1, "disk gates block not found"
c = c.replace(old_disk, new_disk)

old_ok = "        && $o['disk_auth_form_preserve'] && $o['disk_auth_field_markers'] && $o['disk_action_state_field'] && $o['disk_css_field_error']"
new_ok = "        && $o['disk_verify_webotp'] && $o['disk_actions_cancel'] && $o['disk_lib_cookie'] && $o['disk_messaging_webotp'] && $o['disk_templates_webotp'] && $o['disk_page_pending']\n        && $o['disk_auth_form_preserve'] && $o['disk_auth_field_markers'] && $o['disk_action_state_field'] && $o['disk_css_field_error']"
assert c.count(old_ok) == 1, "ok condition not found"
c = c.replace(old_ok, new_ok)
open(p, "w").write(c)

# --- گیت‌های build-slim-package-2290.sh ---
p2 = f"{D}/build-slim-package-2290.sh"
c2 = open(p2).read()
anchor = 'echo "=== 2.29.0 code gates: register form preservation ==="'
gates = '''echo "=== 2.29.0 code gates: continuous mobile verification ==="
grep -c "OTPCredential" noor-system/src/components/mobile-verify-form.tsx && echo "VERIFY WEBOTP OK"
grep -c "cancelPendingRegistrationAction" noor-system/src/app/actions/mobile-verification.ts && echo "ACTIONS CANCEL OK"
grep -c "PENDING_VERIFICATION_COOKIE" noor-system/src/lib/mobile-verification.ts && echo "LIB COOKIE OK"
grep -c "queueMobileVerificationSms" noor-system/src/lib/messaging.ts && echo "MESSAGING WEBOTP OK"
grep -c "setPendingVerificationCookie" noor-system/src/app/actions/auth.ts && echo "AUTH COOKIE OK"
grep -c "webotp" noor-system/src/lib/sms-templates.ts && echo "TEMPLATE WEBOTP OK"
grep -c "PENDING_VERIFICATION_COOKIE" noor-system/src/app/register/page.tsx && echo "PAGE PENDING OK"
grep -c "REGISTER_PROFILE_KEY" noor-system/src/components/auth-form.tsx && echo "FORM SESSION OK"
echo "=== 2.28.3 code gates: register form preservation ==="'''
assert c2.count(anchor) == 1, "slim anchor not found"
open(p2, "w").write(c2.replace(anchor, gates))

for f in ["deploy-2210/md5-host-2290.py", "deploy-2210/build-patch-2290.py", "deploy-2210/fileman-patch-2290.py"]:
    os.system(f"python3 -m py_compile {D}/{f}")
os.system(f"chmod +x {D}/deploy-2290.sh")
print("2290 tooling ready")
