"use server";
import { and, count, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { stashFlash } from "@/lib/flash";
import { db } from "@/db";
import { activistOrganizations, activistWritings, activists, activityRecords, appeals, applicationVersions, applications, auditLogs, certificates, classesCounties, correctionRequests, counties, customRoles, documents, documentRequests, educationRecords, educationalCourses, emailVerificationTokens, events, expertNotes, expertReferrals, mfaRecoveryCodes, messageBroadcasts, messageOutbox, notifications, organizations, passwordResetTokens, pendingMfaSessions, provinces, sessions, specialties, statusHistory, userSpecialties, users, workHistory } from "@/db/schema";
import { syncManagerRecipients } from "@/lib/manager-sms";
import { specialtyUsageParts } from "@/lib/specialty-usage";
import { purgeUserAccount, removeUserFiles } from "@/lib/user-purge";
import { audit, hashPassword, requireUser } from "@/lib/auth";
import { normalizeDigits, normalizeText, faNumber } from "@/lib/format";
import { validIranMobile, validPasswordFormat, PASSWORD_POLICY_ERROR } from "@/lib/validation";
import { can } from "@/lib/permissions";
import type { ActionState } from "@/lib/action-state";
import type { UserRole } from "@/lib/constants";
import { isUuid } from "@/lib/workflow-utils";
const field = (data: FormData, key: string, max = 250) => normalizeText(String(data.get(key) || "")).slice(0, max);

// ممیزی امنیتی ۲.۳۱.۰ (اصلاح ارتقای شرطی): دارندهٔ users.manage فقط در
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
  const actor = await requireUser();
  if (!(await can(actor, "users.manage"))) return { error: "مجوز مدیریت کاربران ندارید." };
  const firstName = field(data, "firstName", 80), lastName = field(data, "lastName", 100);
  const email = field(data, "email", 254).toLowerCase(), role = field(data, "role", 30) as UserRole;
  const phone = normalizeDigits(String(data.get("phone") || "")).slice(0, 20);
  const password = String(data.get("password") || "");
  const allowed: UserRole[] = actor.effectiveRole === "super_admin" ? ["province_admin", "county_admin", "reviewer", "specialist"] : ["county_admin", "reviewer", "specialist"];
  if (firstName.length < 2 || lastName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email !== "" || !validPasswordFormat(password) || !allowed.includes(role)) return { error: "نام، نام خانوادگی، نقش و گذرواژه معتبر (حداقل ۸ نویسه با حروف بزرگ، کوچک و عدد) را بررسی کنید." };
  if (!validIranMobile(phone)) return { error: "شماره موبایل معتبر الزامی است؛ ورود کاربر با همین شماره انجام می‌شود. مانند ۰۹۱۲۳۴۵۶۷۸۹." };
  const rawProvince = Number(field(data, "provinceId", 10)); const rawCounty = Number(field(data, "countyId", 10));
  // ممیزی امنیتی ۲.۳۱.۰ — جغرافیای حسابِ تازه از خودِ سازنده قفل می‌شود؛
  // مدیر شهرستان فقط در استان/شهرستان خودش می‌سازد (ورودی کلاینت معیار نیست).
  const provinceId = actor.effectiveRole === "province_admin" ? actor.provinceId : actor.effectiveRole === "county_admin" ? actor.provinceId : (rawProvince || null);
  const countyId = actor.effectiveRole === "county_admin" ? actor.countyId : rawCounty || null;
  if (!provinceId || (actor.effectiveRole === "province_admin" && rawProvince !== provinceId)) return { error: "استان مجاز را انتخاب کنید." };
  const [province] = await db.select({ id: provinces.id }).from(provinces).where(eq(provinces.id, provinceId)).limit(1);
  if (!province) return { error: "استان معتبر نیست." };
  if (countyId) {
    const [county] = await db.select().from(counties).where(and(eq(counties.id, countyId), eq(counties.provinceId, provinceId))).limit(1);
    if (!county) return { error: "شهرستان با استان سازگار نیست." };
  }
  if (role === "county_admin" && !countyId) return { error: "برای مدیر شهرستان انتخاب شهرستان الزامی است." };
  if (role === "province_admin" && countyId) return { error: "محدوده مدیر استانی باید کل استان باشد؛ شهرستان را انتخاب نکنید." };
  const [phoneTaken] = await db.select({ id: users.id }).from(users).where(eq(users.phone, phone)).limit(1);
  if (phoneTaken) return { error: "این شماره موبایل قبلاً برای حساب دیگری ثبت شده است." };
  // الحاقیهٔ ۲.۱۵.۲ — تخصیص نقش سفارشی هنگام ایجاد کاربر؛ فقط از سوی مدیر ارشد.
  // نقش بالا مبنای محدودهٔ جغرافیایی می‌ماند و مجوزها در نشست از نقش سفارشی خوانده می‌شود.
  const rawCustomRole = field(data, "customRoleId", 40);
  let customRoleId: string | null = null;
  if (rawCustomRole) {
    if (actor.effectiveRole !== "super_admin") return { error: "تخصیص نقش سفارشی فقط از سوی مدیر ارشد مجاز است." };
    if (!isUuid(rawCustomRole)) return { error: "نقش سفارشی انتخاب‌شده معتبر نیست." };
    const [customRole] = await db.select({ id: customRoles.id }).from(customRoles).where(eq(customRoles.id, rawCustomRole)).limit(1);
    if (!customRole) return { error: "نقش سفارشی انتخاب‌شده معتبر نیست." };
    customRoleId = rawCustomRole;
  }
  const specialtyIds = [...new Set(data.getAll("specialtyIds").map((v) => Number(v)).filter((v) => Number.isSafeInteger(v) && v > 0))];
  if (role === "specialist") {
    if (!specialtyIds.length || specialtyIds.length > 10) return { error: "برای کارشناس تخصصی، حداقل یک حوزه معتبر انتخاب کنید." };
    const found = await db.select({ id: specialties.id }).from(specialties).where(inArray(specialties.id, specialtyIds));
    if (found.length !== specialtyIds.length) return { error: "یکی از حوزه‌های تخصصی معتبر نیست." };
  }
  try {
    const passwordHash = await hashPassword(password);
    const fullName = normalizeText(`${firstName} ${lastName}`);
    await db.transaction(async (tx) => {
      const [created] = await tx.insert(users).values({ fullName, firstName, lastName, email: email || null, phone, role, passwordHash, provinceId, countyId, customRoleId }).returning({ id: users.id });
      if (role === "specialist") await tx.insert(userSpecialties).values(specialtyIds.map((specialtyId) => ({ userId: created.id, specialtyId })));
      await tx.insert(auditLogs).values({ actorId: actor.id, action: "create_staff", targetType: "user", targetId: created.id, detail: customRoleId ? `${role}|custom:${customRoleId}` : role });
    });
  } catch { return { error: "ایجاد کاربر انجام نشد؛ ممکن است شماره موبایل یا ایمیل تکراری باشد." }; }
  // الحاقیهٔ ۲.۱۶.۰ — همگام‌سازی خودکار فهرست پیامکی مدیران پس از هر تغییر کاربر
  await syncManagerRecipients(actor.id).catch(() => {});
  revalidatePath("/users"); redirect("/users?m=" + stashFlash("کاربر با موفقیت ایجاد شد."));
}

