#!/usr/bin/env python3
# ممیزی امنیتی ۲.۳۱.۰ — فاز B: صفحهٔ /mfa-setup، رابط ثبت‌نام MFA در فرم ورود،
# رفع IDORهای کلاس‌ها/مدیریت/پرونده‌ها، سخت‌سازی آپلود پوستر و SVG، و پ۱ (seed/CI/رمز).

def patch(path, old, new, tag):
    c = open(path).read()
    n = c.count(old)
    assert n == 1, f"{tag}: expected 1 occurrence in {path}, found {n}"
    open(path, "w").write(c.replace(old, new))
    print(f"OK {tag}")

# ============ صفحهٔ /mfa-setup (خارج از workspace — بدون حلقهٔ ریدایرکت) ============
open("src/app/mfa-setup/page.tsx", "w").write('''import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { mfaRequiredForAccount } from "@/lib/mfa";
import { MfaDisabledPanel } from "@/components/mfa-form";

// ممیزی امنیتی ۲.۳۱.۰ — صفحهٔ الزام‌دار ثبت‌نام MFA (اولویت ۲): کاربر نقش‌دارِ
// بدون MFA از requireUser به همین صفحه هدایت می‌شود؛ صفحه بیرون از گروه
// (workspace) است تا چرخهٔ ریدایرکت نسازد و فقط با نشستِ موجود باز می‌شود.
export const metadata = { title: "راه‌اندازی احراز هویت دومرحله‌ای — سامانه جامع فعالان قرآنی" };

export default async function MfaSetupPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mfaEnabled || !mfaRequiredForAccount(user)) redirect("/dashboard");
  return <main className="auth-shell">
    <div className="auth-card">
      <h1 className="auth-title">فعال‌سازی اجباری احراز هویت دومرحله‌ای</h1>
      <p className="auth-sub">دسترسی مدیریتی شما تا تکمیل راه‌اندازی احراز هویت دومرحله‌ای باز نمی‌شود. با اپلیکیشن احراز هویت (مثل Google Authenticator) بارکد را بخوانید و کد شش‌رقمی را وارد کنید.</p>
      <MfaDisabledPanel required />
    </div>
  </main>;
}
''')
print("OK mfa-setup page")

# ============ auth-form.tsx — فرم ثبت‌نام MFA در جریان ورود ============
patch("src/components/auth-form.tsx", '''function MfaChallengeForm({ mfaToken, onBack }: { mfaToken: string; onBack: () => void }) {''',
'''// ممیزی امنیتی ۲.۳۱.۰ — ثبت‌نام اجباری MFA در جریان ورود: مدیر بدون MFA
// پس از گذرواژه، بارکد را می‌بیند و با کد اپلیکیشن هم‌زمان ثبت و وارد می‌شود.
function MfaEnrollForm({ mfaToken, secret, qrDataUrl }: { mfaToken: string; secret: string; qrDataUrl: string }) {
  const [state, action, pending] = useActionState(verifyMfaLoginAction, { mfaToken, secret, qrDataUrl });
  const shownSecret = state.secret || secret;
  const shownQr = state.qrDataUrl || qrDataUrl;
  return <form action={action} className="auth-form">
    <input type="hidden" name="mfaToken" value={state.mfaToken || mfaToken} />
    <input type="hidden" name="secret" value={shownSecret} />
    <div className="mfa-enroll-qr"><Image src={shownQr} alt="بارکد راه‌اندازی احراز هویت دومرحله‌ای" width={220} height={220} unoptimized /></div>
    <label>کد راه‌اندازی (برای ورود دستی)<div className="input-icon"><ShieldCheck size={18} /><code dir="ltr" className="mfa-secret-code">{shownSecret}</code></div></label>
    <label>کد شش‌رقمی اپلیکیشن<div className="input-icon"><ShieldCheck size={18} /><input dir="ltr" name="code" autoComplete="one-time-code" inputMode="numeric" placeholder="۱۲۳۴۵۶" required maxLength={6} inputMode="numeric" autoFocus /></div><small>کد نمایش‌داده‌شده در اپلیکیشن احراز هویت را وارد کنید تا احراز هویت دومرحله‌ای فعال و وارد شوید.</small></label>
    {state.error && <div className="form-error" role="alert">{state.error}</div>}
    <button className="primary-button auth-submit" disabled={pending}>{pending ? <><LoaderCircle size={18} className="spin" /> در حال بررسی...</> : <>فعال‌سازی و ورود<ArrowLeft size={18} /></>}</button>
  </form>;
}

function MfaChallengeForm({ mfaToken, onBack }: { mfaToken: string; onBack: () => void }) {''', "auth-form enroll component")

