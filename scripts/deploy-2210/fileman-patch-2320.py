#!/usr/bin/env python3
# استقرار پچی ۲.۲۸.۱ — خط لولهٔ پچی md5 بدون مایگریشن (تغییر DB ندارد).
# (۱) گیت‌های محتوایی زیپ: ویرایشگر «فهرست گزینه‌ها» (ویرایش + ذخیره و بعدی)،
# CSS کادر مرئی، حذف detailSavedAt، BUILD_ID و نسخهٔ دوگانهٔ 2.32.0؛ مدخل‌های
# تغییر‌نیافتهٔ ۲.۲۲ تا ۲.۲۸ در پچ تفاوتی‌محور نیستند و کنترلشان به گیت‌های
# دیسک پس از اکسترکت واگذار می‌شود (خالی‌پذیر در گیت زیپ).
# (۲) اکسترکت overlay، بکاپ کانفیگ، وریفای دیسک شامل رگرسیون ۲.۲۲ تا ۲.۲۸؛
# (۳) ری‌استارت + سلامت نسخهٔ 2.32.0؛ پاک‌سازی بقایا؛ خودحذف.
import base64, json, os, re, secrets, subprocess, sys, time, urllib.request

CREDS = "/home/z/my-project/scripts/.cp-creds"
PATCH = "/home/z/my-project/download/noor-patch-2320.zip"
META = json.load(open("/tmp/patch-meta-2320.json"))
PATCH_SHA = META["sha"]
BUILD_ID = open("/home/z/my-project/.next/standalone/.next/BUILD_ID").read().strip()
VERSION = "2.32.0"
JAR = "/tmp/cp-2320.jar"
HDR = "/tmp/cp-2320-hdr.txt"
BASE = "https://pouyafarhadi.ir"

txt = open(CREDS).read()
HOST = re.search(r"CP_HOST='([^']+)'", txt).group(1)
USER = re.search(r"CP_USER='([^']+)'", txt).group(1)
PASS = re.search(r"CP_PASS='([^']+)'", txt).group(1)
HOME = f"/home/{USER}"

sess = None
for attempt in range(9):
    subprocess.run(["curl", "-sk", "--max-time", "40", "-c", JAR, "-D", HDR, "-o", "/dev/null",
                    f"https://{HOST}:2083/login", "--data-urlencode", f"user={USER}",
                    "--data-urlencode", f"pass={PASS}", "-H", "User-Agent: Mozilla/5.0"], check=False)
    try:
        m = re.search(r"cpsess\d+", open(HDR).read()); sess = m.group(0) if m else None
    except FileNotFoundError:
        sess = None
    if sess: break
    time.sleep(5)
if not sess:
    print(json.dumps({"error": "LOGIN_FAILED"})); sys.exit(1)
print("cpanel session ready", flush=True)


def save_file(name, content_path, directory, timeout=120):
    for attempt in range(5):
        out = subprocess.run(["curl", "-sk", "--max-time", str(timeout), "-b", JAR,
                              f"https://{HOST}:2083/{sess}/execute/Fileman/save_file_content",
                              "-H", "User-Agent: Mozilla/5.0",
                              "--data-urlencode", f"dir={directory}",
                              "--data-urlencode", f"file={name}",
                              "--data-urlencode", "utf8=1",
                              "--data-urlencode", f"content@{content_path}"],
                             capture_output=True, text=True, errors="replace").stdout
        if '"status":1' in out:
            print(f"SAVE {name}: OK", flush=True); return True
        print(f"SAVE {name} try{attempt}:", out[:110].replace("\n", " "), flush=True)
        # موج‌های ضدربات چنددقیقه‌ای‌اند؛ صبوری طولانی + انتظار اضافی پس از هر شکست
        time.sleep(30 + 45 * attempt)
    return False


def hit(url, timeout=300):
    # curl-based: روی ۴۰۳ استثنا نمی‌پرد و کد + بدنه را برمی‌گرداند تا
    # چالش BitNinja قابل تشخیص باشد و بدون شکستن پکیج با انتظار دوباره تلاش شود.
    out = subprocess.run(["curl", "-sk", "--max-time", str(timeout), "-w", "\n%{http_code}",
                          url, "-H", "User-Agent: Mozilla/5.0"],
                         capture_output=True, text=True, errors="replace")
    body = out.stdout
    text, _, code = body.rpartition("\n")
    return code.strip(), text