export async function updateStaffAction(_state: ActionState, data: FormData): Promise<ActionState> {
  const actor = await requireUser(); const id = field(data, "userId", 40);
  if (!(await can(actor, "users.manage")) || !isUuid(id) || id === actor.id) return { error: "ویرایش این حساب مجاز نیست." };
  const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  // الحاقیهٔ ۲.۳۰.۰ — حساب دوم‌نقشی (فعال + نقش سازمانی افزوده) هم قابل ویرایش است؛
  // ممیزی امنیتی ۲.۳۱.۰ — دامنهٔ هدف با قاعدهٔ یکپارچهٔ staffTargetScope
  // کنترل می‌شود (مدیر شهرستان به شهرستان خودش قفل است؛ نقش‌های دیگر ممنوع).
  const targetScopeRole = target?.staffRole ?? target?.role;
  if (!target || (!["province_admin", "county_admin", "reviewer", "specialist"].includes(target.role) && !target.staffRole) || staffTargetScope(actor, { provinceId: target?.provinceId ?? null, countyId: target?.countyId ?? null, role: targetScopeRole ?? "" }) !== null) return { error: "حساب خارج از محدوده مدیریت شما است." };
  if (target.deletedAt) return { error: "این حساب به‌صورت امن حذف شده و قابل ویرایش نیست." };
  const firstName = field(data, "firstName", 80), lastName = field(data, "lastName", 100), role = field(data, "role", 30) as UserRole;
  const phone = normalizeDigits(String(data.get("phone") || "")).slice(0, 20);
  const fullName = normalizeText(`${firstName} ${lastName}`);
  const allowed: UserRole[] = actor.effectiveRole === "super_admin" ? ["province_admin", "county_admin", "reviewer", "specialist"] : ["county_admin", "reviewer", "specialist"];
  const rawProvince = Number(field(data, "provinceId", 10)), countyId = Number(field(data, "countyId", 10)) || null;
  // ممیزی امنیتی ۲.۳۱.۰ — جغرافیای مقصد برای مدیر شهرستان به محدودهٔ خودش قفل است.
  const provinceId = actor.effectiveRole === "province_admin" ? actor.provinceId : actor.effectiveRole === "county_admin" ? actor.provinceId : rawProvince || null;
  if (actor.effectiveRole === "county_admin" && countyId && countyId !== actor.countyId) return { error: "شهرستان خارج از محدوده مدیریت شما است." };
  if (firstName.length < 2 || lastName.length < 2 || !allowed.includes(role) || !provinceId || (actor.effectiveRole === "province_admin" && rawProvince !== provinceId)) return { error: "نام، نام خانوادگی، نقش و استان مجاز را بررسی کنید." };
  if (!validIranMobile(phone)) return { error: "شماره همراه معتبر الزامی است؛ ورود کاربر با همین شماره انجام می‌شود. مانند ۰۹۱۲۱۲۳۴۵۶۷." };
  const [province] = await db.select({ id: provinces.id }).from(provinces).where(eq(provinces.id, provinceId)).limit(1);
  if (!province) return { error: "استان معتبر نیست." };
  if (countyId) { const [county] = await db.select().from(counties).where(and(eq(counties.id, countyId), eq(counties.provinceId, provinceId))).limit(1); if (!county) return { error: "شهرستان با استان سازگار نیست." }; }
  if (role === "county_admin" && !countyId) return { error: "برای مدیر شهرستان، انتخاب شهرستان الزامی است." };
  if (role === "province_admin" && countyId) return { error: "محدوده مدیر استانی باید کل استان باشد." };
  const specialtyIds = [...new Set(data.getAll("specialtyIds").map((v) => Number(v)).filter((v) => Number.isSafeInteger(v) && v > 0))];
  if (role === "specialist") {
    if (!specialtyIds.length || specialtyIds.length > 10) return { error: "حداقل یک حوزه تخصصی معتبر انتخاب کنید." };
    const found = await db.select({ id: specialties.id }).from(specialties).where(inArray(specialties.id, specialtyIds));
    if (found.length !== specialtyIds.length) return { error: "یکی از حوزه‌های تخصصی معتبر نیست." };
  }
  const currentSpecialties = await db.select({ id: userSpecialties.specialtyId }).from(userSpecialties).where(eq(userSpecialties.userId, id));
  const currentSet = new Set(currentSpecialties.map((item) => item.id)); const nextSet = new Set(specialtyIds);
  const specialtiesChanged = currentSet.size !== nextSet.size || [...currentSet].some((item) => !nextSet.has(item));
  // Custom-role assignment is a global capability reserved to the super admin.
  const rawCustomRole = field(data, "customRoleId", 40);
  const customRoleId = isUuid(rawCustomRole) ? rawCustomRole : null;
  let customRoleChanged = false;
  if (actor.effectiveRole === "super_admin") {
    if (customRoleId) {
      const [customRole] = await db.select({ id: customRoles.id }).from(customRoles).where(eq(customRoles.id, customRoleId)).limit(1);
      if (!customRole) return { error: "نقش سفارشی انتخاب‌شده معتبر نیست." };
    }
    customRoleChanged = (target.customRoleId ?? null) !== customRoleId;
  }
  // الحاقیهٔ ۲.۳۰.۰ — در حساب دوم‌نقشی، فرم «نقش» همان نقش سازمانی افزوده را ویرایش
  // می‌کند و نقش پایهٔ فعال دست‌نخورده می‌ماند؛ detachStaffRole نقش افزوده را حذف می‌کند.
  const hybrid = target.role === "activist" && !!target.staffRole;
  const detach = hybrid && field(data, "detachStaffRole", 6) === "1";
  if (detach && ["county_admin", "reviewer", "specialist"].includes(role) && role !== target.staffRole) return { error: "حذف نقش و تغییر نقش هم‌زمان ممکن نیست؛ ابتدا حذف را ذخیره کنید." };
  const changedAccess = detach || (hybrid ? target.staffRole !== role : target.role !== role) || target.provinceId !== provinceId || target.countyId !== countyId || (role === "specialist" && specialtiesChanged) || customRoleChanged;
  if (changedAccess) {
    const [assigned] = await db.select({ id: applications.id }).from(applications).where(and(eq(applications.assignedExpertId, id), inArray(applications.status, ["pending", "specialist_review", "needs_correction", "ready"]))).limit(1);
    const [referral] = await db.select({ id: expertReferrals.id }).from(expertReferrals).where(and(eq(expertReferrals.specialistId, id), eq(expertReferrals.status, "pending"))).limit(1);
    const [appeal] = await db.select({ id: appeals.id }).from(appeals).where(and(eq(appeals.assignedTo, id), eq(appeals.status, "open"))).limit(1);
    if (assigned || referral || appeal) return { error: "ابتدا ارجاع‌ها یا اعتراض‌های باز کاربر را تعیین تکلیف کنید." };
  }
  try {
    await db.transaction(async (tx) => {
      if (hybrid) {
        // الحاقیهٔ ۲.۳۰.۰ — نقش پایهٔ فعال تغییر نمی‌کند؛ فقط لایهٔ سازمانی.
        if (detach) {
          await tx.update(users).set({ fullName, phone: phone || null, staffRole: null, customRoleId: null, provinceId: null, countyId: null }).where(eq(users.id, id));
        } else {
          await tx.update(users).set({ fullName, staffRole: role, provinceId, countyId, phone: phone || null, ...(actor.effectiveRole === "super_admin" ? { customRoleId } : {}) }).where(eq(users.id, id));
          if (role === "specialist") { await tx.delete(userSpecialties).where(eq(userSpecialties.userId, id)); await tx.insert(userSpecialties).values(specialtyIds.map((specialtyId) => ({ userId:id, specialtyId }))); }
        }
        if (detach) { await tx.delete(userSpecialties).where(eq(userSpecialties.userId, id)); await tx.delete(sessions).where(eq(sessions.userId, id)); }
        await tx.insert(auditLogs).values({ actorId:actor.id, action:"update_staff", targetType:"user", targetId:id, detail: detach ? "detach_staff_role" : `staff:${role}${customRoleChanged ? `|custom:${customRoleId || "none"}` : ""}` });
      } else {
        await tx.update(users).set({ fullName, role, provinceId, countyId, phone: phone || null, ...(actor.effectiveRole === "super_admin" ? { customRoleId } : {}) }).where(eq(users.id, id));
        if (changedAccess) { await tx.delete(userSpecialties).where(eq(userSpecialties.userId, id)); if (role === "specialist") await tx.insert(userSpecialties).values(specialtyIds.map((specialtyId) => ({ userId:id, specialtyId }))); await tx.delete(sessions).where(eq(sessions.userId, id)); }
        await tx.insert(auditLogs).values({ actorId:actor.id, action:"update_staff", targetType:"user", targetId:id, detail: customRoleChanged ? `${role}|custom:${customRoleId || "none"}` : role });
      }
    });
  } catch { return { error: "ویرایش کاربر انجام نشد؛ دوباره تلاش کنید." }; }
  // الحاقیهٔ ۲.۱۶.۰ — همگام‌سازی خودکار فهرست پیامکی مدیران پس از هر تغییر کاربر
  await syncManagerRecipients(actor.id).catch(() => {});
  revalidatePath("/users"); redirect("/users?m=" + stashFlash("اطلاعات کاربر به‌روزرسانی شد."));
}