patch("src/components/auth-form.tsx", '''  const activeMfaToken = mode === "login" && state.mfaToken && state.mfaToken !== dismissedMfaToken ? state.mfaToken : null;
  if (activeMfaToken) return <MfaChallengeForm mfaToken={activeMfaToken} onBack={() => setDismissedMfaToken(activeMfaToken)} />;''',
'''  const activeMfaToken = mode === "login" && state.mfaToken && state.mfaToken !== dismissedMfaToken ? state.mfaToken : null;
  if (activeMfaToken && state.mfaEnroll && state.secret && state.qrDataUrl) {
    return <MfaEnrollForm mfaToken={activeMfaToken} secret={state.secret} qrDataUrl={state.qrDataUrl} />;
  }
  if (activeMfaToken) return <MfaChallengeForm mfaToken={activeMfaToken} onBack={() => setDismissedMfaToken(activeMfaToken)} />;''', "auth-form enroll wiring")

patch("src/components/auth-form.tsx", '''import { loginAction, registerAction, setupAction, verifyMfaLoginAction } from "@/app/actions/auth";''',
'''import Image from "next/image";
import { loginAction, registerAction, setupAction, verifyMfaLoginAction } from "@/app/actions/auth";''', "auth-form image import")

# ============ پ۵ — classes actions: اتصال sessionId/reg به classId ============
patch("src/app/actions/classes.ts", '''  if (!(await canManageClass(actor, classId))) return { error: "دسترسی ندارید." };
  await db.delete(classSessions).where(eq(classSessions.id, sessionId));
  await audit(actor.id, "class_session_delete", "class_session", sessionId, `class=${classId}`);''',
'''  if (!(await canManageClass(actor, classId))) return { error: "دسترسی ندارید." };
  // ممیزی امنیتی ۲.۳۱.۰ (IDOR): شناسهٔ جلسه باید به همان کلاسِ بررسی‌شده تعلق
  // داشته باشد؛ وگرنه جلسهٔ کلاسی در شهرستان/استان دیگر حذف می‌شد.
  await db.delete(classSessions).where(and(eq(classSessions.id, sessionId), eq(classSessions.classId, classId)));
  await audit(actor.id, "class_session_delete", "class_session", sessionId, `class=${classId}`);''', "classes deleteSession bind")

patch("src/app/actions/classes.ts", '''  if (!(await canManageClass(actor, classId))) return { error: "دسترسی ندارید." };
  const result = await decideRegistration(actor, registrationId, approve, note);''',
'''  if (!(await canManageClass(actor, classId))) return { error: "دسترسی ندارید." };
  // ممیزی امنیتی ۲.۳۱.۰ (IDOR): classId بررسی‌شده به هستهٔ تصمیم منتقل می‌شود
  // تا ثبت‌نامِ کلاسِ دیگر (شهرستان/استان دیگر) تأیید/رد نشود.
  const result = await decideRegistration(actor, registrationId, approve, note, classId);''', "classes decide pass classId")

patch("src/app/actions/classes.ts", '''import { eq } from "drizzle-orm";''',
'''import { and, eq } from "drizzle-orm";''', "classes action and import")

