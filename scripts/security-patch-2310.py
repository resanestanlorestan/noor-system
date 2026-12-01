#!/usr/bin/env python3
# ممیزی امنیتی ۲.۳۱.۰ — وصلی همهٔ اصلاحات Critical/High/Medium در یک اسکریپت
# با اصرار یکتایی (assert count==1) تا هیچ وصله‌ای ناخواسته دوبار اعمال نشود.
import sys

def patch(path, old, new, tag):
    c = open(path).read()
    n = c.count(old)
    assert n == 1, f"{tag}: expected 1 occurrence in {path}, found {n}"
    open(path, "w").write(c.replace(old, new))
    print(f"OK {tag}")

# ============ پ۳ — Host Header Allowlist (request-url.ts بازنویسی) ============
open("src/lib/request-url.ts", "w").write('''import { headers } from "next/headers";

// ممیزی امنیتی ۲.۳۱.۰ — Host Header Injection (اولویت ۳): لینک‌های حساس
// (بازیابی گذرواژه، تأیید ایمیل، خط WebOTP) هرگز از Host/Host-Forwarded
// غیرمجاز ساخته نمی‌شوند. دامنه‌های مجاز از APP_ALLOWED_HOSTS (کاما جدا) یا
// پیش‌فرض تولید می‌آیند و APP_BASE_URL در صورت تنظیم، مبنا مطلق است.
const DEFAULT_ALLOWED_HOSTS = "pouyafarhadi.ir,www.pouyafarhadi.ir,localhost:3000,127.0.0.1:3000";

function allowedHosts(): string[] {
  return (process.env.APP_ALLOWED_HOSTS || DEFAULT_ALLOWED_HOSTS)
    .split(",").map((entry) => entry.trim().toLowerCase().replace(/\\.$/, "")).filter(Boolean);
}

/** مبنا امن برای لینک‌ها، مستقل از درخواست؛ null یعنی تنظیم نشده. */
export function trustedOrigin(): string | null {
  const base = (process.env.APP_BASE_URL || "").trim().replace(/\\/+$/, "");
  if (base) return /^https?:\\/\\//i.test(base) ? base : `https://${base}`;
  const first = allowedHosts().find((entry) => !entry.startsWith("localhost") && !entry.startsWith("127."));
  return first ? `https://${first}` : null;
}

function hostAllowed(host: string, allowed: string[]): boolean {
  const bare = host.toLowerCase().replace(/\\.$/, "");
  return allowed.some((entry) => {
    const candidate = entry.toLowerCase();
    // «pouyafarhadi.ir» با «pouyafarhadi.ir:443» هم می‌پذیرد؛ هرگز زیردامنه نمی‌پذیرد.
    return bare === candidate || (!candidate.includes(":") && bare.startsWith(`${candidate}:`));
  });
}

/** Best-effort absolute origin for links included in e-mails — only for
 *  allowlisted hosts; anything else falls back to the trusted origin so a
 *  spoofed Host can never steer password-reset or verification links. */
export async function originUrl() {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") || requestHeaders.get("host") || "localhost:3000";
  if (hostAllowed(host, allowedHosts())) {
    const forwardedProto = requestHeaders.get("x-forwarded-proto");
    const proto = forwardedProto || (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
    return `${proto}://${host}`;
  }
  return trustedOrigin() || "https://pouyafarhadi.ir";
}

/** IP اتصال — برای نرخ‌گذاری دومرحله‌ای ورود (اولویت ۴). مقدار نخست
 *  X-Forwarded-For از سوی کلاینت قابل جعل است؛ بنابراین کلید IP با آستانهٔ
 *  بالاتر از کلید حساب به‌کار می‌رود و هرگز تنها مبنای قفل نیست. */
export async function clientIp(): Promise<string> {
  const requestHeaders = await headers();
  const forwarded = requestHeaders.get("x-forwarded-for");
  const candidate = forwarded ? forwarded.split(",")[0].trim() : "";
  return candidate || requestHeaders.get("x-real-ip") || "unknown";
}
''')
print("OK request-url.ts rewritten")

