import { redirect } from "next/navigation";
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
  return <main className="mfa-setup-shell">
    <section className="mfa-setup-card">
      <h1>فعال‌سازی اجباری احراز هویت دومرحله‌ای</h1>
      <p>دسترسی مدیریتی شما تا تکمیل راه‌اندازی احراز هویت دومرحله‌ای باز نمی‌شود. با اپلیکیشن احراز هویت (مانند Google Authenticator) بارکد را بخوانید و کد شش‌رقمی را وارد کنید.</p>
      <MfaDisabledPanel required />
    </section>
  </main>;
}
