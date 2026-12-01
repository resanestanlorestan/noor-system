// الحاقیهٔ ۲.۳۰.۰ — حساب واحد با چند نقش: «نقش سازمانی افزوده» (staff_role) روی
// حسابِ فعال. پوشش آزمونی: تخصیص نقش به حساب موجود، اجتماع مجوزهای دو نقش،
// محدودهٔ داده (پروندهٔ خودِ فرد در کنار محدودهٔ سازمانی)، ویرایش/حذف نقش افزوده،
// گاردهای تخصیص و همگام‌سازی فهرست پیامکی مدیران.
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { and, eq, inArray, like } from "drizzle-orm";
import "./env";
import { db } from "@/db";
import * as s from "@/db/schema";
import { featureSeed, loginAs, redirectOf, closeDb, form, type Fixture } from "./helpers";
import { attachStaffRoleAction, updateStaffAction } from "@/app/actions/management";
import { can } from "@/lib/permissions";
import { createSession, getCurrentUser, hashPassword, isActivistAccount } from "@/lib/auth";
import { scopeCondition } from "@/lib/data";
import { identifyManagers } from "@/lib/manager-sms";
import { auditActionLabels } from "@/lib/constants";

const EMAIL_DOMAIN = "@dual.test";
let f: Fixture;
const unique = (() => { let n = 0; return () => `dual${++n}-${Date.now()}${EMAIL_DOMAIN}`; })();

/** ایجاد حساب فعال ساده با شماره موبایل مشخص (شبیه‌سازی ثبت‌نام عمومی). */
async function makeActivist(phone: string, opts?: { provinceId?: number | null; countyId?: number | null }) {
  const [created] = await db.insert(s.users).values({
    fullName: "فعال دوم‌نقشی", firstName: "فعال", lastName: "دوم‌نقشی", email: unique(),
    passwordHash: await hashPassword("Passw0rd! secure"), role: "activist", phone,
    provinceId: opts?.provinceId ?? null, countyId: opts?.countyId ?? null,
  }).returning();
  return created;
}
async function purge() {
  const ids = (await db.select({ id: s.users.id }).from(s.users).where(like(s.users.email, `%${EMAIL_DOMAIN}`))).map((r) => r.id);
  if (!ids.length) return;
  await db.delete(s.activists).where(inArray(s.activists.userId, ids));
  await db.delete(s.userSpecialties).where(inArray(s.userSpecialties.userId, ids));
  await db.delete(s.sessions).where(inArray(s.sessions.userId, ids));
  await db.delete(s.auditLogs).where(inArray(s.auditLogs.actorId, ids));
  await db.delete(s.users).where(inArray(s.users.id, ids));
}

afterEach(purge);
afterAll(async () => { await purge(); await closeDb(); });

