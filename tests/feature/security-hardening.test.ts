// Feature tests for ممیزی امنیتی ۲.۳۱.۰ — اجبار MFA (جریان ورود + گارد
// requireUser)، نرخ‌گذاری دومرحله‌ای ورود، بسته‌شدن ثبت‌نام بدون پنل پیامکی در
// تولید، گاردهای IDOR (پاسخ‌های فرم، ثبت‌نام کلاس، پیامک دستی، حضور) و
// allowlist دامنه (پ۳).
import { beforeAll, afterEach, afterAll, describe, expect, it } from "vitest";
import "./env";
import { db } from "@/db";
import * as s from "@/db/schema";
import { and, eq, like } from "drizzle-orm";
import { createHmac } from "node:crypto";
import { redirectOf, form, featureSeed, loginAs, logout, resetCaseData, closeDb, type Fixture } from "./helpers";
import { loginAction, verifyMfaLoginAction } from "@/app/actions/auth";
import { registerAction } from "@/app/actions/auth";
import { disableMfaAction } from "@/app/actions/account";
import { listFormVersions, loadAnswersForCase } from "@/app/actions/forms";
import { trustedOrigin } from "@/lib/request-url";
import { mfaRequiredForAccount } from "@/lib/mfa";
import { decideRegistration, saveAttendance, sendManualSms } from "@/lib/classes";
import { createSession, hashPassword } from "@/lib/auth";
import type { SessionUser } from "@/lib/auth";

const PASSWORD = "SecTest2026!";
const EMAIL_DOMAIN = "sec-hardening.local";

/** RFC 6238 TOTP سازگار با otplib (SHA-1، گام ۳۰ ثانیه، ۶ رقم) برای آزمون. */
function base32Decode(input: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of input.replace(/=+$/, "").toUpperCase()) {
    const index = alphabet.indexOf(char);
    if (index < 0) continue;
    bits += index.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}
function totpNow(secret: string): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = ((digest[offset] & 0x7f) << 24) | (digest[offset + 1] << 16) | (digest[offset + 2] << 8) | digest[offset + 3];
  return (binary % 1_000_000).toString().padStart(6, "0");
}

async function insertStaffUser(email: string, role: "super_admin" | "province_admin" | "county_admin", provinceId: number | null, countyId: number | null) {
  const [created] = await db.insert(s.users).values({
    fullName: "کاربر آزمون امنیت", firstName: "امنیت", lastName: "آزمون", email, role,
    phone: "0936" + String(Math.floor(1_000_000 + Math.random() * 8_999_999)),
    passwordHash: await hashPassword(PASSWORD),
    active: true, mobileVerifiedAt: new Date(), provinceId, countyId,
  }).returning();
  return created;
}

let fixture: Fixture;
beforeAll(async () => { fixture = await featureSeed(); });
afterEach(async () => { logout(); await resetCaseData(); });
afterAll(async () => {
  await db.delete(s.users).where(like(s.users.email, `%@${EMAIL_DOMAIN}`));
  // حذف کلاس‌های آزمون؛ ثبت‌نام/جلسه‌ها با cascade حذف می‌شوند
  await db.delete(s.classes).where(like(s.classes.title, "آزمون امنیت%"));
  await closeDb();
});

