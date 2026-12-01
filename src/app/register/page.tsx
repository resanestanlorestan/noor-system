import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { AuthShell } from "@/components/auth-shell";
import { PENDING_VERIFICATION_COOKIE, resolvePendingVerificationToken } from "@/lib/mobile-verification";
export const dynamic = "force-dynamic";

// الحاقیهٔ ۲.۱۴.۰ — بازگشت /register به وظیفهٔ اصلی خودش: فقط ایجاد حساب کاربری
// (نام، نام خانوادگی، شماره موبایل، گذرواژه) با همان جریان پیامک تأیید. تمام
// اطلاعات تکمیلی پرونده (هویتی، تحصیلات، تخصص‌ها، حفظ قرآن، سوابق، مدارک) در
// بخش «پرونده‌ها» و از مسیر ویزارد مرحله‌ای /cases/new تکمیل می‌شود؛ هیچ داده
// یا قابلیتی حذف نشده و همهٔ ستون‌ها و جداول همان‌های قبلی هستند.
// الحاقیهٔ ۲.۲۹.۰ — «ادامهٔ ثبت‌نام»: اگر کاربر برای دیدن پیامک از صفحه خارج شد
// و برگشت، کوکی نشست معلق (httpOnly) او را بدون شروع مجدد مستقیم به همان گام
// تأیید می‌برد؛ کوکی فقط در صورت اعتبار توکن سمت سرور و فعال‌نبودن حساب
// دنبال می‌شود و هیچ نشست ورودی نمی‌سازد.
export default async function RegisterPage() {
  if (await getCurrentUser()) redirect("/dashboard");
  const pendingToken = (await cookies()).get(PENDING_VERIFICATION_COOKIE)?.value;
  if (pendingToken) {
    const userId = await resolvePendingVerificationToken(pendingToken);
    if (userId) {
      const [pending] = await db.select({ active: users.active }).from(users).where(eq(users.id, userId)).limit(1);
      if (pending && !pending.active) redirect(`/register/verify/${pendingToken}`);
    }
  }
  return <AuthShell mode="register" />;
}