// الحاقیهٔ ۲.۳۰.۰ — افزودن نقش مدیریتی/کارشناسی به یک حساب موجود (معمولاً فعال
// قرآنی ثبت‌نام‌شده) با همان شماره موبایل و کد ملی، بدون حساب دوم و بدون
// ثبت‌نام مجدد. نقش پایهٔ حساب دست‌نخورده می‌ماند و مجوزها از اجتماع دو نقش می‌آید.
export async function attachStaffRoleAction(_state: ActionState, data: FormData): Promise<ActionState> {
  const actor = await requireUser();
  if (!(await can(actor, "users.manage"))) return { error: "مجوز مدیریت کاربران ندارید." };
  const phone = normalizeDigits(String(data.get("phone") || "")).slice(0, 20);
  if (!validIranMobile(phone)) return { error: "شماره موبایل حساب را مانند ۰۹۱۲۳۴۵۶۷۸۹ وارد کنید." };
  const [target] = await db.select().from(users).where(eq(users.phone, phone)).limit(1);
  if (!target || target.deletedAt || !target.active) return { error: "حساب فعالی با این شماره موبایل یافت نشد؛ برای کاربر تازه از «ایجاد کاربر سازمانی» استفاده کنید." };
  if (target.id === actor.id) return { error: "نقش سازمانی به حساب خودتان قابل تخصیص نیست." };
  if (target.role !== "activist") return { error: "این حساب سازمانی است؛ نقش آن را از «ویرایش کاربر» تغییر دهید." };
  if (target.staffRole) return { error: "این حساب هم‌اکنون نقش سازمانی دارد؛ از «ویرایش کاربر» استفاده کنید." };
  const role = field(data, "role", 30) as UserRole;
  const allowed: UserRole[] = actor.effectiveRole === "super_admin" ? ["province_admin", "county_admin", "reviewer", "specialist"] : ["county_admin", "reviewer", "specialist"];
  if (!allowed.includes(role)) return { error: "نقش انتخاب‌شده در محدودهٔ مجاز شما نیست." };
  const rawProvince = Number(field(data, "provinceId", 10)); const countyId = Number(field(data, "countyId", 10)) || null;
  // ممیزی امنیتی ۲.۳۱.۰ — انتقال حساب به استانِ دلخواه ممنوع؛ جغرافیای مقصد
  // برای مدیر شهرستان به محدودهٔ خودش قفل می‌شود.
  const provinceId = actor.effectiveRole === "province_admin" ? actor.provinceId : actor.effectiveRole === "county_admin" ? actor.provinceId : (rawProvince || null);
  // ممیزی امنیتی ۲.۳۱.۰ — شهرستانِ نقش افزودهٔ مدیر شهرستان خودکار به محدودهٔ
  // خودش قفل می‌شود (ورودی کلاینت صرفاً در همان محدوده پذیرفته می‌شود).
  const scopedCountyId = actor.effectiveRole === "county_admin" ? actor.countyId : countyId;
  if (!provinceId || (actor.effectiveRole === "province_admin" && rawProvince !== provinceId)) return { error: "استان مجاز را انتخاب کنید." };
  const [province] = await db.select({ id: provinces.id }).from(provinces).where(eq(provinces.id, provinceId)).limit(1);
  if (!province) return { error: "استان معتبر نیست." };
  if (scopedCountyId) {
    const [county] = await db.select().from(counties).where(and(eq(counties.id, scopedCountyId), eq(counties.provinceId, provinceId))).limit(1);
    if (!county) return { error: "شهرستان با استان سازگار نیست." };
  }
  if (role === "county_admin" && !scopedCountyId) return { error: "برای مدیر شهرستان انتخاب شهرستان الزامی است." };
  if (role === "province_admin" && countyId) return { error: "محدوده مدیر استانی باید کل استان باشد؛ شهرستان را انتخاب نکنید." };
  const rawCustomRole = field(data, "customRoleId", 40);
  let customRoleId: string | null = null;
  if (rawCustomRole) {
    if (actor.effectiveRole !== "super_admin") return { error: "تخصیص نقش سفارشی فقط از سوی مدیر ارشد مجاز است." };
    if (!isUuid(rawCustomRole)) return { error: "نقش سفارشی انتخاب‌شده معتبر نیست." };
    const [customRole] = await db.select({ id: customRoles.id }).from(customRoles).where(eq(customRoles.id, rawCustomRole)).limit(1);
    if (!customRole) return { error: "نقش سفارشی انتخاب‌شده معتبر نیست." };
    customRoleId = rawCustomRole;
  }
  const specialtyIds = [...new Set(data.getAll("specialtyIds").map((v) => Number(v)).filter((v) => Number.isSafeInteger(v) && v > 0))];
  if (role === "specialist") {
    if (!specialtyIds.length || specialtyIds.length > 10) return { error: "برای کارشناس تخصصی، حداقل یک حوزه معتبر انتخاب کنید." };
    const found = await db.select({ id: specialties.id }).from(specialties).where(inArray(specialties.id, specialtyIds));
    if (found.length !== specialtyIds.length) return { error: "یکی از حوزه‌های تخصصی معتبر نیست." };
  }
  try {
    await db.transaction(async (tx) => {
      await tx.update(users).set({ staffRole: role, provinceId, countyId, ...(customRoleId ? { customRoleId } : {}) }).where(eq(users.id, target.id));
      if (role === "specialist") await tx.insert(userSpecialties).values(specialtyIds.map((specialtyId) => ({ userId: target.id, specialtyId })));
      await tx.insert(auditLogs).values({ actorId: actor.id, action: "attach_staff_role", targetType: "user", targetId: target.id, detail: customRoleId ? `${role}|custom:${customRoleId}` : role });
    });
  } catch { return { error: "تخصیص نقش انجام نشد؛ دوباره تلاش کنید." }; }
  await syncManagerRecipients(actor.id).catch(() => {});
  revalidatePath("/users");
  redirect("/users?m=" + stashFlash(`نقش «${role}» به حساب ${target.fullName} افزوده شد؛ ورود با همان شماره موبایل قبلی انجام می‌شود.`));
}