describe("تخصیص نقش سازمانی به حساب موجود", () => {
  it("نقش مدیر شهرستان روی حساب فعال نشسته و ممیزی ثبت می‌شود — بدون حساب دوم", async () => {
    f = await featureSeed();
    await loginAs("super");
    const activist = await makeActivist("09351110001");
    const url = await redirectOf(() => attachStaffRoleAction({}, form({ phone: "09351110001", role: "county_admin", provinceId: String(f.tehranProvinceId), countyId: String(f.tehranCountyId) })));
    expect(url.startsWith("/users")).toBe(true);
    const [row] = await db.select().from(s.users).where(eq(s.users.id, activist.id));
    expect(row.role).toBe("activist");           // نقش پایه دست‌نخورده
    expect(row.staffRole).toBe("county_admin");  // لایهٔ سازمانی افزوده
    expect(row.provinceId).toBe(f.tehranProvinceId);
    expect(row.countyId).toBe(f.tehranCountyId);
    const [log] = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.actorId, f.users.super.id), eq(s.auditLogs.action, "attach_staff_role"))).orderBy(s.auditLogs.id).limit(1);
    expect(log.detail).toBe("county_admin");
    expect(auditActionLabels["attach_staff_role"]).toContain("نقش سازمانی");
  });

  it("تخصیص به حساب خود، شمارهٔ ناموجود و حساب دارای نقش رد می‌شود", async () => {
    f = await featureSeed();
    const actor = await loginAs("super");
    await db.update(s.users).set({ phone: "09351111000" }).where(eq(s.users.id, actor.id));
    const self = await attachStaffRoleAction({}, form({ phone: "09351111000", role: "reviewer", provinceId: String(f.tehranProvinceId) }));
    expect(self.error).toContain("خودتان");
    const missing = await attachStaffRoleAction({}, form({ phone: "09351110099", role: "reviewer", provinceId: String(f.tehranProvinceId) }));
    expect(missing.error).toContain("یافت نشد");
    const hybrid = await makeActivist("09351110002");
    await redirectOf(() => attachStaffRoleAction({}, form({ phone: "09351110002", role: "specialist", provinceId: String(f.tehranProvinceId), specialtyIds: [String(f.specialtyId)] })));
    const again = await attachStaffRoleAction({}, form({ phone: "09351110002", role: "reviewer", provinceId: String(f.tehranProvinceId) }));
    expect(again.error).toContain("ویرایش کاربر");
    void hybrid;
  });

  it("کارشناس تخصصی بدون حوزه رد می‌شود، مدیر شهرستان بدون شهرستان هم، و مدیر استان نمی‌تواند نقش استانی بدهد", async () => {
    f = await featureSeed();
    await loginAs("prov");
    const activist = await makeActivist("09351110003", { provinceId: f.tehranProvinceId });
    const noSpec = await attachStaffRoleAction({}, form({ phone: "09351110003", role: "specialist", provinceId: String(f.tehranProvinceId) }));
    expect(noSpec.error).toContain("حوزه");
    const noCounty = await attachStaffRoleAction({}, form({ phone: "09351110003", role: "county_admin", provinceId: String(f.tehranProvinceId) }));
    expect(noCounty.error).toContain("شهرستان");
    const provRole = await attachStaffRoleAction({}, form({ phone: "09351110003", role: "province_admin", provinceId: String(f.tehranProvinceId) }));
    expect(provRole.error).toContain("محدودهٔ مجاز");
    void activist;
  });
});