describe("اجبار MFA (۲.۳۱.۰ — اولویت ۲)", () => {
  it("mfaRequiredForAccount نقش پایه و نقش افزوده را هر دو می‌پوشاند", () => {
    expect(mfaRequiredForAccount({ role: "super_admin", staffRole: null })).toBe(true);
    expect(mfaRequiredForAccount({ role: "province_admin", staffRole: null })).toBe(true);
    expect(mfaRequiredForAccount({ role: "county_admin", staffRole: null })).toBe(true);
    expect(mfaRequiredForAccount({ role: "activist", staffRole: null })).toBe(false);
    expect(mfaRequiredForAccount({ role: "activist", staffRole: "county_admin" })).toBe(true);
    expect(mfaRequiredForAccount({ role: "activist", staffRole: "reviewer" })).toBe(false);
  });

  it("ورود مدیر بدون MFA نشست نمی‌سازد؛ جریان ثبت‌نام با TOTP نشست می‌سازد", async () => {
    const admin = await insertStaffUser(`enroll@${EMAIL_DOMAIN}`, "super_admin", null, null);
    const challenge = await loginAction({}, form({ identifier: admin.email!, password: PASSWORD }));
    expect(challenge.mfaEnroll).toBe(true);
    expect(challenge.mfaToken).toBeTruthy();
    expect(challenge.secret).toBeTruthy();
    expect(challenge.qrDataUrl).toContain("data:image");
    const sessions = await db.select().from(s.sessions).where(eq(s.sessions.userId, admin.id));
    expect(sessions).toHaveLength(0);
    const url = await redirectOf(() => verifyMfaLoginAction({}, form({
      mfaToken: challenge.mfaToken!, secret: challenge.secret!, code: totpNow(challenge.secret!),
    })));
    expect(url).toBe("/dashboard");
    const [after] = await db.select().from(s.users).where(eq(s.users.id, admin.id));
    expect(after.mfaEnabled).toBe(true);
    const created = await db.select().from(s.sessions).where(eq(s.sessions.userId, admin.id));
    expect(created.length).toBe(1);
    const codes = await db.select().from(s.mfaRecoveryCodes).where(eq(s.mfaRecoveryCodes.userId, admin.id));
    expect(codes).toHaveLength(8);
    // ورود بعدی: چالش TOTP (نه ثبت‌نام دوباره)
    logout();
    const second = await loginAction({}, form({ identifier: admin.email!, password: PASSWORD }));
    expect(second.mfaToken).toBeTruthy();
    expect(second.mfaEnroll).toBeUndefined();
  });

  it("غیرفعال‌سازی MFA برای نقش الزام‌دار فقط با کد TOTP انجام می‌شود", async () => {
    const admin = await insertStaffUser(`disable@${EMAIL_DOMAIN}`, "province_admin", fixture.tehranProvinceId, null);
    const setup = await loginAction({}, form({ identifier: admin.email!, password: PASSWORD }));
    await redirectOf(() => verifyMfaLoginAction({}, form({
      mfaToken: setup.mfaToken!, secret: setup.secret!, code: totpNow(setup.secret!),
    })));
    logout();
    await createSession(admin.id); // نشستِ فعال برای آزمون غیرفعال‌سازی
    const jarUser = admin as unknown as SessionUser;
    const denied = await disableMfaAction({}, form({ currentPassword: PASSWORD }));
    expect(denied.error).toContain("کد شش‌رقمی اپلیکیشن یا یکی از کدهای بازیابی");
    const ok = await disableMfaAction({}, form({ currentPassword: PASSWORD, mfaCode: totpNow(setup.secret!) }));
    expect(ok.success).toBeTruthy();
    const [after] = await db.select().from(s.users).where(eq(s.users.id, jarUser.id));
    expect(after.mfaEnabled).toBe(false);
  });

  it("پنج شکست گذرواژه حساب را موقتاً قفل می‌کند (کلید حساب)", async () => {
    const admin = await insertStaffUser(`throttle@${EMAIL_DOMAIN}`, "county_admin", fixture.tehranProvinceId, fixture.tehranCountyId);
    for (let i = 0; i < 5; i++) {
      const attempt = await loginAction({}, form({ identifier: admin.email!, password: "WrongPass1" }));
      expect(attempt.error).toBeTruthy();
    }
    const blocked = await loginAction({}, form({ identifier: admin.email!, password: "WrongPass1" }));
    expect(blocked.error).toContain("بیش از حد مجاز");
  });
});

describe("گارد requireUser در تولید (پوشش آزمونی NODE_ENV)", () => {
  it("مدیر نقش‌دارِ بدون MFA در تولید به /mfa-setup هدایت می‌شود نه ورود", async () => {
    const previous = process.env.NODE_ENV;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    try {
      await loginAs("super");
      const url = await redirectOf(() => loadAnswersForCase(crypto.randomUUID(), []));
      expect(url).toBe("/mfa-setup");
    } finally {
      const env = process.env as Record<string, string | undefined>;
      if (previous === undefined) delete env.NODE_ENV; else env.NODE_ENV = previous;
    }
  });
});

describe("بسته‌شدن ثبت‌نام بدون پنل پیامکی در تولید (پ۱)", () => {
  it("در تولید، اگر پنل پیامکی تنظیم نباشد ثبت‌نام رد می‌شود و حسابی فعال نمی‌شود", async () => {
    const previous = process.env.NODE_ENV;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    try {
      const before = await db.select().from(s.users).where(like(s.users.email, `%@${EMAIL_DOMAIN}`));
      const result = await registerAction({}, form({
        firstName: "تست", lastName: "امنیت", email: `noreg@${EMAIL_DOMAIN}`,
        mobile: "0937" + String(Math.floor(1_000_000 + Math.random() * 8_999_999)),
        password: PASSWORD, confirmation: PASSWORD,
      }));
      expect(result.error).toContain("امکان‌پذیر نیست");
      const after = await db.select().from(s.users).where(like(s.users.email, `%@${EMAIL_DOMAIN}`));
      expect(after).toHaveLength(before.length);
    } finally {
      const env = process.env as Record<string, string | undefined>;
      if (previous === undefined) delete env.NODE_ENV; else env.NODE_ENV = previous;
    }
  });
});