# هستهٔ decideRegistration: قید classId
patch("src/lib/classes.ts", '''export async function decideRegistration(actor: SessionUser, registrationId: string, approve: boolean, note?: string): Promise<ClassFlowResult> {
  const result = await db.transaction(async (tx) => {
    const [reg] = await tx.select({ id: classRegistrations.id, classId: classRegistrations.classId, userId: classRegistrations.userId, status: classRegistrations.status })
      .from(classRegistrations).where(eq(classRegistrations.id, registrationId)).for("update").limit(1);''',
'''export async function decideRegistration(actor: SessionUser, registrationId: string, approve: boolean, note?: string, classId?: string): Promise<ClassFlowResult> {
  const result = await db.transaction(async (tx) => {
    // ممیزی امنیتی ۲.۳۱.۰ (IDOR): اگر classId از کنش ادمین آمده، ثبت‌نام باید
    // دقیقاً به همان کلاس تعلق داشته باشد؛ وگرنه رد (نوشتن بین‌دامنه‌ای ممنوع).
    const [reg] = await tx.select({ id: classRegistrations.id, classId: classRegistrations.classId, userId: classRegistrations.userId, status: classRegistrations.status })
      .from(classRegistrations).where(classId ? and(eq(classRegistrations.id, registrationId), eq(classRegistrations.classId, classId)) : eq(classRegistrations.id, registrationId)).for("update").limit(1);''', "lib decide bind classId")

# sendManualSms: مقصد فقط ثبت‌نام‌کردهٔ همان کلاس (یا استاد کلاس)
patch("src/lib/classes.ts", '''export async function sendManualSms(actor: SessionUser, classId: string, userId: string, text: string): Promise<ClassFlowResult> {
  const [person] = await db.select({ phone: users.phone, fullName: users.fullName }).from(users).where(eq(users.id, userId)).limit(1);
  const phone = person?.phone;
  if (!phone) return { ok: false, error: "شماره موبایلی برای این کاربر ثبت نشده است." };''',
'''export async function sendManualSms(actor: SessionUser, classId: string, userId: string, text: string): Promise<ClassFlowResult> {
  // ممیزی امنیتی ۲.۳۱.۰ (IDOR/هرزپیامک بین‌استانی): مقصد پیامک دستی باید
  // ثبت‌نام‌کردهٔ همین کلاس یا استاد آن باشد؛ ارسال به شمارهٔ هر حساب کشور ممنوع.
  const [enrolled] = await db.select({ id: classRegistrations.id }).from(classRegistrations)
    .where(and(eq(classRegistrations.classId, classId), eq(classRegistrations.userId, userId), eq(classRegistrations.status, "registered"))).limit(1);
  const [teacher] = await db.select({ id: classes.teacherId }).from(classes).where(and(eq(classes.id, classId), eq(classes.teacherId, userId))).limit(1);
  if (!enrolled && !teacher) return { ok: false, error: "کاربر مورد نظر در فهرست ثبت‌نام‌های این کلاس نیست." };
  const [person] = await db.select({ phone: users.phone, fullName: users.fullName }).from(users).where(eq(users.id, userId)).limit(1);
  const phone = person?.phone;
  if (!phone) return { ok: false, error: "شماره موبایلی برای این کاربر ثبت نشده است." };''', "lib sendManualSms registrant check")