# ============ پ۲ — mfaRequiredForAccount (نقش پایه + نقش افزوده) ============
patch("src/lib/mfa.ts", '''export function mfaRequiredForRole(role: AppUser["role"]) {
  return (mfaRequiredRoles as readonly string[]).includes(role);
}''', '''export function mfaRequiredForRole(role: AppUser["role"]) {
  return (mfaRequiredRoles as readonly string[]).includes(role);
}

/** ممیزی امنیتی ۲.۳۱.۰ — اجبار MFA بر پایهٔ حساب: نقش پایه «یا» نقش سازمانی
 *  افزوده یکی از نقش‌های الزام‌دار باشد، MFA اجباری است (اولویت ۲). */
export function mfaRequiredForAccount(user: Pick<AppUser, "role" | "staffRole">) {
  return mfaRequiredForRole(user.role) || (!!user.staffRole && mfaRequiredForRole(user.staffRole));
}''', "mfa mfaRequiredForAccount")

# ============ پ۲ — گارد requireUser + گزینهٔ استثنا ============
patch("src/lib/auth.ts", '''import { roleLabels, type UserRole } from "@/lib/constants";''',
'''import { roleLabels, type UserRole } from "@/lib/constants";
import { mfaRequiredForAccount } from "@/lib/mfa";''', "auth import mfa gate")

patch("src/lib/auth.ts", '''export async function requireUser(): Promise<SessionUser> { const user = await getCurrentUser(); if (!user) redirect("/login"); return user; }''',
'''// ممیزی امنیتی ۲.۳۱.۰ — اجبار MFA (اولویت ۲): هیچ دسترسی مدیریتی تا تکمیل
// ثبت‌نام MFA باز نمی‌شود؛ کاربر نقش‌دارِ بدون MFA به صفحهٔ راه‌اندازی
// هدایت می‌شود (خارج از گروه workspace تا حلقهٔ ریدایرکت نسازد) و همهٔ
// اکشن‌ها با همین گارد، دورزدن از Server Action را هم می‌بندند.
export async function requireUser(options?: { allowPendingMfa?: boolean }): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!options?.allowPendingMfa && mfaRequiredForAccount(user) && !user.mfaEnabled) redirect("/mfa-setup");
  return user;
}''', "auth requireUser gate")

# ============ پ۴ — آستانهٔ پارامتری + شمارش تلاش‌ها ============
patch("src/lib/auth.ts", '''export async function recordFailure(key: string) {
  const now = new Date(); const windowStart = new Date(Date.now() - 15 * 60 * 1000); const blockUntil = new Date(Date.now() + 15 * 60 * 1000);
  await db.insert(loginAttempts).values({ identityHash: key, attempts: 1, windowStartedAt: now })
    .onConflictDoUpdate({ target: loginAttempts.identityHash, set: {
      attempts: sql`case when ${loginAttempts.windowStartedAt} < ${windowStart.toISOString()}::timestamptz then 1 else ${loginAttempts.attempts} + 1 end`,
      windowStartedAt: sql`case when ${loginAttempts.windowStartedAt} < ${windowStart.toISOString()}::timestamptz then ${now.toISOString()}::timestamptz else ${loginAttempts.windowStartedAt} end`,
      blockedUntil: sql`case when ${loginAttempts.windowStartedAt} >= ${windowStart.toISOString()}::timestamptz and ${loginAttempts.attempts} + 1 >= 5 then ${blockUntil.toISOString()}::timestamptz else null end`,
    } });
}''',
'''// ممیزی امنیتی ۲.۳۱.۰ — آستانهٔ پارامتری (اولویت ۴): کلید حساب با ۵ تلاش
// بلاک می‌شود؛ کلید IP با آستانهٔ بالاتر (۳۰) تا NAT مشترک‌ها قفل نشوند.
export async function recordFailure(key: string, threshold = 5) {
  const now = new Date(); const windowStart = new Date(Date.now() - 15 * 60 * 1000); const blockUntil = new Date(Date.now() + 15 * 60 * 1000);
  await db.insert(loginAttempts).values({ identityHash: key, attempts: 1, windowStartedAt: now })
    .onConflictDoUpdate({ target: loginAttempts.identityHash, set: {
      attempts: sql`case when ${loginAttempts.windowStartedAt} < ${windowStart.toISOString()}::timestamptz then 1 else ${loginAttempts.attempts} + 1 end`,
      windowStartedAt: sql`case when ${loginAttempts.windowStartedAt} < ${windowStart.toISOString()}::timestamptz then ${now.toISOString()}::timestamptz else ${loginAttempts.windowStartedAt} end`,
      blockedUntil: sql`case when ${loginAttempts.windowStartedAt} >= ${windowStart.toISOString()}::timestamptz and ${loginAttempts.attempts} + 1 >= ${threshold} then ${blockUntil.toISOString()}::timestamptz else null end`,
    } });
}
/** تعداد تلاش ناموفق جاری (برای تأخیر تصاعدی ورود). */
export async function failureCount(key: string): Promise<number> {
  const [row] = await db.select({ attempts: loginAttempts.attempts }).from(loginAttempts).where(eq(loginAttempts.identityHash, key)).limit(1);
  return row?.attempts ?? 0;
}
/** تأخیر تصاعدی پس از تلاش ناموفق — حداکثر ۳ ثانیه؛ کاری با پاسخ مرورگر ندارد. */
export async function progressiveDelay(key: string) {
  const count = Math.min(await failureCount(key), 10);
  if (count > 0) await new Promise((resolve) => setTimeout(resolve, count * 300));
}''', "auth recordFailure threshold")