export async function toggleUserAction(data: FormData) {
  const actor = await requireUser(); const id = field(data, "userId", 40);
  if (!(await can(actor, "users.manage")) || !isUuid(id) || id === actor.id) redirect("/users?m=" + stashFlash("این عملیات مجاز نیست."));
  const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (target?.deletedAt) redirect("/users?m=" + stashFlash("این حساب به‌صورت امن حذف شده است."));
  // ممیزی امنیتی ۲.۳۱.۰ — فعال/غیرفعال‌سازی نیز با قاعدهٔ یکپارچهٔ دامنه.
  const toggleScopeRole = target?.staffRole ?? target?.role;
  if (!target || target.role === "super_admin" || staffTargetScope(actor, { provinceId: target?.provinceId ?? null, countyId: target?.countyId ?? null, role: toggleScopeRole ?? "" }) !== null) redirect("/users?m=" + stashFlash("کاربر خارج از محدوده مجاز است."));
  if (target.active) {
    const [assigned] = await db.select({ id: applications.id }).from(applications).where(and(eq(applications.assignedExpertId, id), inArray(applications.status, ["pending", "specialist_review", "needs_correction", "ready"]))).limit(1);
    const [referral] = await db.select({ id: expertReferrals.id }).from(expertReferrals).where(and(eq(expertReferrals.specialistId, id), eq(expertReferrals.status, "pending"))).limit(1);
    const [appeal] = await db.select({ id: appeals.id }).from(appeals).where(and(eq(appeals.assignedTo, id), eq(appeals.status, "open"))).limit(1);
    if (assigned || referral || appeal) redirect("/users?m=" + stashFlash("ابتدا ارجاع‌ها یا اعتراض‌های باز کاربر را تعیین تکلیف کنید."));
  }
  await db.transaction(async (tx) => {
    await tx.update(users).set({ active: !target.active }).where(eq(users.id, target.id));
    if (target.active) await tx.delete(sessions).where(eq(sessions.userId, target.id));
    await tx.insert(auditLogs).values({ actorId:actor.id, action:target.active ? "deactivate_user" : "activate_user", targetType:"user", targetId:target.id });
  });
  // الحاقیهٔ ۲.۱۶.۰ — همگام‌سازی خودکار فهرست پیامکی مدیران پس از هر تغییر کاربر
  await syncManagerRecipients(actor.id).catch(() => {});
  revalidatePath("/users");
}