# saveAttendance: فقط ثبت‌نام‌کرده‌های کلاس (یا استاد)
patch("src/lib/classes.ts", '''  if (!session) return { ok: false, error: "جلسه یافت نشد." };
  for (const entry of entries) {
    if (!ATTENDANCE_STATUSES.includes(entry.status)) return { ok: false, error: "وضعیت حضور نامعتبر است." };
    if (!isUuid(entry.userId)) return { ok: false, error: "شناسه کاربر نامعتبر است." };
  }''',
'''  if (!session) return { ok: false, error: "جلسه یافت نشد." };
  for (const entry of entries) {
    if (!ATTENDANCE_STATUSES.includes(entry.status)) return { ok: false, error: "وضعیت حضور نامعتبر است." };
    if (!isUuid(entry.userId)) return { ok: false, error: "شناسه کاربر نامعتبر است." };
  }
  // ممیزی امنیتی ۲.۳۱.۰ (صحت داده): حضور فقط برای ثبت‌نام‌کرده‌های همین کلاس
  // یا استاد آن ثبت می‌شود؛ ساخت ردیف حضور برای شناسهٔ دلخواه ممنوع است.
  const eligible = new Set<string>();
  for (const reg of await db.select({ userId: classRegistrations.userId }).from(classRegistrations).where(and(eq(classRegistrations.classId, classId), eq(classRegistrations.status, "registered")))) eligible.add(reg.userId);
  const [teacherRow] = await db.select({ teacherId: classes.teacherId }).from(classes).where(eq(classes.id, classId)).limit(1);
  if (teacherRow?.teacherId) eligible.add(teacherRow.teacherId);
  const outsider = entries.find((entry) => !eligible.has(entry.userId));
  if (outsider) return { ok: false, error: "یکی از کاربران در فهرست ثبت‌نام‌های این کلاس نیست." };''', "lib saveAttendance eligibility")

# ============ پ۵ — management.ts: قفل دامنهٔ شهرستان ============
patch("src/app/actions/management.ts", '''export async function createStaffAction(_state: ActionState, data: FormData): Promise<ActionState> {
  const actor = await requireUser();''',
'''// ممیزی امنیتی ۲.۳۱.۰ (اصلاح ارتقای شرطی): دارندهٔ users.manage فقط در
// محدودهٔ خودش حساب می‌سازد/ویرایش می‌کند — مدیر شهرستان به شهرستان خودش
// قفل است؛ سایر نقش‌ها (حتی با مجوز ماتریسی) اجازهٔ مدیریت حساب ندارند.
function staffTargetScope(actor: { effectiveRole: string; provinceId: number | null; countyId: number | null }, target: { provinceId: number | null; countyId: number | null; role: string }): string | null {
  if (actor.effectiveRole === "super_admin") return null;
  if (target.role === "super_admin" || target.role === "province_admin") return "حساب خارج از محدوده مدیریت شما است.";
  if (actor.effectiveRole === "province_admin") return actor.provinceId && target.provinceId === actor.provinceId ? null : "حساب خارج از محدوده مدیریت شما است.";
  if (actor.effectiveRole === "county_admin") return actor.provinceId && actor.countyId && target.provinceId === actor.provinceId && target.countyId === actor.countyId ? null : "حساب خارج از محدوده مدیریت شما است.";
  return "حساب خارج از محدوده مدیریت شما است.";
}

export async function createStaffAction(_state: ActionState, data: FormData): Promise<ActionState> {
  const actor = await requireUser();''', "management scope helper")

patch("src/app/actions/management.ts", '''  const rawProvince = Number(field(data, "provinceId", 10)); const rawCounty = Number(field(data, "countyId", 10));
  const provinceId = actor.effectiveRole === "province_admin" ? actor.provinceId : (rawProvince || null); const countyId = rawCounty || null;
  if (!provinceId || (actor.effectiveRole === "province_admin" && rawProvince !== provinceId)) return { error: "استان مجاز را انتخاب کنید." };''',
'''  const rawProvince = Number(field(data, "provinceId", 10)); const rawCounty = Number(field(data, "countyId", 10));
  // ممیزی امنیتی ۲.۳۱.۰ — جغرافیای حسابِ تازه از خودِ سازنده قفل می‌شود؛
  // مدیر شهرستان فقط در استان/شهرستان خودش می‌سازد (ورودی کلاینت معیار نیست).
  const provinceId = actor.effectiveRole === "province_admin" ? actor.provinceId : actor.effectiveRole === "county_admin" ? actor.provinceId : (rawProvince || null);
  const countyId = actor.effectiveRole === "county_admin" ? actor.countyId : rawCounty || null;
  if (!provinceId || (actor.effectiveRole === "province_admin" && rawProvince !== provinceId)) return { error: "استان مجاز را انتخاب کنید." };''', "management create geo pin")