# ============ پ۲+پ۴ — loginAction: IP throttle + تأخیر + جریان ثبت MFA ============
patch("src/app/actions/auth.ts", '''import { clearPendingMfaToken, consumeRecoveryCode, createPendingMfaToken, getDecryptedMfaSecret, resolvePendingMfaToken, verifyTotp } from "@/lib/mfa";''',
'''import { clearPendingMfaToken, consumeRecoveryCode, createPendingMfaToken, createPendingSecret, getDecryptedMfaSecret, mfaRequiredForAccount, resolvePendingMfaToken, verifyTotp } from "@/lib/mfa";
import { clientIp } from "@/lib/request-url";''', "auth actions imports")

patch("src/app/actions/auth.ts", '''  const key = await throttleKey(`login:${byMobile ? mobile : email}`);
  if (await isThrottled(key)) return { error: "تعداد تلاش‌ها بیش از حد مجاز است؛ ۱۵ دقیقه بعد دوباره تلاش کنید." };''',
'''  const key = await throttleKey(`login:${byMobile ? mobile : email}`);
  // ممیزی امنیتی ۲.۳۱.۰ — نرخ‌گذاری دومرحله‌ای: کلید حساب (آستانهٔ ۵) + کلید IP
  // (آستانهٔ ۳۰؛ XFF قابل جعل است و باید آستانهٔ بالاتری داشته باشد تا NAT
  // مشترک‌ها را قفل نکند). هر دو گذرنده باشند تلاش پیش می‌رود.
  const ipKey = await throttleKey(`login-ip:${await clientIp()}`);
  if ((await isThrottled(key)) || (await isThrottled(ipKey))) {
    await audit(null, "login_throttled", "session");
    return { error: "تعداد تلاش‌ها بیش از حد مجاز است؛ ۱۵ دقیقه بعد دوباره تلاش کنید." };
  }''', "loginAction ip throttle")

patch("src/app/actions/auth.ts", '''  const valid = await verifyPassword(password, user?.passwordHash || null);
  if (!valid || !user) {
    await recordFailure(key); await audit(null, "login_failed", "session");
    return { error: invalidMessage };
  }''',
'''  const valid = await verifyPassword(password, user?.passwordHash || null);
  if (!valid || !user) {
    // تأخیر تصاعدی پس از هر شکست (حداکثر ~۳ ثانیه) — brute force را پرهزینه می‌کند.
    await recordFailure(key); await recordFailure(ipKey, 30);
    await progressiveDelay(key);
    await audit(null, "login_failed", "session");
    return { error: invalidMessage };
  }''', "loginAction progressive delay")