describe("گاردهای IDOR (۲.۳۱.۰ — اولویت ۵)", () => {
  it("loadAnswersForCase بدون نشست به ورود هدایت می‌کند", async () => {
    const url = await redirectOf(() => loadAnswersForCase(crypto.randomUUID(), []));
    expect(url).toBe("/login");
  });

  it("loadAnswersForCase برای کاربر خارج از محدودهٔ پرونده، پاسخی برنمی‌گرداند", async () => {
    await loginAs("act");
    const rows = await loadAnswersForCase(crypto.randomUUID(), [1, 2]);
    expect(rows.size).toBe(0);
  });

  it("listFormVersions بدون مجوز مدیریت فرم‌ها خالی است", async () => {
    await loginAs("act");
    expect(await listFormVersions(1)).toEqual([]);
  });

  it("تأیید ثبت‌نام کلاسِ خارج از classId بررسی‌شده انجام نمی‌شود", async () => {
    const actor = fixture.users.prov as unknown as SessionUser;
    const [classA] = await db.insert(s.classes).values({
      title: "آزمون امنیت کلاس A", topic: "آزمون", status: "active", capacity: 10,
      startsOn: "2030-01-10", teacherName: "استان A",
    }).returning();
    const [classB] = await db.insert(s.classes).values({
      title: "آزمون امنیت کلاس B", topic: "آزمون", status: "active", capacity: 10,
      startsOn: "2030-01-11", teacherName: "استان B",
    }).returning();
    const [regB] = await db.insert(s.classRegistrations).values({ classId: classB.id, userId: actor.id, status: "registered" }).returning();
    const result = await decideRegistration(actor, regB.id, true, undefined, classA.id);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("یافت نشد");
    const [still] = await db.select().from(s.classRegistrations).where(eq(s.classRegistrations.id, regB.id));
    expect(still.status).toBe("registered");
    expect(still.approvedBy).toBeNull();
  });

  it("پیامک دستی کلاس به غیرعضو کلاس رد می‌شود", async () => {
    const actor = fixture.users.prov as unknown as SessionUser;
    const [cls] = await db.insert(s.classes).values({
      title: "آزمون امنیت پیامک", topic: "آزمون", status: "active", capacity: 10,
      startsOn: "2030-01-12", teacherName: "استان",
    }).returning();
    await db.insert(s.classRegistrations).values({ classId: cls.id, userId: actor.id, status: "registered" });
    const outsider = fixture.users.spec;
    const result = await sendManualSms(actor, cls.id, outsider.id, "سلام");
    expect(result.ok).toBe(false);
    expect(result.error).toContain("فهرست ثبت‌نام‌های این کلاس");
  });

  it("ثبت حضور برای غیرعضو کلاس رد می‌شود", async () => {
    const actor = fixture.users.prov as unknown as SessionUser;
    const [cls] = await db.insert(s.classes).values({
      title: "آزمون امنیت حضور", topic: "آزمون", status: "active", capacity: 10,
      startsOn: "2030-01-13", teacherName: "استان",
    }).returning();
    const [session] = await db.insert(s.classSessions).values({ classId: cls.id, sessionNo: 1, startsOn: "2030-01-13" }).returning();
    await db.insert(s.classRegistrations).values({ classId: cls.id, userId: actor.id, status: "registered" });
    const result = await saveAttendance(actor, cls.id, session.id, [{ userId: fixture.users.act.id, status: "present" }]);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("فهرست ثبت‌نام‌های این کلاس");
  });
});

describe("allowlist دامنه و مبنای لینک‌ها (۲.۳۱.۰ — اولویت ۳)", () => {
  it("trustedOrigin بدون تنظیم، دامنهٔ تولید را مطلق می‌سازد", () => {
    const previousBase = process.env.APP_BASE_URL;
    delete process.env.APP_BASE_URL;
    try { expect(trustedOrigin()).toBe("https://pouyafarhadi.ir"); }
    finally { if (previousBase !== undefined) process.env.APP_BASE_URL = previousBase; }
  });

  it("APP_BASE_URL تنظیم‌شده، مبنای مطلق لینک‌ها می‌شود", () => {
    const previous = process.env.APP_BASE_URL;
    process.env.APP_BASE_URL = "https://pouyafarhadi.ir";
    try { expect(trustedOrigin()).toBe("https://pouyafarhadi.ir"); }
    finally { if (previous === undefined) delete process.env.APP_BASE_URL; else process.env.APP_BASE_URL = previous; }
  });
});
