#!/usr/bin/env bash
# Assemble the slim standalone deployment package for 2.32.0 (500MB-quota hosts)
# Adapted from build-slim-package-2310.sh — 2.32.0: MFA اختیاری شد و ورود دومرحله‌ای پیامکی کاربران عادی؛ بدون مایگریشن.
set -euo pipefail
SRC=/home/z/my-project
STAGE=/tmp/slim-2320
OUT=/home/z/my-project/download/noor-slim-2.32.0.zip
SNIPPET=/home/z/my-project/scripts/embed-env-snippet.js

rm -rf "$STAGE" "$OUT"
mkdir -p "$STAGE/noor-system"
cd "$STAGE/noor-system"

# 1) full repo (source + installer + migrations), no heavy dirs
rsync -a --exclude node_modules --exclude .next --exclude .git \
      --exclude .env --exclude .private-app --exclude '*.log' \
      --exclude tsconfig.tsbuildinfo --exclude "scripts/pg-tools/data" --exclude upload --exclude download \
      --exclude skills --exclude 'scripts/deploy-*' \
      --exclude '.pgdata-test' \
      "$SRC"/ ./

# 2) standalone runtime (traced node_modules + compiled server)
mkdir -p .next
cp -a "$SRC/.next/standalone" .next/standalone
# 2b) NEVER ship local runtime secrets; the host keeps its own .private-app.
rm -rf .next/standalone/.private-app
# 2c) Next standalone copies .env into the bundle — strip every env file
# (except the example) so the deploy gate "protected file inside zip" passes.
find .next/standalone -name '.env*' -not -name '.env.example' -delete
find . -name '.htaccess' -delete

# 3) static assets into the standalone layout (Next requirement)
mkdir -p .next/standalone/.next/static
cp -a "$SRC/.next/static/." .next/standalone/.next/static/

