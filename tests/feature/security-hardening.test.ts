// Feature tests for ممیزی امنیتی ۲.۳۱.۰ و الحاقیهٔ ۲.۳۲.۰ — نرخ‌گذاری
// دومرحله‌ای ورود، بسته‌شدن ثبت‌نام بدون پنل پیامکی در تولید، ورود دومرحله‌ای
// پیامکی کاربران عادی (گذرواژه → کد پیامک → نشست)، اختیاری‌شدن MFA با چالش
// TOTP داوطلبانه، گاردهای IDOR (پاسخ‌های فرم، ثبت‌نام کلاس، پیامک دستی، حضور)
// و allowlist دامنه (پ۳).
import { beforeAll, afterAll, afterEach, describe, expect, it, vi } from "vitest";
import "./env";
import { db } from "@/db";
import * as s from "@/db/schema";
import { and, eq, inArray, like } from "drizzle-orm";
import { createHmac } from "node:crypto";
import { redirectOf, form, featureSeed, loginAs, logout, resetCaseData, closeDb, type Fixture } from "./helpers";
import { loginAction, verifyMfaLoginAction, verifyLoginOtpAction, resendLoginOtpAction } from "@/app/actions/auth";
import { registerAction } from "@/app/actions/auth";
import { startMfaSetupAction, confirmMfaSetupAction, disableMfaAction } from "@/app/actions/account";
import { listFormVersions, loadAnswersForCase } from "@/app/actions/forms";
import { trustedOrigin } from "@/lib/request-url";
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