function slugify(title: string) {
  const base = title.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 24);
  return (base || "specialty") + "-" + Math.random().toString(36).slice(2, 8);
}
export async function addSpecialtyAction(_state: ActionState, data: FormData): Promise<ActionState> {
  const actor = await requireUser(); if (!(await can(actor, "settings.references"))) return { error: "مجوز مدیریت تخصص‌ها و سازمان‌ها را ندارید." };
  const title = field(data, "title", 100);
  if (title.length < 2) return { error: "عنوان تخصص را به‌درستی وارد کنید." };
  const [existing] = await db.select({ id: specialties.id }).from(specialties).where(eq(specialties.title, title)).limit(1);
  if (existing) return { error: "این عنوان تخصص قبلاً ثبت شده است." };
  try { const [created] = await db.insert(specialties).values({ code: slugify(title), title }).returning({ id: specialties.id }); await audit(actor.id, "add_specialty", "specialty", String(created.id), title); }
  catch { return { error: "ثبت تخصص انجام نشد؛ دوباره تلاش کنید." }; }
  revalidatePath("/settings"); return { success: "تخصص جدید به فهرست اضافه شد." };
}

export async function addCountyAction(_state: ActionState, data: FormData): Promise<ActionState> {
  const actor = await requireUser(); if (!(await can(actor, "settings.geo"))) return { error: "مجوز مدیریت تقسیمات جغرافیایی را ندارید." };
  const name = field(data, "name", 80), provinceId = Number(field(data, "provinceId", 10));
  if (name.length < 2 || !provinceId) return { error: "نام شهرستان و استان را وارد کنید." };
  const [province] = await db.select({ id: provinces.id }).from(provinces).where(eq(provinces.id, provinceId)).limit(1);
  if (!province) return { error: "استان معتبر نیست." };
  try { const [created] = await db.insert(counties).values({ name, provinceId }).returning({ id: counties.id }); await audit(actor.id, "add_county", "county", String(created.id)); }
  catch { return { error: "ثبت انجام نشد؛ ممکن است شهرستان تکراری باشد." }; }
  revalidatePath("/settings"); return { success: "شهرستان به فهرست اضافه شد." };
}