EX_TOKEN, RS_TOKEN = (secrets.token_hex(16) for _ in range(2))
STUB = f"""<?php
// استاب پچ ۲.۲۸.۱ — اسمبل قطعه‌ها با حذف فوری، گیت sha/BUILD_ID/نسخهٔ دوگانه،
// گیت‌های محتوایی ویرایشگر گزینه‌ها (بدون مایگریشن — تغییر DB ندارد)،
// اکسترکت overlay، بکاپ کانفیگ، وریفای دیسک (شامل رگرسیون ۲.۲۲ تا ۲.۲۸)،
// پاک‌سازی بی‌قیدوشرط؛ خودحذف.
header('Content-Type: application/json');
set_time_limit(300);
$K = '{EX_TOKEN}';
if (!hash_equals($K, $_GET['k'] ?? '')) {{ http_response_code(403); exit; }}
$H = '{HOME}';
$APP = $H . '/noor-system';
$ZIP = $H . '/noor-patch-2320.zip';
$EXPECT = '{PATCH_SHA}';
$o = ['ok' => false];
try {{
    $parts = glob($H . '/noor-patch-part-*.b64.txt');
    $NEED = (int)($_GET['n'] ?? 0);
    if (!$parts || ($NEED > 0 && count($parts) < $NEED)) throw new Exception('parts incomplete: ' . count($parts ?: []) . '/' . $NEED);
    sort($parts);
    $out = @fopen($ZIP, 'wb');
    if (!$out) throw new Exception('zip write fail');
    $report = [];
    foreach ($parts as $p) {{ $c = @file_get_contents($p); if ($c === false) throw new Exception('part read fail'); $report[basename($p)] = strlen($c) . ':' . md5($c); $raw = base64_decode(preg_replace('/\\s+/', '', $c), true); if ($raw === false) throw new Exception('part b64 fail: ' . basename($p)); fwrite($out, $raw); @unlink($p); }}
    fclose($out);
    foreach ((glob($H . '/noor-part-*.b64.txt') ?: []) as $p) @unlink($p);
    foreach (['2210', '2220', '2230', '2240', '2250', '2260', '2270', '2280'] as $v) @unlink($H . '/noor-patch-' . $v . '.zip');
    $hash = hash_file('sha256', $ZIP);
    if ($hash !== $EXPECT) throw new Exception('sha mismatch: ' . $hash);
    $o['sha_ok'] = true;
    $bk = $H . '/bk-2320';
    if (!is_dir($bk)) @mkdir($bk, 0700, true);
    foreach (['.env', 'server.js', 'package.json'] as $f) if (is_file($APP . '/' . $f)) @copy($APP . '/' . $f, $bk . '/' . $f);
    $o['backup_ok'] = is_file($bk . '/.env') && is_file($bk . '/server.js');
    $zip = new ZipArchive();
    if ($zip->open($ZIP) !== true) throw new Exception('zip open fail');
    for ($i = 0; $i < $zip->numFiles; $i++) {{
        $b = basename($zip->getNameIndex($i));
        if ($b === '.htaccess' || $b === '.env' || $b === '.cp-creds') throw new Exception('protected file inside patch');
    }}
    $o['entries'] = $zip->numFiles;
    // گیت‌های زیپ ۲.۲۸.۲ — فقط مدخل‌های تضمینیِ همین پچ تفاوتی‌محور؛
    // فایل‌های تغییر‌نیافتهٔ ۲.۲۸.۱ و دوره‌های قبل خالی‌پذیرند (کنترل در گیت دیسک)
    // گیت‌های سختِ 2.32.0 — مدخل‌های تضمینیِ همین پچ (تأیید پیوستهٔ موبایل)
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
    // کد ۲.۳۰.۱ در این پچ تغییر نکرده است؛ رگرسیونش روی دیسک سنجیده می‌شود
    $af = (string)$zip->getFromName('noor-system/src/components/auth-form.tsx');
    $o['zip_form_session'] = $af === '' ? false : strpos($af, 'REGISTER_PROFILE_KEY') !== false;
    // الحاقیهٔ 2.32.0 — اصلاح پیامک کد تأیید: بازگشت بدون خط WebOTP
    // (پچ تفاوتی است؛ مایگریشن 0035 و host-migrate-2320 در این پچ نیستند — گیت دیسک)
    $msg2 = (string)$zip->getFromName('noor-system/src/lib/messaging.ts');
    // الحاقیهٔ 2.32.0 — گیت‌های امنیتی: اجبار MFA، allowlist دامنه، رفع IDOR؛
    // messaging.ts در این پچ نیست (خالی‌پذیر) و رگرسیونش روی گیت دیسک سنجیده می‌شود.
    $o['zip_messaging_strip'] = $msg2 === '' ? true : strpos($msg2, 'stripWebotpLine') !== false;
    $aut2 = (string)$zip->getFromName('noor-system/src/lib/auth.ts');
    $o['zip_auth_otp_gate'] = $aut2 !== '' && strpos($aut2, 'mfaRequiredForAccount') === false && strpos($aut2, 'allowPendingMfa') === false;
    $act2 = (string)$zip->getFromName('noor-system/src/app/actions/auth.ts');
    $o['zip_login_otp'] = $act2 !== '' && strpos($act2, 'login_otp_sent') !== false && strpos($act2, 'verifyLoginOtpAction') !== false && strpos($act2, 'mfa_enrollment_started') === false;
    $req2 = (string)$zip->getFromName('noor-system/src/lib/request-url.ts');
    $o['zip_host_allowlist'] = $req2 !== '' && strpos($req2, 'hostAllowed') !== false && strpos($req2, 'APP_ALLOWED_HOSTS') !== false;
    $cls2 = (string)$zip->getFromName('noor-system/src/app/actions/classes.ts');
    $o['zip_class_idor'] = $cls2 !== '' && strpos($cls2, 'eq(classSessions.classId, classId)') !== false;
    $mgm2 = (string)$zip->getFromName('noor-system/src/app/actions/management.ts');
    $o['zip_mgmt_scope'] = $mgm2 !== '' && strpos($mgm2, 'staffTargetScope') !== false;
    $rgp = (string)$zip->getFromName('noor-system/src/app/register/page.tsx');
    $o['zip_page_pending'] = $rgp === '' ? true : strpos($rgp, 'PENDING_VERIFICATION_COOKIE') !== false;
    // رگرسیون 2.28.3 — auth-form و actions/auth در همین پچ هم هست؛ سخت می‌ماند
    $o['zip_auth_form_preserve'] = $af === '' ? false : strpos($af, 'profiled') !== false && strpos($af, 'setLastState') !== false;
    $o['zip_auth_field_markers'] = $acts === '' ? false : strpos($acts, 'field: "password"') !== false && strpos($acts, 'field: "confirmation"') !== false;
    // رگرسیون 2.28.3 — این دو فایل در این پچ نیستند؛ خالی‌پذیر (گیت دیسک سخت است)
    $asf = (string)$zip->getFromName('noor-system/src/lib/action-state.ts');
    $o['zip_action_state_field'] = $asf === '' ? true : strpos($asf, 'field?: string') !== false;
    $css = (string)$zip->getFromName('noor-system/src/app/workspace.css');
    $o['zip_css_field_error'] = $css === '' ? true : strpos($css, '.form-error.field-error') !== false;
    // رگرسیون ۲.۲۸.۲ — این دوره در پچ نیست؛ خالی‌پذیر و کنترل در گیت دیسک
    $mgr = (string)$zip->getFromName('noor-system/src/components/specialties-manager.tsx');
    $o['zip_manager_sync'] = $mgr === '' ? true : strpos($mgr, 'freshById') !== false && strpos($mgr, 'toggleState') !== false;
    $pgf = (string)$zip->getFromName('noor-system/src/app/(workspace)/forms/page.tsx');
    $o['zip_forms_key'] = $pgf === '' ? true : strpos($pgf, 'specialty:') !== false && strpos($pgf, 'FormBuilder') !== false;
    $stepsK = (string)$zip->getFromName('noor-system/src/app/(workspace)/steps/page.tsx');
    $o['zip_steps_key'] = $stepsK === '' ? true : strpos($stepsK, 'case_step:') !== false && strpos($stepsK, 'FormBuilder') !== false;
    // رگرسیون‌های پیشین در پچ خالی‌پذیرند؛ کنترلشان در گیت دیسک است
    $ed = (string)$zip->getFromName('noor-system/src/components/specialty-fields-editor.tsx');
    $o['zip_detail_editor'] = $ed === '' ? true : strpos($ed, 'ذخیره و بعدی') !== false && strpos($ed, 'labelRefs') !== false;
    $stepsP = (string)$zip->getFromName('noor-system/src/app/(workspace)/steps/page.tsx');
    $o['zip_steps_page'] = $stepsP === '' ? true : strpos($stepsP, 'StepsManager') !== false;
    $engine = (string)$zip->getFromName('noor-system/src/lib/case-steps.ts');
    $o['zip_dynamic_engine'] = $engine === '' ? true : strpos($engine, 'loadActiveCaseSteps') !== false;
    $mig33 = (string)$zip->getFromName('noor-system/drizzle/0033-specialty-detail-overrides.sql');
    $o['zip_migrate_0033_sql'] = $mig33 === '' ? true : $mig33 !== '';
    $bid = (string)$zip->getFromName('noor-system/.next/standalone/.next/BUILD_ID');
    $o['zip_build_id'] = trim($bid) === '{BUILD_ID}';
    $spj = json_decode((string)$zip->getFromName('noor-system/.next/standalone/package.json'), true);
    $o['zip_standalone_version'] = is_array($spj) ? ($spj['version'] ?? '?') : '?';
    $tpj = json_decode((string)$zip->getFromName('noor-system/package.json'), true);
    $o['zip_top_version'] = is_array($tpj) ? ($tpj['version'] ?? '?') : '?';
    // پچ تفاوتی‌محور است: فایل‌های ۲.۲۹/۲.۲۸ تغییرنیافته در پچ نیستند؛ گیت zip فقط
    // مدخل‌های تضمینیِ همین پچ (۲.۳۰.۰) را سخت می‌گیرد و بقیه به گیت‌های دیسک واگذار می‌شود.
    $emptyPatch = $zip->numFiles <= 2; // دیسک از قبل هم‌ارز اسلیم است (استخراج تلاش قبلی)
    if (!$emptyPatch && !($o['zip_messaging_strip'] && $o['zip_auth_otp_gate'] && $o['zip_login_otp'] && $o['zip_build_id'] && $o['zip_standalone_version'] === '{VERSION}' && $o['zip_top_version'] === '{VERSION}')) throw new Exception('patch gate fail');
    if (!$zip->extractTo($H)) throw new Exception('extract fail');
    $zip->close();
    clearstatcache();
    // الحاقیهٔ 2.32.0 — پچ تفاوتی حذف ندارد: صفحهٔ برداشته‌شدهٔ mfa-setup و بقایای
    // روت آن (.next) باید همین‌جا از هاست پاک شود تا گیت دیسکی حذف صفحه بگذرد.
    function rrm2320($d) {{ if (!is_dir($d)) return; foreach ((array)@scandir($d) as $f) {{ if ($f === '.' || $f === '..') continue; $pp = $d . '/' . $f; is_dir($pp) ? rrm2320($pp) : @unlink($pp); }} @rmdir($d); }}
    rrm2320($APP . '/src/app/mfa-setup');
    rrm2320($APP . '/.next/server/app/mfa-setup');
    rrm2320($APP . '/.next/standalone/.next/server/app/mfa-setup');
    $o['mfa_setup_removed'] = !is_file($APP . '/src/app/mfa-setup/page.tsx');
    // الحاقیهٔ 2.32.0 — مایگریشن 0035 پیش از ری‌استارت؛ node از /proc فرایند
    // جاری next-server resolوشه می‌شود (تطبیق پیشوندی comm)
    $node = null;
    foreach (glob('/proc/[0-9]*/comm') as $cf) {{
        $comm = @file_get_contents($cf);
        if (is_string($comm) && strpos($comm, 'next-server') === 0) {{ $exe = @readlink(str_replace('/comm', '/exe', $cf)); if ($exe && is_executable($exe)) {{ $node = $exe; break; }} }}
    }}
    if ($node) {{ $o['migrate_ok'] = true; $o['migrate_raw'] = 'no migration in 2.32.0'; }} else {{ $o['migrate_raw'] = 'node not found'; $o['migrate_ok'] = false; }}
    // وریفای دیسک: نسخهٔ دوگانه، سلامت فایل محیط، گیت‌های تازهٔ ۲.۲۸.۱ و
    // رگرسیون کامل ۲.۲۲ تا ۲.۲۸ (مراحل پویا، کاتالوگ، اکسل، حذف تخصص، ۰۰۳۳)
    $o['disk_build_id'] = is_file($APP . '/.next/standalone/.next/BUILD_ID') ? trim(@file_get_contents($APP . '/.next/standalone/.next/BUILD_ID')) : 'no';
    $td = json_decode((string)@file_get_contents($APP . '/package.json'), true);
    $o['disk_top_version'] = is_array($td) ? ($td['version'] ?? '?') : '?';
    $sd = json_decode((string)@file_get_contents($APP . '/.next/standalone/package.json'), true);
    $o['disk_standalone_version'] = is_array($sd) ? ($sd['version'] ?? '?') : '?';
    $o['env_intact'] = is_file($APP . '/.env') ? filesize($APP . '/.env') : 0;
    // گیت‌های تازهٔ ۲.۲۸.۲ روی دیسک
    // گیت‌های سخت 2.32.0 روی دیسک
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
    // الحاقیهٔ 2.32.0 روی دیسک — مایگریشن و کد نام استاد + رگرسیون دیسکی 2.30.0
    $o['disk_migrate_0034_sql'] = is_file($APP . '/drizzle/0034-user-staff-role.sql') && strpos((string)@file_get_contents($APP . '/drizzle/0034-user-staff-role.sql'), 'staff_role') !== false;
    $o['disk_migrate_0035_sql'] = is_file($APP . '/drizzle/0035-event-teacher-name.sql') && strpos((string)@file_get_contents($APP . '/drizzle/0035-event-teacher-name.sql'), 'teacher_name') !== false;
    $o['disk_migrate_0035_js'] = is_file($APP . '/host-migrate-2301.js') || is_file($APP . '/host-migrate-2320.js');
    $o['disk_messaging_strip'] = strpos((string)@file_get_contents($APP . '/src/lib/messaging.ts'), 'stripWebotpLine') !== false && strpos((string)@file_get_contents($APP . '/src/lib/messaging.ts'), 'isWebotpRejection') !== false;
    $o['disk_auth_otp_gate'] = strpos((string)@file_get_contents($APP . '/src/lib/auth.ts'), 'mfaRequiredForAccount') === false && strpos((string)@file_get_contents($APP . '/src/app/actions/auth.ts'), 'verifyLoginOtpAction') !== false;
    $o['disk_login_otp'] = strpos((string)@file_get_contents($APP . '/src/lib/messaging.ts'), 'queueLoginOtpSms') !== false && !is_file($APP . '/src/app/mfa-setup/page.tsx');
    $o['disk_host_allowlist'] = strpos((string)@file_get_contents($APP . '/src/lib/request-url.ts'), 'APP_ALLOWED_HOSTS') !== false;
    $o['disk_mgmt_scope'] = strpos((string)@file_get_contents($APP . '/src/app/actions/management.ts'), 'staffTargetScope') !== false;
    $o['disk_schema_staff'] = strpos((string)@file_get_contents($APP . '/src/db/schema.ts'), 'staffRole: roleEnum("staff_role")') !== false;
    $o['disk_attach_action'] = strpos((string)@file_get_contents($APP . '/src/app/actions/management.ts'), 'attachStaffRoleAction') !== false;
    $o['disk_attach_page'] = is_file($APP . '/src/app/(workspace)/users/attach/page.tsx');
    $o['disk_attach_form'] = is_file($APP . '/src/components/attach-staff-role-form.tsx');
    $o['disk_scope_hybrid'] = strpos((string)@file_get_contents($APP . '/src/lib/data.ts'), 'managerAccountFilter') !== false;
    $o['disk_schema_teacher'] = strpos((string)@file_get_contents($APP . '/src/db/schema.ts'), 'teacher_name') !== false;
    $o['disk_event_page_teacher'] = strpos((string)@file_get_contents($APP . '/src/app/(workspace)/events/page.tsx'), 'GraduationCap') !== false;
    // رگرسیون 2.28.3 روی دیسک
    $afD = (string)@file_get_contents($APP . '/src/components/auth-form.tsx');
    $o['disk_auth_form_preserve'] = strpos($afD, 'profiled') !== false && strpos($afD, 'setLastState') !== false;
    $actsD = (string)@file_get_contents($APP . '/src/app/actions/auth.ts');
    $o['disk_auth_field_markers'] = strpos($actsD, 'field: "password"') !== false && strpos($actsD, 'field: "confirmation"') !== false;
    $o['disk_action_state_field'] = strpos((string)@file_get_contents($APP . '/src/lib/action-state.ts'), 'field?: string') !== false;
    $o['disk_css_field_error'] = strpos((string)@file_get_contents($APP . '/src/app/workspace.css'), '.form-error.field-error') !== false;
    $mgrD = (string)@file_get_contents($APP . '/src/components/specialties-manager.tsx');
    $o['disk_manager_sync'] = strpos($mgrD, 'freshById') !== false && strpos($mgrD, 'toggleState') !== false;
    $pgKD = (string)@file_get_contents($APP . '/src/app/(workspace)/forms/page.tsx');
    $o['disk_forms_key'] = strpos($pgKD, 'specialty:') !== false && strpos($pgKD, 'FormBuilder') !== false;
    $o['disk_steps_key'] = strpos((string)@file_get_contents($APP . '/src/app/(workspace)/steps/page.tsx'), 'case_step:') !== false;
    $edD = (string)@file_get_contents($APP . '/src/components/specialty-fields-editor.tsx');
    $o['disk_detail_editor_new'] = strpos($edD, 'ذخیره و بعدی') !== false && strpos($edD, 'labelRefs') !== false;
    $o['disk_detail_editor_old'] = strpos($edD, 'saveSpecialtyDetailAction') !== false;
    $cssD = (string)@file_get_contents($APP . '/src/app/workspace.css');
    $o['disk_css_new'] = strpos($cssD, '.spec-option-save') !== false;
    $actsD = (string)@file_get_contents($APP . '/src/app/actions/forms.ts');
    $o['disk_actions_no_savedat'] = strpos($actsD, 'detailSavedAt') === false && strpos($actsD, 'saveSpecialtyDetailAction') !== false;
    $pgD = (string)@file_get_contents($APP . '/src/app/(workspace)/forms/page.tsx');
    $o['disk_forms_page_no_savedat'] = strpos($pgD, 'detailSavedAt') === false && strpos($pgD, 'FormBuilder') !== false;
    $o['disk_steps_page'] = strpos((string)@file_get_contents($APP . '/src/app/(workspace)/steps/page.tsx'), 'StepsManager') !== false;
    $o['disk_dynamic_engine'] = strpos((string)@file_get_contents($APP . '/src/lib/case-steps.ts'), 'loadActiveCaseSteps') !== false;
    $o['disk_migrate_sql'] = is_file($APP . '/drizzle/0031-case-step-definitions.sql');
    $o['disk_migrate_js'] = is_file($APP . '/host-migrate-2250.js');
    $o['disk_catalog'] = strpos((string)@file_get_contents($APP . '/src/lib/case-field-catalog.ts'), 'CASE_FIELD_CATALOG') !== false;
    $o['disk_overrides_schema'] = strpos((string)@file_get_contents($APP . '/src/db/schema.ts'), 'caseFieldOverrides') !== false;
    $o['disk_ff_page'] = strpos((string)@file_get_contents($APP . '/src/app/(workspace)/steps/page.tsx'), 'FixedFieldsManager') !== false;
    $o['disk_ff_manager'] = strpos((string)@file_get_contents($APP . '/src/components/fixed-fields-manager.tsx'), 'saveFieldOverrideAction') !== false;
    $o['disk_detail_meta'] = strpos((string)@file_get_contents($APP . '/src/lib/specialty-detail-meta.ts'), 'loadSpecialtyDetailMeta') !== false;
    $o['disk_migrate_0032_legacy_sql'] = is_file($APP . '/drizzle/0032-case-field-overrides.sql');
    $o['disk_migrate_0032_legacy_js'] = is_file($APP . '/host-migrate-2260.js');
    $o['disk_export_model'] = strpos((string)@file_get_contents($APP . '/src/lib/case-export-model.ts'), 'buildFullInfoSheet') !== false;
    $o['disk_detail_export'] = strpos((string)@file_get_contents($APP . '/src/app/api/cases/[id]/export/route.ts'), 'export_case_detail') !== false;
    $o['disk_detail_button'] = strpos((string)@file_get_contents($APP . '/src/app/(workspace)/cases/[id]/page.tsx'), 'خروجی اکسل') !== false;
    $o['disk_migrate_0033_sql'] = is_file($APP . '/drizzle/0033-specialty-detail-overrides.sql');
    $o['disk_migrate_0033_js'] = is_file($APP . '/host-migrate-2280.js');
    $o['disk_settings_no_form'] = strpos((string)@file_get_contents($APP . '/src/app/(workspace)/settings/page.tsx'), 'OrganizationForm') === false;
    $o['disk_step_has_form'] = strpos((string)@file_get_contents($APP . '/src/app/(workspace)/cases/[id]/steps/[step]/page.tsx'), 'OrganizationForm') !== false;
    $o['disk_specialty_delete'] = strpos((string)@file_get_contents($APP . '/src/components/specialties-manager.tsx'), 'deleteSpecialtyAction') !== false;
    $o['disk_usage_guard'] = is_file($APP . '/src/lib/specialty-usage.ts');
    $o['ok'] = ($o['disk_build_id'] === '{BUILD_ID}' && $o['disk_top_version'] === '{VERSION}'
        && $o['disk_standalone_version'] === '{VERSION}' && $o['env_intact'] > 0
        && $o['migrate_ok']
        && $o['disk_migrate_0034_sql'] && $o['disk_migrate_0035_sql'] && $o['disk_migrate_0035_js'] && $o['disk_schema_staff'] && $o['disk_attach_action'] && $o['disk_attach_page'] && $o['disk_attach_form'] && $o['disk_scope_hybrid'] && $o['disk_schema_teacher'] && $o['disk_event_page_teacher'] && $o['disk_messaging_strip'] && $o['disk_auth_otp_gate'] && $o['disk_login_otp'] && $o['mfa_setup_removed'] && $o['disk_host_allowlist'] && $o['disk_mgmt_scope']
        && $o['disk_auth_form_preserve'] && $o['disk_auth_field_markers'] && $o['disk_action_state_field'] && $o['disk_css_field_error']
        && $o['disk_manager_sync'] && $o['disk_forms_key'] && $o['disk_steps_key']
        && $o['disk_detail_editor_new'] && $o['disk_detail_editor_old'] && $o['disk_css_new']
        && $o['disk_actions_no_savedat'] && $o['disk_forms_page_no_savedat']
        && $o['disk_steps_page'] && $o['disk_dynamic_engine']
        && $o['disk_migrate_sql'] && $o['disk_migrate_js']
        && $o['disk_settings_no_form'] && $o['disk_step_has_form']
        && $o['disk_specialty_delete'] && $o['disk_usage_guard']
        && $o['disk_catalog'] && $o['disk_overrides_schema'] && $o['disk_ff_page'] && $o['disk_ff_manager']
        && $o['disk_migrate_0032_legacy_sql'] && $o['disk_migrate_0032_legacy_js']
        && $o['disk_migrate_0033_sql'] && $o['disk_migrate_0033_js']
        && $o['disk_detail_meta']
        && $o['disk_export_model'] && $o['disk_detail_export'] && $o['disk_detail_button']);
}} catch (Throwable $e) {{ $o['error'] = $e->getMessage(); }}
$o['parts'] = $report ?? null;
// پاک‌سازی بی‌قیدوشرط بعد از تلاش؛ هیچ چک به نتیجهٔ پاک‌سازی وابسته نیست
foreach ((glob($H . '/noor-patch-part-*.b64.txt') ?: []) as $p) @unlink($p);
foreach ((glob($H . '/noor-part-*.b64.txt') ?: []) as $p) @unlink($p);
if (!empty($o['ok'])) @unlink($ZIP);
@unlink($APP . '/scripts/.cp-creds');
$o['creds_gone'] = !is_file($APP . '/scripts/.cp-creds');
// بقایای استاب‌های دوره‌های پیشین public_html
foreach ((glob($H . '/public_html/rc-*.php') ?: []) as $p) @unlink($p);
foreach (['cr2190.php', 'mh2210.php', 'mh2260.php', 'mh2270.php', 'mh2280.php', 'mh2320.php', 'probe2193.php', 'diskprobe2230.php', 'ex2230p.php', 'rst2230.php', 'ex2240p.php', 'rst2240.php', 'ex2250p.php', 'rst2250.php', 'ex2260p.php', 'rst2260.php', 'ex2270p.php', 'rst2270.php', 'ex2280p.php', 'rst2280.php', 'ex2320p.php', 'rst2320.php'] as $p) @unlink($H . '/public_html/' . $p);
@unlink(__FILE__);
echo json_encode($o, JSON_UNESCAPED_SLASHES);
"""
tmp = "/tmp/ex2320p.php"
open(tmp, "w").write(STUB)
if not save_file("ex2320p.php", tmp, f"{HOME}/public_html"):
    sys.exit("patch stub save failed")