async function insertUser(email: string, role: SessionUser["role"], provinceId: number | null, countyId: number | null, staffRole: SessionUser["staffRole"] = null) {
  const [created] = await db.insert(s.users).values({
    fullName: "کاربر آزمون امنیت", firstName: "امنیت", lastName: "آزمون", email, role, staffRole,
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

describe("احراز هویت دومرحله‌ای اختیاری با چالش TOTP (۲.۳۲.۰)", () => {
  it("فعال‌سازی داوطلبانه از تنظیمات حساب؛ ورود بعدی چالش TOTP می‌گیرد و غیرفعال‌سازی فقط با گذرواژه است", async () => {
    const admin = await insertUser(`voluntary@${EMAIL_DOMAIN}`, "super_admin", null, null);
    await createSession(admin.id);
    const setup = await startMfaSetupAction();
    expect(setup.secret).toBeTruthy();
    expect(setup.qrDataUrl).toContain("data:image");
    const confirmed = await confirmMfaSetupAction({}, form({ secret: setup.secret!, code: totpNow(setup.secret!) }));
    expect(confirmed.success).toBeTruthy();
    expect(confirmed.recoveryCodes).toHaveLength(8);
    logout();
    // نشستِ مرحلهٔ راه‌اندازی را از دیتابیس هم پاک می‌کنیم تا «چالش نشست نمی‌سازد»
    // دقیق آزموده شود (خروجِ کمکی فقط کوکی را پاک می‌کند).
    await db.delete(s.sessions).where(eq(s.sessions.userId, admin.id));
    // ورود بعدی: چالش TOTP — بدون ثبت‌نام اجباری و بدون شاخهٔ mfaEnroll
    const challenge = await loginAction({}, form({ identifier: admin.email!, password: PASSWORD }));
    expect(challenge.mfaToken).toBeTruthy();
    expect(challenge.mfaEnroll).toBeUndefined();
    expect(challenge.otpToken).toBeUndefined();
    const sessions = await db.select().from(s.sessions).where(eq(s.sessions.userId, admin.id));
    expect(sessions).toHaveLength(0);
    const url = await redirectOf(() => verifyMfaLoginAction({}, form({ mfaToken: challenge.mfaToken!, code: totpNow(setup.secret!) })));
    expect(url).toBe("/dashboard");
    // غیرفعال‌سازی فقط با گذرواژهٔ فعلی (الزام کد TOTP وابسته به اجبار MFA برداشته شد)
    logout();
    await createSession(admin.id);
    const ok = await disableMfaAction({}, form({ currentPassword: PASSWORD }));
    expect(ok.success).toBeTruthy();
    const [after] = await db.select().from(s.users).where(eq(s.users.id, admin.id));
    expect(after.mfaEnabled).toBe(false);
  });

  it("پنج شکست گذرواژه حساب را موقتاً قفل می‌کند (کلید حساب)", async () => {
    const admin = await insertUser(`throttle@${EMAIL_DOMAIN}`, "county_admin", fixture.tehranProvinceId, fixture.tehranCountyId);
    for (let i = 0; i < 5; i++) {
      const attempt = await loginAction({}, form({ identifier: admin.email!, password: "WrongPass1" }));
      expect(attempt.error).toBeTruthy();
    }
    const blocked = await loginAction({}, form({ identifier: admin.email!, password: "WrongPass1" }));
    expect(blocked.error).toContain("بیش از حد مجاز");
  });
});

describe("ورود دومرحله‌ای پیامکی برای کاربر عادی (۲.۳۲.۰)", () => {
  // SMS provider present ⇒ the OTP gate is active for this suite. The gateway
  // itself is stubbed so deliverOutbox() never leaves the process. متغیرها فقط
  // در همین describe تنظیم می‌شوند تا آزمون «بسته‌شدن ثبت‌نام» که پنل بدون تنظیم
  // می‌خواهد، برهم نخورد.
  beforeAll(() => {
    delete process.env.PAYAMAK_PANEL_API_KEY;
    delete process.env.KAVENEGAR_API_KEY;
    process.env.PAYAMAK_PANEL_USERNAME = "feature-test";
    process.env.PAYAMAK_PANEL_PASSWORD = "feature-test-pass";
    vi.stubGlobal("fetch", (async () => Response.json({ RetStatus: 1, Value: "ok", StrRetStatus: "Successful" })) as typeof fetch);
  });
  afterAll(() => {
    delete process.env.PAYAMAK_PANEL_USERNAME;
    delete process.env.PAYAMAK_PANEL_PASSWORD;
    vi.unstubAllGlobals();
  });

  const OTP_EMAIL_DOMAIN = "@otp-login.test";
  const otpUserIds = async () => (await db.select({ id: s.users.id }).from(s.users).where(like(s.users.email, `%${OTP_EMAIL_DOMAIN}`))).map((r) => r.id);
  const cleanupOtpUsers = async () => {
    const ids = await otpUserIds();
    if (!ids.length) return;
    await db.delete(s.messageOutbox).where(inArray(s.messageOutbox.userId, ids));
    await db.delete(s.mobileVerificationCodes).where(inArray(s.mobileVerificationCodes.userId, ids));
    await db.delete(s.pendingMfaSessions).where(inArray(s.pendingMfaSessions.userId, ids));
    await db.delete(s.sessions).where(inArray(s.sessions.userId, ids));
    await db.delete(s.loginAttempts).where(inArray(s.loginAttempts.identityHash, ids.map((id) => `login-otp:${id}`).concat(ids.map((id) => `login:${id}`))));
    await db.delete(s.auditLogs).where(inArray(s.auditLogs.actorId, ids));
    await db.delete(s.users).where(inArray(s.users.id, ids));
  };
  const outboxSms = async (userId: string) =>
    (await db.select().from(s.messageOutbox).where(and(eq(s.messageOutbox.userId, userId), eq(s.messageOutbox.channel, "sms")))).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const codeOf = (body: string) => body.match(/(\d{6})/)?.[1] ?? "";

  afterEach(cleanupOtpUsers);

  it("حساب نقش‌دار بدون گام پیامکی مستقیم وارد می‌شود؛ فعالِ با نقش سازمانی افزوده هم", async () => {
    const admin = await insertUser(`staff${OTP_EMAIL_DOMAIN}`, "county_admin", fixture.tehranProvinceId, fixture.tehranCountyId);
    const url = await redirectOf(() => loginAction({}, form({ identifier: admin.email!, password: PASSWORD })));
    expect(url).toBe("/dashboard");
    expect((await db.select().from(s.sessions).where(eq(s.sessions.userId, admin.id))).length).toBe(1);
    logout();
    const mixed = await insertUser(`mixed${OTP_EMAIL_DOMAIN}`, "activist", null, null, "reviewer");
    const url2 = await redirectOf(() => loginAction({}, form({ identifier: mixed.email!, password: PASSWORD })));
    expect(url2).toBe("/dashboard");
    expect((await db.select().from(s.sessions).where(eq(s.sessions.userId, mixed.id))).length).toBe(1);
  });

  it("فعال عادی پس از گذرواژه کد پیامکی می‌گیرد و با تأیید کد وارد می‌شود", async () => {
    const user = await insertUser(`plain${OTP_EMAIL_DOMAIN}`, "activist", null, null);
    const state = await loginAction({}, form({ identifier: user.email!, password: PASSWORD }));
    expect(state.otpToken).toBeTruthy();
    expect(state.phoneMasked).toBe(user.phone!.slice(0, 4) + "***" + user.phone!.slice(-3));
    expect(state.error).toBeUndefined();
    // نشستی ساخته نشده و پیامک کد در صف بوده است
    expect((await db.select().from(s.sessions).where(eq(s.sessions.userId, user.id))).length).toBe(0);
    const messages = await outboxSms(user.id);
    expect(messages.length).toBeGreaterThan(0);
    const code = codeOf(messages.at(-1)!.body);
    expect(code).toHaveLength(6);
    expect(messages.at(-1)!.body).toContain("کد ورود");
    // خط WebOTP ندارد — پنل پیامک متنِ دارای دامنه را رد می‌کند
    expect(messages.at(-1)!.body).not.toContain("@");
    const url = await redirectOf(() => verifyLoginOtpAction({}, form({ otpToken: state.otpToken!, phoneMasked: state.phoneMasked!, code })));
    expect(url).toBe("/dashboard");
    expect((await db.select().from(s.sessions).where(eq(s.sessions.userId, user.id))).length).toBe(1);
  });

  it("کد اشتباه خطا می‌دهد و پس از پنج تلاش قفل می‌شود؛ کد تک‌مصرف است", async () => {
    const user = await insertUser(`wrong${OTP_EMAIL_DOMAIN}`, "activist", null, null);
    const state = await loginAction({}, form({ identifier: user.email!, password: PASSWORD }));
    expect(state.otpToken).toBeTruthy();
    const code = codeOf((await outboxSms(user.id)).at(-1)!.body);
    for (let i = 0; i < 5; i++) {
      const attempt = await verifyLoginOtpAction({}, form({ otpToken: state.otpToken!, phoneMasked: "", code: "000000" }));
      expect(attempt.error).toContain("نادرست است");
    }
    // قفل دومرحله‌ای: قفل نرخ‌گذاری حساب (پنج شکست) جلوی تلاش‌های بعدی را می‌گیرد
    const blocked = await verifyLoginOtpAction({}, form({ otpToken: state.otpToken!, phoneMasked: "", code: "000000" }));
    expect(blocked.error).toContain("بیش از حد مجاز");
    // حتی کد درست هم در قفل عبور نمی‌کند
    const stillBlocked = await verifyLoginOtpAction({}, form({ otpToken: state.otpToken!, phoneMasked: "", code }));
    expect(stillBlocked.error).toBeTruthy();
    expect((await db.select().from(s.sessions).where(eq(s.sessions.userId, user.id))).length).toBe(0);
    // کد درستِ همان نشست فقط یک‌بار مصرف است — کاربر تازه با کد تازه وارد می‌شود
    const second = await insertUser(`reuse${OTP_EMAIL_DOMAIN}`, "activist", null, null);
    const state2 = await loginAction({}, form({ identifier: second.email!, password: PASSWORD }));
    const code2 = codeOf((await outboxSms(second.id)).at(-1)!.body);
    expect(await redirectOf(() => verifyLoginOtpAction({}, form({ otpToken: state2.otpToken!, phoneMasked: "", code: code2 })))).toBe("/dashboard");    logout();
    const reused = await verifyLoginOtpAction({}, form({ otpToken: state2.otpToken!, phoneMasked: "", code: code2 }));
    expect(reused.error).toBeTruthy();
  });

  it("ارسال دوبارهٔ کد در cooldown خطا می‌دهد و پس از آن کد تازه می‌فرستد", async () => {
    const user = await insertUser(`resend${OTP_EMAIL_DOMAIN}`, "activist", null, null);
    const state = await loginAction({}, form({ identifier: user.email!, password: PASSWORD }));
    const firstCode = codeOf((await outboxSms(user.id)).at(-1)!.body);
    const tooSoon = await resendLoginOtpAction({}, form({ otpToken: state.otpToken!, phoneMasked: state.phoneMasked! }));
    expect(tooSoon.error).toContain("قبلاً ارسال شده");
    // cooldown با قلاب زمان آزمون عبور می‌کند
    const realDate = Date.now;
    Date.now = () => realDate() + 2 * 60 * 1000;
    try {
      const resent = await resendLoginOtpAction({}, form({ otpToken: state.otpToken!, phoneMasked: state.phoneMasked! }));
      expect(resent.success).toContain("کد تازه");
    } finally { Date.now = realDate; }
    const messages = await outboxSms(user.id);
    expect(messages.length).toBeGreaterThanOrEqual(2);
    expect(codeOf(messages.at(-1)!.body)).not.toBe(firstCode);
    // کد تازه وارد می‌کند
    const url = await redirectOf(() => verifyLoginOtpAction({}, form({ otpToken: state.otpToken!, phoneMasked: "", code: codeOf(messages.at(-1)!.body) })));
    expect(url).toBe("/dashboard");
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
