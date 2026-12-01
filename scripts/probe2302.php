<?php
header('Content-Type: application/json');
$K = 'tR9Xm4Kp7Vb2Nw6Q';
if (!hash_equals($K, $_GET['k'] ?? '')) { http_response_code(403); exit; }
$H = '/home/epqoisdl'; $APP = $H . '/noor-system';
$o = [];
    // وریفای دیسک: نسخهٔ دوگانه، سلامت فایل محیط، گیت‌های تازهٔ ۲.۲۸.۱ و
    // رگرسیون کامل ۲.۲۲ تا ۲.۲۸ (مراحل پویا، کاتالوگ، اکسل، حذف تخصص، ۰۰۳۳)
        // وریفای دیسک: نسخهٔ دوگانه، سلامت فایل محیط، گیت‌های تازهٔ ۲.۲۸.۱ و
    // رگرسیون کامل ۲.۲۲ تا ۲.۲۸ (مراحل پویا، کاتالوگ، اکسل، حذف تخصص، ۰۰۳۳)
    $o['disk_build_id'] = is_file($APP . '/.next/standalone/.next/BUILD_ID') ? trim(@file_get_contents($APP . '/.next/standalone/.next/BUILD_ID')) : 'no';
    $td = json_decode((string)@file_get_contents($APP . '/package.json'), true);
    $o['disk_top_version'] = is_array($td) ? ($td['version'] ?? '?') : '?';
    $sd = json_decode((string)@file_get_contents($APP . '/.next/standalone/package.json'), true);
    $o['disk_standalone_version'] = is_array($sd) ? ($sd['version'] ?? '?') : '?';
    $o['env_intact'] = is_file($APP . '/.env') ? filesize($APP . '/.env') : 0;
    // گیت‌های تازهٔ ۲.۲۸.۲ روی دیسک
    // گیت‌های سخت 2.30.2 روی دیسک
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
    // الحاقیهٔ 2.30.2 روی دیسک — مایگریشن و کد نام استاد + رگرسیون دیسکی 2.30.0
    $o['disk_migrate_0034_sql'] = is_file($APP . '/drizzle/0034-user-staff-role.sql') && strpos((string)@file_get_contents($APP . '/drizzle/0034-user-staff-role.sql'), 'staff_role') !== false;
    $o['disk_migrate_0035_sql'] = is_file($APP . '/drizzle/0035-event-teacher-name.sql') && strpos((string)@file_get_contents($APP . '/drizzle/0035-event-teacher-name.sql'), 'teacher_name') !== false;
    $o['disk_migrate_0035_js'] = is_file($APP . '/host-migrate-2302.js');
    $o['disk_messaging_strip'] = strpos((string)@file_get_contents($APP . '/src/lib/messaging.ts'), 'stripWebotpLine') !== false && strpos((string)@file_get_contents($APP . '/src/lib/messaging.ts'), 'isWebotpRejection') !== false;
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

echo json_encode($o);