patch("src/app/actions/management.ts", '''  const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  // الحاقیهٔ ۲.۳۰.۰ — حساب دوم‌نقشی (فعال + نقش سازمانی افزوده) هم قابل ویرایش است؛
  // محدودهٔ استان از province_id همان حساب (نقش افزوده) کنترل می‌شود.
  if (!target || (!["province_admin", "county_admin", "reviewer", "specialist"].includes(target.role) && !target.staffRole) || (actor.effectiveRole === "province_admin" && (!actor.provinceId || target.provinceId !== actor.provinceId || (target.role === "province_admin" && !target.staffRole)))) return { error: "حساب خارج از محدوده مدیریت شما است." };''',
'''  const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  // الحاقیهٔ ۲.۳۰.۰ — حساب دوم‌نقشی (فعال + نقش سازمانی افزوده) هم قابل ویرایش است؛
  // ممیزی امنیتی ۲.۳۱.۰ — دامنهٔ هدف با قاعدهٔ یکپارچهٔ staffTargetScope
  // کنترل می‌شود (مدیر شهرستان به شهرستان خودش قفل است؛ نقش‌های دیگر ممنوع).
  const targetScopeRole = target?.staffRole ?? target?.role;
  if (!target || (!["province_admin", "county_admin", "reviewer", "specialist"].includes(target.role) && !target.staffRole) || staffTargetScope(actor, { provinceId: target?.provinceId ?? null, countyId: target?.countyId ?? null, role: targetScopeRole ?? "" }) !== null) return { error: "حساب خارج از محدوده مدیریت شما است." };''', "management update scope")

patch("src/app/actions/management.ts", '''  const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (target?.deletedAt) redirect("/users?m=" + stashFlash("این حساب به‌صورت امن حذف شده است."));
  if (!target || target.role === "super_admin" || (actor.effectiveRole === "province_admin" && (!actor.provinceId || target.provinceId !== actor.provinceId || (target.role === "province_admin" && !target.staffRole)))) redirect("/users?m=" + stashFlash("کاربر خارج از محدوده مجاز است."));''',
'''  const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (target?.deletedAt) redirect("/users?m=" + stashFlash("این حساب به‌صورت امن حذف شده است."));
  // ممیزی امنیتی ۲.۳۱.۰ — فعال/غیرفعال‌سازی نیز با قاعدهٔ یکپارچهٔ دامنه.
  const toggleScopeRole = target?.staffRole ?? target?.role;
  if (!target || target.role === "super_admin" || staffTargetScope(actor, { provinceId: target?.provinceId ?? null, countyId: target?.countyId ?? null, role: toggleScopeRole ?? "" }) !== null) redirect("/users?m=" + stashFlash("کاربر خارج از محدوده مجاز است."));''', "management toggle scope")

patch("src/app/actions/management.ts", '''  const rawProvince = Number(field(data, "provinceId", 10)); const countyId = Number(field(data, "countyId", 10)) || null;
  const provinceId = actor.effectiveRole === "province_admin" ? actor.provinceId : (rawProvince || null);
  if (!provinceId || (actor.effectiveRole === "province_admin" && rawProvince !== provinceId)) return { error: "استان مجاز را انتخاب کنید." };''',
'''  const rawProvince = Number(field(data, "provinceId", 10)); const countyId = Number(field(data, "countyId", 10)) || null;
  // ممیزی امنیتی ۲.۳۱.۰ — انتقال حساب به استانِ دلخواه ممنوع؛ جغرافیای مقصد
  // برای مدیر شهرستان به محدودهٔ خودش قفل می‌شود.
  const provinceId = actor.effectiveRole === "province_admin" ? actor.provinceId : actor.effectiveRole === "county_admin" ? actor.provinceId : (rawProvince || null);
  if (actor.effectiveRole === "county_admin" && countyId && countyId !== actor.countyId) return { error: "شهرستان خارج از محدوده مدیریت شما است." };
  if (!provinceId || (actor.effectiveRole === "province_admin" && rawProvince !== provinceId)) return { error: "استان مجاز را انتخاب کنید." };''', "management update geo pin")