# 4) slim Passenger entry (loads .env, then delegates to standalone server)
cat > server.js <<'WRAPPER'
// Slim standalone entry (Passenger startup file) — loads .env then runs the
// traced Next standalone server. Full-node path uses the original server.js.
process.env.NODE_ENV = "production";
// Passenger sometimes exports HOSTNAME; standalone binds to it — force all-interfaces.
delete process.env.HOSTNAME;
const fs = require("fs");
const path = require("path");
try {
  for (const line of fs.readFileSync(path.join(__dirname, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s)?([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith("#")) {
      // .env wins over inherited env — LiteSpeed persists stale vars at exec
      // time (2.20.0 incident: old DATABASE_URL password shadowed .env).
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
} catch (e) { /* no .env — rely on cPanel env vars */ }
require("./.next/standalone/server.js");
WRAPPER

# 4b) ALSO embed the env loader inside the standalone server itself —
# the app must never depend on the outer wrapper for env loading.
node -e '
const fs = require("fs");
const p = process.argv[1] + "/.next/standalone/server.js";
let c = fs.readFileSync(p, "utf8");
if (!c.includes("embedded env loader")) {
  const snippet = fs.readFileSync(process.argv[2], "utf8");
  fs.writeFileSync(p, snippet + c);
  console.log("env loader embedded into standalone/server.js");
} else console.log("env loader already present");
' "$STAGE/noor-system" "$SNIPPET"

# 5) zip
cd "$STAGE"
zip -rq "$OUT" noor-system
echo "=== package contents sanity ==="
ls noor-system | head -8
ls noor-system/.next/standalone/.next/static >/dev/null && echo "STATIC OK"
ls noor-system/node_modules >/dev/null 2>&1 && echo "STRAY node_modules AT ROOT (bad)" || echo "no root node_modules (good)"
echo "=== css gates: navy sidebar + list-remove + fixed-field editor ==="
grep -c "0e2148" noor-system/src/app/workspace.css && echo "CSS NAVY OK"
grep -c "list-remove" noor-system/src/app/workspace.css && echo "CSS LIST-REMOVE OK"
grep -c "fixed-field-list" noor-system/src/app/workspace.css && echo "CSS FIXED-FIELD OK"
echo "=== 2.28.0 regression gates: dynamic specialty detail fields ==="
grep -c "loadSpecialtyDetailMeta" noor-system/src/lib/specialty-detail-meta.ts && echo "DETAIL META OK"
grep -c "saveSpecialtyDetailAction" noor-system/src/app/actions/forms.ts && echo "DETAIL ACTIONS OK"
grep -c "SpecialtyFieldsEditor" noor-system/src/app/\(workspace\)/forms/page.tsx && echo "EDITOR PAGE OK"
ls noor-system/drizzle/0033-specialty-detail-overrides.sql >/dev/null && echo "MIGRATION 0033 OK"
ls noor-system/host-migrate-2280.js >/dev/null && echo "HOST MIGRATE 2280 OK"
echo "=== 2.32.0 code gates: visible option editing + save-and-next ==="
grep -c "ذخیره و بعدی" noor-system/src/components/specialty-fields-editor.tsx && echo "SAVE-AND-NEXT OK"
grep -c "labelRefs" noor-system/src/components/specialty-fields-editor.tsx && echo "FOCUS MAP OK"
grep -c ".spec-option-save" noor-system/src/app/workspace.css && echo "OPTION SAVE CSS OK"
if grep -q "detailSavedAt" noor-system/src/app/actions/forms.ts noor-system/src/app/\(workspace\)/forms/page.tsx; then
  echo "STALE detailSavedAt FOUND (bad)"; exit 1
fi
echo "NO STALE detailSavedAt OK"
echo "=== 2.32.0 code gates: live list sync + entity-keyed FormBuilder ==="
grep -c "freshById" noor-system/src/components/specialties-manager.tsx && echo "LIST SYNC OK"
grep -c "toggleState" noor-system/src/components/specialties-manager.tsx && echo "TOGGLE FEEDBACK OK"
grep -c "specialty:" noor-system/src/app/\(workspace\)/forms/page.tsx && echo "FORMS KEY OK"
grep -c "case_step:" noor-system/src/app/\(workspace\)/steps/page.tsx && echo "STEPS KEY OK"
echo "=== 2.32.0 code gates: security hardening ==="
if grep -q "mfaRequiredForAccount" noor-system/src/lib/mfa.ts noor-system/src/lib/auth.ts noor-system/src/app/actions/auth.ts; then
  echo "STALE MFA POLICY FOUND (bad)"; exit 1
fi
echo "NO STALE MFA POLICY OK"
grep -c "login_otp" noor-system/src/lib/sms-templates.ts >/dev/null && echo "LOGIN OTP TEMPLATE OK"
grep -c "queueLoginOtpSms" noor-system/src/lib/messaging.ts >/dev/null && echo "LOGIN OTP QUEUE OK"
grep -c "verifyLoginOtpAction" noor-system/src/app/actions/auth.ts >/dev/null && echo "LOGIN OTP ACTIONS OK"
grep -c "SmsOtpForm" noor-system/src/components/auth-form.tsx >/dev/null && echo "OTP FORM OK"
if test -f noor-system/src/app/mfa-setup/page.tsx; then echo "MFA-SETUP PAGE STILL EXISTS (bad)"; exit 1; fi
echo "MFA-SETUP PAGE REMOVED OK"
grep -c "hostAllowed" noor-system/src/lib/request-url.ts >/dev/null && echo "HOST ALLOWLIST OK"
grep -c "staffTargetScope" noor-system/src/app/actions/management.ts >/dev/null && echo "MGMT SCOPE OK"
echo "=== 2.32.0 code gates: sms webotp fallback ==="
grep -c "stripWebotpLine" noor-system/src/lib/messaging.ts && echo "SMS STRIP OK"
grep -c "isWebotpRejection" noor-system/src/lib/messaging.ts && echo "SMS REJECTION OK"
echo "=== 2.30.1 code gates: event teacher name ==="
grep -c 'teacher_name' noor-system/src/db/schema.ts && echo "SCHEMA TEACHER OK"
grep -c "teacherName" noor-system/src/app/actions/events.ts && echo "EVENT ACTION OK"
grep -c "teacherName" noor-system/src/components/event-forms.tsx && echo "EVENT FORM OK"
grep -c "GraduationCap" "noor-system/src/app/(workspace)/events/page.tsx" && echo "EVENT PAGE OK"
test -f noor-system/src/lib/tehran-time.ts && echo "SHARED TIME OK"
test -f noor-system/drizzle/0035-event-teacher-name.sql && echo "MIGRATE SQL OK"
grep -c "0035-event-teacher-name.sql" noor-system/host-migrate-2320.js && echo "MIGRATE JS OK"
echo "=== 2.30.0 regression gates: dual-role account ==="
grep -c 'staffRole: roleEnum("staff_role")' noor-system/src/db/schema.ts && echo "SCHEMA STAFF OK"
grep -c "attachStaffRoleAction" noor-system/src/app/actions/management.ts && echo "ATTACH ACTION OK"
test -f noor-system/src/components/attach-staff-role-form.tsx && echo "ATTACH FORM OK"
test -f noor-system/drizzle/0034-user-staff-role.sql && echo "MIGRATE 0034 SQL OK"
echo "=== 2.29.0 code gates: continuous mobile verification ==="
grep -c "OTPCredential" noor-system/src/components/mobile-verify-form.tsx && echo "VERIFY WEBOTP OK"
grep -c "cancelPendingRegistrationAction" noor-system/src/app/actions/mobile-verification.ts && echo "ACTIONS CANCEL OK"
grep -c "PENDING_VERIFICATION_COOKIE" noor-system/src/lib/mobile-verification.ts && echo "LIB COOKIE OK"
grep -c "queueMobileVerificationSms" noor-system/src/lib/messaging.ts && echo "MESSAGING WEBOTP OK"
grep -c "setPendingVerificationCookie" noor-system/src/app/actions/auth.ts && echo "AUTH COOKIE OK"
grep -c "webotp" noor-system/src/lib/sms-templates.ts && echo "TEMPLATE WEBOTP OK"
grep -c "PENDING_VERIFICATION_COOKIE" noor-system/src/app/register/page.tsx && echo "PAGE PENDING OK"
grep -c "REGISTER_PROFILE_KEY" noor-system/src/components/auth-form.tsx && echo "FORM SESSION OK"
echo "=== 2.28.3 code gates: register form preservation ==="
grep -c "profiled" noor-system/src/components/auth-form.tsx && echo "AUTH FORM PRESERVE OK"
grep -c 'field: "password"' noor-system/src/app/actions/auth.ts && echo "FIELD MARKER OK"
grep -c "field?: string" noor-system/src/lib/action-state.ts && echo "ACTION STATE FIELD OK"
grep -c ".form-error.field-error" noor-system/src/app/workspace.css && echo "FIELD ERROR CSS OK"
echo "=== 2.27.0 regression gates: full Persian Excel export ==="
grep -c "buildFullInfoSheet" noor-system/src/lib/case-export-model.ts && echo "EXPORT MODEL OK"
grep -c "export_case_detail" noor-system/src/app/api/cases/[id]/export/route.ts && echo "CASE DETAIL EXPORT OK"
echo "=== 2.25.0 regression gates ==="
grep -c "caseStepDefinitions" noor-system/src/lib/case-steps.ts >/dev/null && echo "DYNAMIC STEP ENGINE OK"
grep -c "StepsManager" noor-system/src/app/\(workspace\)/steps/page.tsx >/dev/null && echo "STEPS PAGE OK"
grep -c "deleteCountyAction" noor-system/src/app/actions/management.ts >/dev/null && echo "DELETE ACTIONS OK"
echo "=== version gate ==="
grep '"version"' noor-system/package.json
grep '"version"' noor-system/.next/standalone/package.json
echo "=== BUILD_ID ==="
cat noor-system/.next/standalone/.next/BUILD_ID
echo "=== sizes ==="
du -sh "$STAGE/noor-system"
ls -lh "$OUT"
echo "SHA256:"
sha256sum "$OUT"