export async function addOrganizationAction(_state: ActionState, data: FormData): Promise<ActionState> {
  const actor = await requireUser(); if (!(await can(actor, "settings.references"))) return { error: "مجوز مدیریت تخصص‌ها و سازمان‌ها را ندارید." };
  const name = field(data, "name", 180); const type = field(data, "type", 120);
  const address = field(data, "address", 250); const managerName = field(data, "managerName", 140);
  const rawPhone = normalizeDigits(String(data.get("phone") || "")).slice(0, 20);
  if (name.length < 2) return { error: "نام سازمان را به‌درستی وارد کنید." };
  if (managerName && managerName.length < 3) return { error: "نام مدیر مؤسسه را کامل وارد کنید یا خالی بگذارید." };
  if (rawPhone && !/^0\d{9,10}$/.test(rawPhone)) return { error: "شماره تماس مؤسسه را معتبر وارد کنید؛ مانند ۰۲۱۱۲۳۴۵۶۷۸." };
  const provinceId = Number(field(data, "provinceId", 10)) || null; const countyId = Number(field(data, "countyId", 10)) || null;
  if (countyId && !provinceId) return { error: "برای انتخاب شهرستان، ابتدا استان را انتخاب کنید." };
  if (provinceId) {
    const [province] = await db.select({ id: provinces.id }).from(provinces).where(eq(provinces.id, provinceId)).limit(1);
    if (!province) return { error: "استان معتبر نیست." };
  }
  if (countyId) {
    const [county] = await db.select().from(counties).where(and(eq(counties.id, countyId), eq(counties.provinceId, provinceId!))).limit(1);
    if (!county) return { error: "شهرستان با استان سازگار نیست." };
  }
  const [existing] = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.name, name)).limit(1);
  if (existing) return { error: "این سازمان قبلاً در فهرست ثبت شده است." };
  try {
    const [created] = await db.insert(organizations).values({
      name, type: type || null, provinceId, countyId, address: address || null,
      phone: rawPhone || null, managerName: managerName || null,
    }).returning({ id: organizations.id });
    await audit(actor.id, "add_organization", "organization", String(created.id));
  } catch { return { error: "ثبت سازمان انجام نشد؛ دوباره تلاش کنید." }; }
  revalidatePath("/settings"); return { success: "سازمان جدید به فهرست اضافه شد." };
}

/** الحاقیهٔ ۲.۲۱.۰ — حذف اطلاعات پایه (شهرستان/تخصص/سازمان) با گارد سمت سرور:
 *  آیتم فقط وقتی حذف می‌شود که هیچ ارجاع معناداری به آن باقی نمانده باشد؛
 *  در غیر این صورت حذف رد می‌شود و تعداد هر وابستگی در پیام شمرده می‌شود تا
 *  مدیر ابتدا آن‌ها را منتقل یا پاک کند. تأیید کاربر در سمت کلاینت هم هست ولی
 *  گارد اصلی همین‌جاست (هم‌الگوی حذف حساب و پرونده). */
function referencedParts(rows: Array<[number, string]>) {
  return rows.filter(([n]) => n > 0).map(([n, label]) => `${faNumber(n)} ${label}`).join("، ");
}

export async function deleteCountyAction(data: FormData) {
  const actor = await requireUser(); const id = Number(field(data, "countyId", 10));
  const fail = (message: string) => redirect("/settings?m=" + stashFlash(message));
  if (!(await can(actor, "settings.geo"))) return fail("حذف شهرستان فقط با مجوز مدیریت تقسیمات جغرافیایی ممکن است.");
  if (!id) return fail("شهرستان معتبر نیست.");
  const [county] = await db.select({ id: counties.id, name: counties.name }).from(counties).where(eq(counties.id, id)).limit(1);
  if (!county) return fail("شهرستان پیدا نشد؛ ممکن است پیش‌تر حذف شده باشد.");
  const [u] = await db.select({ n: count() }).from(users).where(eq(users.countyId, id));
  const [a] = await db.select({ n: count() }).from(activists).where(eq(activists.countyId, id));
  const [o] = await db.select({ n: count() }).from(organizations).where(eq(organizations.countyId, id));
  const [k] = await db.select({ n: count() }).from(classesCounties).where(eq(classesCounties.countyId, id));
  const parts = referencedParts([[u.n, "حساب کاربری"], [a.n, "رکورد فعال"], [o.n, "سازمان"], [k.n, "دورهٔ آموزشی"]]);
  if (parts) return fail(`حذف شهرستان «${county.name}» ممکن نیست؛ این شهرستان در ${parts} استفاده شده است. ابتدا وابستگی‌ها را منتقل یا پاک کنید.`);
  try { await db.delete(counties).where(eq(counties.id, id)); }
  catch { return fail("حذف شهرستان انجام نشد؛ دوباره تلاش کنید."); }
  await audit(actor.id, "delete_county", "county", String(id), county.name);
  revalidatePath("/settings");
  return redirect("/settings?m=" + stashFlash(`شهرستان «${county.name}» از فهرست حذف شد.`));
}