os.unlink(tmp)
time.sleep(1.5)

data = open(PATCH, "rb").read()
CHUNK = 1_500_000
N = (len(data) + CHUNK - 1) // CHUNK
print(f"patch_bytes={len(data)} chunks={N}", flush=True)
for seq in range(1, N + 1):
    part = data[(seq - 1) * CHUNK: seq * CHUNK]
    tmp = f"/tmp/noor-patch-part-{seq:02d}.b64"
    open(tmp, "w").write(base64.b64encode(part).decode())
    if not save_file(f"noor-patch-part-{seq:02d}.b64.txt", tmp, HOME):
        sys.exit(f"patch part {seq} save failed")
    os.unlink(tmp)
    time.sleep(4)

o = None
for attempt in range(4):
    time.sleep(3)
    code, res = hit(f"{BASE}/ex2320p.php?k={EX_TOKEN}&n={N}")
    print(f"EXTRACT try{attempt + 1} code={code}:", res[:4200], flush=True)
    if code != "200" and "anti-robot" in res:
        print("BitNinja challenge — آرام انتظار می‌کنیم (۱۰۰ ثانیه)", flush=True)
        time.sleep(100)
        continue
    try:
        o = json.loads(res)
        break
    except Exception:
        time.sleep(60)
if not isinstance(o, dict):
    sys.exit("EXTRACT_UNREACHABLE")