describe("مجوزها و محدودهٔ حساب دوم‌نقشی", () => {
  it("مجوزها اجتماع دو نقش است: هم امتیازهای فعال و هم امتیازهای مدیر شهرستان", async () => {
    f = await featureSeed();
    const hybrid = await makeActivist("09351110004");
    await db.update(s.users).set({ staffRole: "county_admin", provinceId: f.tehranProvinceId, countyId: f.tehranCountyId }).where(eq(s.users.id, hybrid.id));
    await createSession(hybrid.id);
    const session = await getCurrentUser();
    expect(session!.effectiveRole).toBe("county_admin"); // نمای سازمانی از نقش افزوده
    expect(isActivistAccount(session!)).toBe(true);      // نقش پایه همان فعال است
    expect(await can(session!, "cases.claim")).toBe(true);   // فقط فعال
    expect(await can(session!, "cases.create")).toBe(true);  // هر دو
    expect(await can(session!, "cases.decide")).toBe(true);  // فقط مدیر شهرستان
    expect(await can(session!, "users.manage")).toBe(false); // مدیر شهرستان ندارد
    expect(await can(session!, "cases.appeal_submit")).toBe(true); // فقط فعال
  });

  it("محدودهٔ داده: پروندهٔ خودش حتی بیرون از محدودهٔ سازمانی دیده می‌شود", async () => {
    f = await featureSeed();
    const hybrid = await makeActivist("09351110005");
    await db.update(s.users).set({ staffRole: "county_admin", provinceId: f.tehranProvinceId, countyId: f.tehranCountyId }).where(eq(s.users.id, hybrid.id));
    // پروندهٔ شخصِ دوم‌نقشی در استان فارس ثبت شده (بیرون از محدودهٔ نقش افزوده)
    const farsProvinceId = f.users.provFars.provinceId!;
    const [person] = await db.insert(s.activists).values({
      userId: hybrid.id, firstName: "فعال", lastName: "دوم‌نقشی",
      phone: "09351110005", provinceId: farsProvinceId,
    }).returning();
    const session = { ...hybrid, effectiveRole: "county_admin" as const, customRoleLabel: null, provinceId: f.tehranProvinceId, countyId: f.tehranCountyId };
    const rows = await db.select({ id: s.activists.id }).from(s.activists).where(scopeCondition(session));
    expect(rows.some((row) => row.id === person.id)).toBe(true);
    // و یک فعالِ دیگرِ فارس (خارج از محدوده و بدون مالکیت) دیده نمی‌شود
    const [other] = await db.insert(s.activists).values({
      firstName: "دیگر", lastName: "فارسی",
      phone: "09351110015", provinceId: farsProvinceId,
    }).returning();
    const rows2 = await db.select({ id: s.activists.id }).from(s.activists).where(scopeCondition(session));
    expect(rows2.some((row) => row.id === other.id)).toBe(false);
  });

  it("پس از حذف نقش افزوده، حساب به فعالِ ساده برمی‌گردد و نشست‌ها باطل می‌شود", async () => {
    f = await featureSeed();
    const hybrid = await makeActivist("09351110006");
    await db.update(s.users).set({ staffRole: "reviewer", provinceId: f.tehranProvinceId }).where(eq(s.users.id, hybrid.id));
    await createSession(hybrid.id);
    await loginAs("super");
    const url = await redirectOf(() => updateStaffAction({}, form({
      userId: hybrid.id, firstName: "فعال", lastName: "دوم‌نقشی", role: "reviewer",
      phone: "09351110006", provinceId: String(f.tehranProvinceId), detachStaffRole: "1",
    })));
    expect(url.startsWith("/users")).toBe(true);
    const [row] = await db.select().from(s.users).where(eq(s.users.id, hybrid.id));
    expect(row.role).toBe("activist");
    expect(row.staffRole).toBeNull();
    expect(row.provinceId).toBeNull();
    const sessions = await db.select().from(s.sessions).where(eq(s.sessions.userId, hybrid.id));
    expect(sessions.length).toBe(0); // نشست قبلی باطل شده
    // تغییر نقش افزوده بدون حذف — نقش پایهٔ فعال حفظ می‌شود
    const hybrid2 = await makeActivist("09351110007");
    await db.update(s.users).set({ staffRole: "specialist", provinceId: f.tehranProvinceId }).where(eq(s.users.id, hybrid2.id));
    await db.insert(s.userSpecialties).values({ userId: hybrid2.id, specialtyId: f.specialtyId });
    await redirectOf(() => updateStaffAction({}, form({
      userId: hybrid2.id, firstName: "فعال", lastName: "دوم‌نقشی", role: "reviewer",
      phone: "09351110007", provinceId: String(f.tehranProvinceId),
    })));
    const [row2] = await db.select().from(s.users).where(eq(s.users.id, hybrid2.id));
    expect(row2.staffRole).toBe("reviewer");
    expect(row2.role).toBe("activist");
  });
});

describe("همگام‌سازی فهرست پیامکی مدیران با نقش افزوده", () => {
  it("حساب دوم‌نقشی در فهرست مدیران می‌آید و پس از حذف نقش خارج می‌شود", async () => {
    f = await featureSeed();
    const hybrid = await makeActivist("09351110008", { provinceId: f.tehranProvinceId, countyId: f.tehranCountyId });
    await db.update(s.users).set({ staffRole: "county_admin" }).where(eq(s.users.id, hybrid.id));
    let list = await identifyManagers();
    expect(list.some((row) => row.id === hybrid.id)).toBe(true);
    await db.update(s.users).set({ staffRole: null }).where(eq(s.users.id, hybrid.id));
    list = await identifyManagers();
    expect(list.some((row) => row.id === hybrid.id)).toBe(false);
  });
});