export async function deleteSpecialtyAction(data: FormData) {
  const actor = await requireUser(); const id = Number(field(data, "specialtyId", 10));
  const fail = (message: string) => redirect("/settings?m=" + stashFlash(message));
  if (!(await can(actor, "settings.references"))) return fail("حذف تخصص فقط با مجوز مدیریت تخصص‌ها و سازمان‌ها ممکن است.");
  if (!id) return fail("تخصص معتبر نیست.");
  const [specialty] = await db.select({ id: specialties.id, title: specialties.title }).from(specialties).where(eq(specialties.id, id)).limit(1);
  if (!specialty) return fail("تخصص پیدا نشد؛ ممکن است پیش‌تر حذف شده باشد.");
  // الحاقیهٔ ۲.۲۴.۰ — گارد مشترک با مسیر /forms: شمارش وابستگی‌ها حالا فرم پویا
  // و پاسخ‌های ثبت‌شده را هم پوشش می‌دهد (هلپر specialtyUsageParts).
  const parts = await specialtyUsageParts(id);
  if (parts) return fail(`حذف تخصص «${specialty.title}» ممکن نیست؛ این تخصص در ${parts} استفاده شده است. ابتدا وابستگی‌ها را منتقل یا پاک کنید.`);
  try { await db.delete(specialties).where(eq(specialties.id, id)); }
  catch { return fail("حذف تخصص انجام نشد؛ دوباره تلاش کنید."); }
  await audit(actor.id, "delete_specialty", "specialty", String(id), specialty.title);
  revalidatePath("/settings"); revalidatePath("/forms");
  return redirect("/settings?m=" + stashFlash(`تخصص «${specialty.title}» از فهرست حذف شد.`));
}

export async function deleteOrganizationAction(data: FormData) {
  const actor = await requireUser(); const id = Number(field(data, "organizationId", 10));
  const fail = (message: string) => redirect("/settings?m=" + stashFlash(message));
  if (!(await can(actor, "settings.references"))) return fail("حذف سازمان فقط با مجوز مدیریت تخصص‌ها و سازمان‌ها ممکن است.");
  if (!id) return fail("سازمان معتبر نیست.");
  const [organization] = await db.select({ id: organizations.id, name: organizations.name }).from(organizations).where(eq(organizations.id, id)).limit(1);
  if (!organization) return fail("سازمان پیدا نشد؛ ممکن است پیش‌تر حذف شده باشد.");
  const [ao] = await db.select({ n: count() }).from(activistOrganizations).where(eq(activistOrganizations.organizationId, id));
  const parts = referencedParts([[ao.n, "رکورد همکاری فعالان"]]);
  if (parts) return fail(`حذف سازمان «${organization.name}» ممکن نیست؛ این سازمان در ${parts} استفاده شده است. ابتدا رکوردهای همکاری مربوط را منتقل یا پاک کنید.`);
  try { await db.delete(organizations).where(eq(organizations.id, id)); }
  catch { return fail("حذف سازمان انجام نشد؛ دوباره تلاش کنید."); }
  await audit(actor.id, "delete_organization", "organization", String(id), organization.name);
  revalidatePath("/settings");
  return redirect("/settings?m=" + stashFlash(`سازمان «${organization.name}» از فهرست حذف شد.`));
}

/** الحاقیهٔ ۲.۱۷.۰ — حذف یکپارچهٔ حساب کاربر؛ فقط مدیر کل سامانه و فقط برای
 *  حساب‌های دیگر. همهٔ داده‌های متعلق به کاربر — پرونده و رکورد فعال، تخصص‌ها،
 *  تحصیلات، سوابق شغلی و همکاری، دوره‌ها، گواهی‌ها، مدارک و فایل‌های پیوست،
 *  نشست‌ها و توکن‌ها و پیام‌های شخصی — در یک تراکنش امن حذف می‌شوند تا هیچ
 *  بخشی ناقص نماند و کد ملی و شمارهٔ موبایل برای ثبت‌نام مجدد آزاد شود.
 *  تنها استثنا: اگر کاربر در روند کاری پروندهٔ «دیگران» نقش داشته باشد
 *  (کارشناس، ثبت‌کننده، نویسندهٔ یادداشت و…) ردیف حساب کامل حذف نمی‌شود تا
 *  دادهٔ کاربران دیگر نشکند؛ آن ردیف با حفظ زنجیرهٔ ممیزی گمنام می‌شود ولی
 *  دادهٔ متعلق به خودش همان‌طور کامل پاک می‌شود. حذف حساب مدیر کل ممنوع است.
 *  الحاقیهٔ ۲.۱۷.۱ — حسابِ «جامانده»: با کد پیش از ۲.۱۷.۰ حذف/گمنام شده ولی
 *  رکورد فعال و پروندهٔ او پاک نشده و کد ملی‌اش را قفل کرده است؛ برای چنین
 *  حسابی اجرای دوبارهٔ حذف یکپارچه مجاز است (حسابِ بی‌دادهٔ جامانده همچنان
 *  رد می‌شود تا زنجیرهٔ ممیزی بی‌دلیل دست‌نخورد). */