# attachStaffRoleAction: جغرافیای نقش افزوده از خودِ سازنده قفل شود
patch("src/app/actions/management.ts", '''  const rawProvince = Number(field(data, "provinceId", 10)); const countyId = Number(field(data, "countyId", 10)) || null;
  const provinceId = actor.effectiveRole === "province_admin" ? actor.provinceId : (rawProvince || null);
  if (!provinceId || (actor.effectiveRole === "province_admin" && rawProvince !== provinceId)) return { error: "استان مجاز را انتخاب کنید." };
  const [province] = await db.select({ id: provinces.id }).from(provinces).where(eq(provinces.id, provinceId)).limit(1);
  if (!province) return { error: "استان معتبر نیست." };
  if (countyId) {
    const [county] = await db.select().from(counties).where(and(eq(counties.id, countyId), eq(counties.provinceId, provinceId))).limit(1);
    if (!county) return { error: "شهرستان با استان سازگار نیست." };
  }''',
'''  const rawProvince = Number(field(data, "provinceId", 10)); const countyId = Number(field(data, "countyId", 10)) || null;
  // ممیزی امنیتی ۲.۳۱.۰ — نقش سازمانیِ افزوده فقط در محدودهٔ خودِ تخصیص‌دهنده.
  const provinceId = actor.effectiveRole === "province_admin" ? actor.provinceId : actor.effectiveRole === "county_admin" ? actor.provinceId : (rawProvince || null);
  const scopedCounty = actor.effectiveRole === "county_admin" ? actor.countyId : countyId;
  if (!provinceId || (actor.effectiveRole === "province_admin" && rawProvince !== provinceId)) return { error: "استان مجاز را انتخاب کنید." };
  const [province] = await db.select({ id: provinces.id }).from(provinces).where(eq(provinces.id, provinceId)).limit(1);
  if (!province) return { error: "استان معتبر نیست." };
  if (scopedCounty) {
    const [county] = await db.select().from(counties).where(and(eq(counties.id, scopedCounty), eq(counties.provinceId, provinceId))).limit(1);
    if (!county) return { error: "شهرستان با استان سازگار نیست." };
  }''', "management attach geo pin")

# ============ پ۵ — cases.ts: گارد صریح cases.edit روی آپلودها ============
patch("src/app/actions/cases.ts", '''export async function uploadDocumentAction(id: string, _state: ActionState, data: FormData): Promise<ActionState> {
  const user = await requireUser(); const row = await getCaseForUser(user, id);
  if (!row || !EDITABLE_STATUSES.includes(row.application.status as EditableStatus)) return { error: "بارگذاری در این وضعیت مجاز نیست." };''',
'''export async function uploadDocumentAction(id: string, _state: ActionState, data: FormData): Promise<ActionState> {
  const user = await requireUser(); const row = await getCaseForUser(user, id);
  // ممیزی امنیتی ۲.۳۱.۰ — گارد صریح مجوز ویرایش (دفاع در عمق؛ کارشناسِ بیننده
  // بدون مجوز ویرایش هرگز آپلودگر را نمی‌بیند).
  if (!row || !(await can(user, "cases.edit")) || !EDITABLE_STATUSES.includes(row.application.status as EditableStatus)) return { error: "بارگذاری در این وضعیت مجاز نیست." };''', "cases upload doc can")