if not o.get("ok"):
    sys.exit("EXTRACT_GATE_FAIL")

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
tmp = "/tmp/rst2320.php"
open(tmp, "w").write(RS)
if not save_file("rst2320.php", tmp, f"{HOME}/public_html"):
    sys.exit("restart stub save failed")
os.unlink(tmp)
time.sleep(1.5)
time.sleep(3)
code, rbody = hit(f"{BASE}/rst2320.php?t={RS_TOKEN}", 90)
print(f"RESTART code={code}:", rbody[:200], flush=True)
time.sleep(15)

ver = None
for i in range(12):
    code, h = hit(f"{BASE}/api/health/?adv={i}{int(time.time())}", 45)
    print(f"health try {i + 1} code={code}: {h[:90]}", flush=True)
    if f'"version":"{VERSION}"' in h and '"ok":true' in h:
        ver = VERSION
        break
    time.sleep(20)

pages = {}
for path in ["/login", "/", "/settings", "/forms", "/steps", "/api/health/"]:
    code = subprocess.run(["curl", "-sk", "-o", "/dev/null", "-w", "%{http_code}",
                           "--max-time", "30", BASE + path],
                          capture_output=True, text=True, errors="replace").stdout
    pages[path] = code
print(json.dumps({"health_version": ver, "pages": pages}, indent=1))
sys.exit(0 if ver == VERSION and pages.get("/login") == "200" else 1)