export async function deleteUserAction(data: FormData) {
  const actor = await requireUser(); const id = field(data, "userId", 40);
  const fail = (message: string) => redirect("/users?m=" + stashFlash(message));
  if (!isUuid(id) || id === actor.id || actor.effectiveRole !== "super_admin") return fail("حذف کاربر فقط توسط مدیر کل سامانه و برای حساب‌های دیگر مجاز است.");
  const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!target) return fail("کاربر پیدا نشد.");
  if (target.role === "super_admin") return fail("حذف حساب مدیر کل سامانه مجاز نیست.");
  const stale = Boolean(target.deletedAt);
  if (stale) {
    const [leftover] = await db.select({ id: activists.id }).from(activists).where(eq(activists.userId, id)).limit(1);
    if (!leftover) return fail("این حساب پیش‌تر به‌صورت امن حذف شده است و دادهٔ جامانده‌ای برای پاکسازی ندارد.");
  }
  const purge = await db.transaction(async (tx) => {
    const outcome = await purgeUserAccount(tx, id);
    const detail = `${stale ? "stale;" : ""}${target.role};cases=${outcome.cases};files=${outcome.storageKeys.length}`;
    if (outcome.mode === "anonymized") {
      if (!stale) {
        const shortId = id.slice(0, 8);
        const unusablePasswordHash = await hashPassword(randomUUID());
        await tx.update(users).set({
          fullName: `حساب حذف‌شده (${shortId})`, firstName: "حساب", lastName: "حذف‌شده",
          email: null, phone: null, active: false, passwordHash: unusablePasswordHash,
          mfaSecretCipher: null, mfaEnabled: false, mfaEnabledAt: null,
          customRoleId: null, deletedAt: new Date(),
        }).where(eq(users.id, id));
      }
      await tx.insert(auditLogs).values({ actorId: actor.id, action: "anonymize_user", targetType: "user", targetId: id, detail });
    } else {
      await tx.insert(auditLogs).values({ actorId: actor.id, action: "delete_user", targetType: "user", targetId: id, detail });
    }
    return outcome;
  });
  // فایل‌های فیزیکی مدارک فقط پس از موفقیت تراکنش از دیسک پاک می‌شوند
  await removeUserFiles(purge.storageKeys);
  // الحاقیهٔ ۲.۱۶.۰ — همگام‌سازی خودکار فهرست پیامکی مدیران پس از هر تغییر کاربر
  await syncManagerRecipients(actor.id).catch(() => {});
  revalidatePath("/users");
  const scope = purge.cases > 0 ? `${purge.cases} پرونده، مدارک و فایل‌های پیوست آن و همهٔ رکوردهای وابسته` : "همهٔ داده‌های وابسته";
  if (stale) {
    redirect("/users?m=" + stashFlash(`دادهٔ جاماندهٔ حسابِ پیش‌تر حذف‌شده «${target.fullName}» — ${scope} — پاکسازی شد؛ کد ملی و شمارهٔ موبایل برای ثبت‌نام مجدد آزاد است.`));
  }
  if (purge.mode === "total") {
    redirect("/users?m=" + stashFlash(`حساب «${target.fullName}» به‌همراه ${scope} به‌طور کامل حذف شد؛ کد ملی و شمارهٔ موبایل او برای ثبت‌نام مجدد آزاد است.`));
  }
  redirect("/users?m=" + stashFlash(`حساب «${target.fullName}» و ${scope} حذف شد؛ چون در روند کاری پرونده‌های دیگر نقش داشته، ردپای ممیزی او با نام محو حفظ شده است. کد ملی و شمارهٔ موبایل او برای ثبت‌نام مجدد آزاد است.`));
}

/** الحاقیهٔ ۲.۱۷.۱ — جاروب رکوردهای فعالِ «بدون مالکِ زنده»: رکورد فعالی که
 *  نه حساب مالک دارد و نه مالکش حسابِ حذف‌شده است و هیچ پروندهٔ فعالی هم
 *  ندارد — بازماندهٔ کد پیش از ۲.۱۷.۰ که هنگام حذف پرونده، ردیف فعال را پاک
 *  نمی‌کرد و قید یکتای کد ملی را می‌بست. تکلیف چنین رکوردهایی با حذف نرمِ
 *  قابل بازیابی (همان معنای «حذف از فهرست فعال») روشن می‌شود؛ رکوردهای دارای
 *  پروندهٔ فعال یا مالکِ زنده دست‌نخورده می‌مانند. فقط مدیر ارشد. */
export async function sweepStaleActivistsAction(data: FormData) {
  const actor = await requireUser();
  const fail = (message: string) => redirect("/users?m=" + stashFlash(message));
  if (actor.effectiveRole !== "super_admin") return fail("جاروب داده‌های جامانده فقط از سوی مدیر ارشد مجاز است.");
  const swept = await db.transaction(async (tx) => {
    const rows = await tx.select({ id: activists.id }).from(activists)
      .leftJoin(users, eq(activists.userId, users.id))
      .where(and(
        isNull(activists.deletedAt),
        or(isNull(activists.userId), isNotNull(users.deletedAt)),
        sql`not exists (select 1 from ${applications} app where app.activist_id = ${activists.id} and app.deleted_at is null)`,
      ));
    if (!rows.length) return 0;
    await tx.update(activists).set({ deletedAt: new Date(), deletedBy: actor.id, updatedAt: new Date() })
      .where(and(inArray(activists.id, rows.map((row) => row.id)), isNull(activists.deletedAt)));
    await tx.insert(auditLogs).values({ actorId: actor.id, action: "sweep_stale_activists", targetType: "activist", targetId: null, detail: `count=${rows.length}` });
    return rows.length;
  });
  revalidatePath("/users");
  redirect("/users?m=" + stashFlash(swept
    ? `${faNumber(swept)} رکورد فعالِ بدون مالک یا بدون پروندهٔ فعال، نرم‌حذفِ قابل بازیابی شد و کد ملی آن‌ها برای ثبت‌نام مجدد آزاد است.`
    : "رکورد جامانده‌ای برای پاکسازی پیدا نشد؛ همهٔ کدهای ملی آزادند."));
}