patch("src/app/actions/cases.ts", '''export async function uploadFormFileAction(id: string, _state: ActionState, data: FormData): Promise<ActionState> {
  const user = await requireUser(); const row = await getCaseForUser(user, id);
  if (!row || !EDITABLE_STATUSES.includes(row.application.status as EditableStatus)) return { error: "بارگذاری در این وضعیت مجاز نیست." };''',
'''export async function uploadFormFileAction(id: string, _state: ActionState, data: FormData): Promise<ActionState> {
  const user = await requireUser(); const row = await getCaseForUser(user, id);
  // ممیزی امنیتی ۲.۳۱.۰ — گارد صریح مجوز ویرایش (دفاع در عمق).
  if (!row || !(await can(user, "cases.edit")) || !EDITABLE_STATUSES.includes(row.application.status as EditableStatus)) return { error: "بارگذاری در این وضعیت مجاز نیست." };''', "cases upload formfile can")

# ============ پ۶ — پوستر کلاس: تشخیص بایت واقعی ============
patch("src/app/actions/classes.ts", '''async function parsePoster(data: FormData): Promise<{ bytes?: Buffer; mime?: string; name?: string; error?: string }> {
  const file = data.get("poster");
  if (!(file instanceof File) || file.size === 0) return {};
  if (file.size > MAX_POSTER_BYTES) return { error: "حجم پوستر باید کمتر از یک مگابایت باشد." };
  if (!POSTER_MIMES.includes(file.type)) return { error: "پوستر باید تصویر PNG یا JPG یا WebP باشد." };
  return { bytes: Buffer.from(await file.arrayBuffer()), mime: file.type, name: file.name.slice(0, 180) };
}''',
'''async function parsePoster(data: FormData): Promise<{ bytes?: Buffer; mime?: string; name?: string; error?: string }> {
  const file = data.get("poster");
  if (!(file instanceof File) || file.size === 0) return {};
  if (file.size > MAX_POSTER_BYTES) return { error: "حجم پوستر باید کمتر از یک مگابایت باشد." };
  if (!POSTER_MIMES.includes(file.type)) return { error: "پوستر باید تصویر PNG یا JPG یا WebP باشد." };
  // ممیزی امنیتی ۲.۳۱.۰ — تشخیص فرمت از بایت‌های واقعی؛ MIME کلاینت معیار نیست.
  const bytes = Buffer.from(await file.arrayBuffer());
  const sniffed = sniffLogoImage(bytes);
  if (!sniffed || !POSTER_MIMES.includes(sniffed.mime)) return { error: "پوستر باید تصویر PNG یا JPG یا WebP باشد." };
  return { bytes, mime: sniffed.mime, name: file.name.slice(0, 180) };
}''', "classes poster magic bytes")

# ============ پ۶ — SVG denylist گسترده‌تر ============
patch("src/lib/site-settings.ts", '''const SVG_FORBIDDEN = ["<script", "javascript:", "onload=", "onerror=", "onclick=", "onmouseover=", "<!entity", "<foreignobject", "data:text/html", "data:image/svg+xml;base64"];''',
'''// ممیزی امنیتی ۲.۳۱.۰ — فهرست سیاه SVG گسترده‌تر: handlerهای جاافتاده و
// عناصر انیمیشن/سِت که می‌توانند اجرای رویداد یا فیشینگ بسازند.
const SVG_FORBIDDEN = ["<script", "javascript:", "onload=", "onerror=", "onclick=", "onmouseover=", "onfocusin=", "onfocus=", "onbegin=", "<!entity", "<foreignobject", "data:text/html", "data:image/svg+xml;base64", "<animate", "<set ", "<handler", "xlink:href=\\"javascript", "&colon;", "&#58;"];''', "site-settings svg denylist")

print("PHASE-B done")