patch("src/app/actions/auth.ts", '''    await recordFailure(key); await audit(user.id, "login_failed", "session");
    return { error: invalidMessage };
  }
  await clearFailures(key);
  if (user.mfaEnabled) {
    const mfaToken = await createPendingMfaToken(user.id);
    await audit(user.id, "mfa_challenge", "session");
    return { mfaToken };
  }''',
'''    await recordFailure(key); await recordFailure(ipKey, 30); await audit(user.id, "login_failed", "session");
    return { error: invalidMessage };
  }
  await clearFailures(key); await clearFailures(ipKey);
  if (user.mfaEnabled) {
    const mfaToken = await createPendingMfaToken(user.id);
    await audit(user.id, "mfa_challenge", "session");
    return { mfaToken };
  }
  // ممیزی امنیتی ۲.۳۱.۰ — اجبار MFA (اولویت ۲): مدیر کل/استان/شهرستان بدون
  // MFA فعال، به‌جای نشست، به جریان الزام‌دار ثبت‌نام MFA می‌رود؛ نشست فقط پس
  // از اثبات تصاحب اپلیکیشن احراز هویت (توکن TOTP) ساخته می‌شود.
  if (mfaRequiredForAccount(user)) {
    const mfaToken = await createPendingMfaToken(user.id);
    const { secret, qrDataUrl } = await createPendingSecret(user.email ?? user.phone ?? user.id);
    await audit(user.id, "mfa_enrollment_started", "session");
    return { mfaToken, mfaEnroll: true, secret, qrDataUrl };
  }''', "loginAction mfa enroll")

# جریان تأیید ثبت‌نام MFA در verifyMfaLoginAction
patch("src/app/actions/auth.ts", '''  const key = await throttleKey(`mfa:${userId}`);
  if (await isThrottled(key)) return { error: "تعداد تلاش‌ها بیش از حد مجاز است؛ ۱۵ دقیقه بعد دوباره تلاش کنید." };
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user?.active || !user.mfaEnabled) return { error: "حساب کاربری معتبر نیست." };''',
'''  const key = await throttleKey(`mfa:${userId}`);
  const ipKey = await throttleKey(`login-ip:${await clientIp()}`);
  if ((await isThrottled(key)) || (await isThrottled(ipKey))) return { error: "تعداد تلاش‌ها بیش از حد مجاز است؛ ۱۵ دقیقه بعد دوباره تلاش کنید." };
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  // ممیزی امنیتی ۲.۳۱.۰ — شاخهٔ ثبت‌نام اجباری MFA: حساب نقش‌دارِ بدون MFA
  // همین‌جا با اثبات TOTP ثبت می‌کند و وارد می‌شود؛ بدون نقشِ الزام‌دار، نشستی ساخته نمی‌شود.
  if (user?.active && !user.mfaEnabled) {
    if (!mfaRequiredForAccount(user)) return { error: "حساب کاربری معتبر نیست." };
    const enrollSecret = field(data, "secret").trim();
    if (!/^[A-Z2-7]{16,}$/.test(enrollSecret)) {
      const fresh = await createPendingSecret(user.email ?? user.phone ?? user.id);
      return { error: "کد راه‌اندازی نامعتبر است؛ دوباره تلاش کنید.", mfaToken, mfaEnroll: true, secret: fresh.secret, qrDataUrl: fresh.qrDataUrl };
    }
    const enrollCode = code.replace(/[^\\d]/g, "");
    if (!(await verifyTotp(enrollSecret, enrollCode))) {
      await recordFailure(key); await recordFailure(ipKey, 30); await audit(user.id, "mfa_failed", "session");
      const fresh = await createPendingSecret(user.email ?? user.phone ?? user.id);
      return { error: "کد شش‌رقمی نادرست است؛ دوباره تلاش کنید.", mfaToken, mfaEnroll: true, secret: fresh.secret, qrDataUrl: fresh.qrDataUrl };
    }
    await enableMfa(user.id, enrollSecret);
    await audit(user.id, "enable_mfa", "user", user.id, "login_enrollment");
    await clearFailures(key); await clearFailures(ipKey); await clearPendingMfaToken(mfaToken);
    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
    await createSession(user.id); await audit(user.id, "login", "session", undefined, "mfa_enrolled");
    redirect("/dashboard");
  }
  if (!user?.active || !user.mfaEnabled) return { error: "حساب کاربری معتبر نیست." };''', "verifyMfa enroll branch")

patch("src/app/actions/auth.ts", '''import { clearPendingMfaToken, consumeRecoveryCode, createPendingMfaToken, createPendingSecret, getDecryptedMfaSecret, mfaRequiredForAccount, resolvePendingMfaToken, verifyTotp } from "@/lib/mfa";''',
'''import { clearPendingMfaToken, consumeRecoveryCode, createPendingMfaToken, createPendingSecret, enableMfa, getDecryptedMfaSecret, mfaRequiredForAccount, resolvePendingMfaToken, verifyTotp } from "@/lib/mfa";''', "verifyMfa enableMfa import")

# ثبت‌نام بدون پنل پیامکی در تولید ممنوع (بسته‌شدن به سمت امن)
patch("src/app/actions/auth.ts", '''  const otpRequired = await smsReady();''',
'''  const otpRequired = await smsReady();
  // ممیزی امنیتی ۲.۳۱.۰ (اولویت ۱) — بسته‌شدن به سمت امن: در تولید، حساب بدون
  // تأیید پیامکی هرگز فعال نمی‌شود؛ اگر پنل پیامکی قطع باشد ثبت‌نام با پیام روشن
  // رد می‌شود (در توسعه/آزمون رفتار پیشین حفظ می‌شود تا چرخهٔ محلی نشکند).
  if (!otpRequired && process.env.NODE_ENV === "production") return { error: "ثبت‌نام در حال حاضر امکان‌پذیر نیست؛ لطفاً بعداً تلاش کنید یا با پشتیبانی تماس بگیرید." };''', "register fail-closed prod")

# ============ پ۲ — ActionState: mfaEnroll ============
patch("src/lib/action-state.ts", '''mfaToken?: string;''', '''mfaToken?: string; mfaEnroll?: boolean;''', "action-state mfaEnroll")

# ============ پ۲ — account.ts: استثنای گارد برای راه‌اندازی + قفل غیرفعال‌سازی ============
patch("src/app/actions/account.ts", '''export async function startMfaSetupAction(): Promise<ActionState> {
  const user = await requireUser();''',
'''export async function startMfaSetupAction(): Promise<ActionState> {
  // راه‌اندازی MFA برای کاربری که هنوز MFA ندارد باید از گارد اجبار عبور کند.
  const user = await requireUser({ allowPendingMfa: true });''', "account startMfa gate")

patch("src/app/actions/account.ts", '''export async function confirmMfaSetupAction(_state: ActionState, data: FormData): Promise<ActionState> {
  const user = await requireUser();''',
'''export async function confirmMfaSetupAction(_state: ActionState, data: FormData): Promise<ActionState> {
  const user = await requireUser({ allowPendingMfa: true });''', "account confirmMfa gate")

patch("src/app/actions/account.ts", '''export async function disableMfaAction(_state: ActionState, data: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!user.mfaEnabled) return { error: "احراز هویت دومرحله‌ای فعال نیست." };
  const password = String(data.get("currentPassword") || "");
  if (!(await verifyPassword(password, user.passwordHash))) return { error: "گذرواژه فعلی نادرست است." };
  await disableMfa(user.id);
  await audit(user.id, "disable_mfa", "user", user.id);
  return { success: "احراز هویت دومرحله‌ای غیرفعال شد." };
}''',
'''export async function disableMfaAction(_state: ActionState, data: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!user.mfaEnabled) return { error: "احراز هویت دومرحله‌ای فعال نیست." };
  const password = String(data.get("currentPassword") || "");
  if (!(await verifyPassword(password, user.passwordHash))) return { error: "گذرواژه فعلی نادرست است." };
  // ممیزی امنیتی ۲.۳۱.۰ — غیرفعال‌سازی MFA برای نقش‌های الزام‌دار فقط با کد
  // TOTP یا کد بازیابی؛ گذرواژه به‌تنهایی نشست مصادره‌شده را کافی نمی‌داند.
  if (mfaRequiredForAccount(user)) {
    const code = String(data.get("mfaCode") || "").replace(/[^\\d-]/g, "");
    const secret = await getDecryptedMfaSecret(user);
    const totpOk = secret && /^\\d{6}$/.test(code) && (await verifyTotp(secret, code));
    const recoveryOk = /^\\d{6}-\\d{6}$/.test(code) && (await consumeRecoveryCode(user.id, code));
    if (!totpOk && !recoveryOk) return { error: "برای غیرفعال‌سازی، کد شش‌رقمی اپلیکیشن یا یکی از کدهای بازیابی را وارد کنید." };
  }
  await disableMfa(user.id);
  await audit(user.id, "disable_mfa", "user", user.id);
  return { success: "احراز هویت دومرحله‌ای غیرفعال شد." };
}''', "account disableMfa requires code")

patch("src/app/actions/account.ts", '''import { createPendingSecret, disableMfa, enableMfa, verifyTotp } from "@/lib/mfa";''',
'''import { consumeRecoveryCode, createPendingSecret, disableMfa, enableMfa, getDecryptedMfaSecret, mfaRequiredForAccount, verifyTotp } from "@/lib/mfa";''', "account imports")

# ============ پ۵ — IDOR: forms.ts ============
patch("src/app/actions/forms.ts", '''/** نسخه‌های منتشرشدهٔ یک فرم برای نمایش تاریخچه در داشبورد */
export async function listFormVersions(entityId: number) {
  const [def]''',
'''/** نسخه‌های منتشرشدهٔ یک فرم برای نمایش تاریخچه در داشبورد — ممیزی امنیتی
 *  ۲.۳۱.۰: اکشن خروجی «use server» بدون گارد یک نقطهٔ شبکه‌ای بی‌احراز بود؛
 *  خواندن نسخه‌ها فقط برای دارندهٔ مجوز مدیریت فرم‌ها. */
export async function listFormVersions(entityId: number) {
  const viewer = await requireUser();
  if (!(await can(viewer, "forms.manage"))) return [];
  const [def]''', "forms listFormVersions guard")

patch("src/app/actions/forms.ts", '''/** بارگذاری پاسخ‌های ذخیره‌شدهٔ یک پرونده برای فرم‌های مشخص */
export async function loadAnswersForCase(applicationId: string, definitionIds: number[]) {
  if (!definitionIds.length) return new Map<number, { version: number; answers: Record<string, unknown> }>();''',
'''/** بارگذاری پاسخ‌های ذخیره‌شدهٔ یک پرونده برای فرم‌های مشخص — ممیزی امنیتی
 *  ۲.۳۱.۰ (IDOR بحرانی): پیش‌تر بدون هیچ گاردی، پاسخ‌های هر پرونده با UUID
 *  قابل خواندن بود؛ حالا محدودهٔ همان کاربر (نقش/استان/شهرستان/مالکیت)
 *  سمت سرور اعمال می‌شود. */
export async function loadAnswersForCase(applicationId: string, definitionIds: number[]) {
  const viewer = await requireUser();
  const scoped = await getCaseForUser(viewer, applicationId);
  if (!scoped) return new Map<number, { version: number; answers: Record<string, unknown> }>();
  if (!definitionIds.length) return new Map<number, { version: number; answers: Record<string, unknown> }>();''', "forms loadAnswers guard")

patch("src/app/actions/forms.ts", '''import { audit, requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";''',
'''import { audit, requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getCaseForUser } from "@/lib/data";''', "forms import getCaseForUser")

print("PHASE-A done")
