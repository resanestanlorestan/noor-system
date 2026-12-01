"use client";
// الحاقیهٔ ۲.۲۸.۳ — حفظ اطلاعات فرم ثبت‌نام پس از خطای گذرواژه: React 19 پس از
// اتمام هر اکشن (حتی خطای اعتبارسنجی بدون ریدایرکت) فرم‌های uncontrolled را
// ریست می‌کند و کاربر مجبور به واردکردن دوبارهٔ همه‌چیز می‌شد. حالا فیلدهای
// مشخصات (نام، نام خانوادگی، موبایل، ایمیل) کنترل‌شده‌اند و از state محلی رندر
// می‌شوند — با هیچ خطایی پاک نمی‌شوند — و فقط گذرواژه و تکرار آن پس از هر خطا
// به‌صورت خودکار خالی می‌شوند (هرگز به‌صورت متن یا attribute از سرور برنمی‌گردند
// و در هیچ ذخیره‌ای نمی‌مانند). خطای گذرواژه/تکرار با مارکر field اکشن به‌صورت
// درون‌خطی کنار همان فیلد نمایش داده می‌شود؛ سایر خطاها در پایین فرم.
// الحاقیهٔ ۲.۲۹.۰ — «ادامهٔ ثبت‌نام»: مشخصات فرم (بدون هیچ گذرواژه‌ای) در
// sessionStorage همین مرورگر هم ذخیره می‌شود تا اگر کاربر پیش از ارسال فرم از
// صفحه خارج شد و برگشت، فقط گذرواژه‌ها را وارد کند؛ پس از ثبت‌نام موفق پاک
// می‌شود و پس از هر خطا با مقدار تازه بازنویسی می‌شود.
import { useActionState, useState } from "react";
import { ArrowLeft, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, MessageSquare, RefreshCw, ShieldCheck, Smartphone, UserRound } from "lucide-react";
import { loginAction, registerAction, resendLoginOtpAction, setupAction, verifyLoginOtpAction, verifyMfaLoginAction } from "@/app/actions/auth";
import { initialActionState } from "@/lib/action-state";
import { PASSWORD_POLICY_HINT } from "@/lib/validation";

const REGISTER_PROFILE_KEY = "noor-register-profile";

type Mode = "login" | "register" | "setup";
// الحاقیهٔ ۲.۳۲.۰ — گام دوم ورود پیامکی کاربران عادی: کد شش‌رقمی پیامک‌شده به
// شمارهٔ حساب (نمایش ماسک‌شده) وارد و تأیید می‌شود؛ «ارسال دوبارهٔ کد» با
// cooldown سمت سرور به‌صورت فرم جداگانه در همان کارت است.
function SmsOtpForm({ otpToken, phoneMasked }: { otpToken: string; phoneMasked: string }) {
  const [state, action, pending] = useActionState(verifyLoginOtpAction, { otpToken, phoneMasked });
  const [resend, resendAction, resending] = useActionState(resendLoginOtpAction, {});
  const token = state.otpToken || otpToken;
  const masked = state.phoneMasked || phoneMasked;
  return <div className="auth-otp-stack">
    <form action={action} className="auth-form">
      <input type="hidden" name="otpToken" value={token} />
      <input type="hidden" name="phoneMasked" value={masked} />
      <p className="otp-hint">کد شش‌رقمی به شمارهٔ <bdi dir="ltr">{masked}</bdi> پیامک شد. آن را در کادر زیر وارد کنید.</p>
      <label>کد تأیید پیامکی<div className="input-icon"><MessageSquare size={18} /><input dir="ltr" name="code" autoComplete="one-time-code" inputMode="numeric" pattern="\d{6}" placeholder="۱۲۳۴۵۶" required maxLength={6} autoFocus /></div><small>کد ۱۰ دقیقه اعتبار دارد؛ برای امنیت حساب، آن را در اختیار هیچ‌کس قرار ندهید.</small></label>
      {state.error && <div className="form-error" role="alert">{state.error}</div>}
      <button className="primary-button auth-submit" disabled={pending}>{pending ? <><LoaderCircle size={18} className="spin" /> در حال بررسی...</> : <>تأیید و ورود<ArrowLeft size={18} /></>}</button>
    </form>
    <form action={resendAction} className="auth-form auth-otp-resend">
      <input type="hidden" name="otpToken" value={token} />
      <input type="hidden" name="phoneMasked" value={masked} />
      {resend.success && <div className="form-success" role="status">{resend.success}</div>}
      {resend.error && <div className="form-error" role="alert">{resend.error}</div>}
      <button type="submit" className="text-link" disabled={resending}>{resending ? <><LoaderCircle size={16} className="spin" /> در حال ارسال...</> : <>ارسال دوبارهٔ کد<RefreshCw size={16} /></>}</button>
    </form>
  </div>;
}
function MfaChallengeForm({ mfaToken, onBack }: { mfaToken: string; onBack: () => void }) {
  const [state, action, pending] = useActionState(verifyMfaLoginAction, { mfaToken });
  return <form action={action} className="auth-form">
    <input type="hidden" name="mfaToken" value={state.mfaToken || mfaToken} />
    <label>کد تأیید دومرحله‌ای<div className="input-icon"><ShieldCheck size={18} /><input dir="ltr" name="code" autoComplete="one-time-code" inputMode="numeric" placeholder="۶ رقمی یا کد بازیابی" required maxLength={13} autoFocus /></div><small>کد اپلیکیشن احراز هویت یا یکی از کدهای بازیابی را وارد کنید.</small></label>
    {state.error && <div className="form-error" role="alert">{state.error}</div>}
    <button className="primary-button auth-submit" disabled={pending}>{pending ? <><LoaderCircle size={18} className="spin" /> در حال بررسی...</> : <>تأیید و ورود<ArrowLeft size={18} /></>}</button>
    <button type="button" className="text-link mfa-back" onClick={onBack}>بازگشت به ورود</button>
  </form>;
}

export function AuthForm({ mode }: { mode: Mode }) {
  const [state, action, pending] = useActionState(mode === "login" ? loginAction : mode === "register" ? registerAction : setupAction, initialActionState);
  const [showPassword, setShowPassword] = useState(false);
  const [dismissedMfaToken, setDismissedMfaToken] = useState<string | null>(null);
  // الحاقیهٔ ۲.۲۸.۳ — مشخصات فرم ثبت‌نام/راه‌اندازی در state محلی می‌ماند؛
  // گذرواژه‌ها هم کنترل‌شده‌اند ولی با الگوی رسمی مقایسهٔ state اکشن در رندر،
  // پس از هر خطا خالی می‌شوند تا هیچ گذرواژه‌ای در فرم باقی نماند.
  // hooks بی‌قید و قبل از early-return MFA (قانون ری‌اکت).
  const profiled = mode !== "login";
  const [profile, setProfile] = useState({ firstName: "", lastName: "", mobile: "", email: "" });
  const [passwords, setPasswords] = useState({ password: "", confirmation: "" });
  const [lastState, setLastState] = useState(state);
  // بازیابی یک‌بارهٔ مشخصات ذخیره‌شده در اولین رندر کلاینت (هرگز گذرواژه؛
  // سمت سرور sessionStorage وجود ندارد و بدون مقدار ذخیره‌شده چیزی نمی‌آید).
  // الگوی رسمی «چک و ست در رندر» با state، نه ref (قانون react-hooks).
  const [restored, setRestored] = useState(false);
  if (profiled && !restored) {
    setRestored(true);
    if (typeof window !== "undefined") {
      try {
        const saved = JSON.parse(window.sessionStorage.getItem(REGISTER_PROFILE_KEY) || "null");
        if (saved && typeof saved === "object") {
          const next = {
            firstName: String(saved.firstName ?? "").slice(0, 80),
            lastName: String(saved.lastName ?? "").slice(0, 100),
            mobile: String(saved.mobile ?? "").slice(0, 20),
            email: String(saved.email ?? "").slice(0, 254),
          };
          if (next.firstName || next.lastName || next.mobile || next.email) setProfile(next);
        }
      } catch { /* خرابی ذخیره‌سازی اهمیتی ندارد */ }
    }
  }
  if (state !== lastState) {
    setLastState(state);
    if (profiled && state.error) {
      setPasswords({ password: "", confirmation: "" });
      // مشخصات همان لحظه در sessionStorage تازه می‌شود تا رفرش/برگشت هم حفظشان کند.
      try { window.sessionStorage.setItem(REGISTER_PROFILE_KEY, JSON.stringify(profile)); } catch { /* بی‌اهمیت */ }
    }
  }
  const activeMfaToken = mode === "login" && state.mfaToken && state.mfaToken !== dismissedMfaToken ? state.mfaToken : null;
  // الحاقیهٔ ۲.۳۲.۰ — گام دوم پیامکی بر چالش TOTP تقدم دارد؛ هر دو فقط با
  // مقدار تازهٔ همان درخواست ورود نمایش داده می‌شوند.
  if (mode === "login" && state.otpToken) return <SmsOtpForm otpToken={state.otpToken} phoneMasked={state.phoneMasked || ""} />;
  if (activeMfaToken) return <MfaChallengeForm mfaToken={activeMfaToken} onBack={() => setDismissedMfaToken(activeMfaToken)} />;
  const setField = (key: keyof typeof profile) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setProfile((p) => ({ ...p, [key]: value }));
    if (!profiled) return;
    try {
      const next = { ...JSON.parse(window.sessionStorage.getItem(REGISTER_PROFILE_KEY) || "{}"), [key]: value };
      window.sessionStorage.setItem(REGISTER_PROFILE_KEY, JSON.stringify(next));
    } catch { /* بی‌اهمیت */ }
  };
  const setPassword = (key: "password" | "confirmation") => (e: React.ChangeEvent<HTMLInputElement>) => setPasswords((p) => ({ ...p, [key]: e.target.value }));
  const inlineField = profiled && state.error && state.field === "password" ? "password" : profiled && state.error && state.field === "confirmation" ? "confirmation" : null;
  const genericError = state.error && !inlineField ? state.error : null;
  return <form action={profiled ? (formData) => { // الحاقیهٔ ۲.۲۹.۰ — با ارسال موفق، ذخیرهٔ مشخصات پاک می‌شود؛ خطا در رندر بازنویسی‌اش می‌کند.
    try { window.sessionStorage.removeItem(REGISTER_PROFILE_KEY); } catch { /* بی‌اهمیت */ }
    action(formData);
  } : action} className="auth-form">
    {profiled && <div className="auth-name-row">
      <label>نام<div className="input-icon"><UserRound size={18} /><input name="firstName" autoComplete="given-name" placeholder="نام" required maxLength={80} value={profile.firstName} onChange={setField("firstName")} /></div></label>
      <label>نام خانوادگی<div className="input-icon"><UserRound size={18} /><input name="lastName" autoComplete="family-name" placeholder="نام خانوادگی" required maxLength={100} value={profile.lastName} onChange={setField("lastName")} /></div></label>
    </div>}
    {mode === "login"
      ? <label>شماره موبایل یا ایمیل<div className="input-icon"><UserRound size={18} /><input dir="ltr" name="identifier" autoComplete="username" placeholder="09123456789 یا example@email.com" required maxLength={254} /></div><small>ورود با شماره موبایل یا ایمیل حساب ممکن است.</small></label>
      : <label>شماره موبایل<div className="input-icon"><Smartphone size={18} /><input dir="ltr" name="mobile" type="tel" autoComplete="tel" inputMode="tel" placeholder="09123456789" required maxLength={20} value={profile.mobile} onChange={setField("mobile")} /></div><small>{mode === "register" ? "کد تأیید فعال‌سازی حساب به این شماره پیامک می‌شود و ورود بعدی نیز با همین شماره است." : "ورود بعدی مدیر با همین شماره انجام می‌شود."}</small></label>}
    {profiled && <label>ایمیل (اختیاری)<div className="input-icon"><Mail size={18} /><input dir="ltr" name="email" type="email" autoComplete="email" placeholder="example@email.com — اختیاری" maxLength={254} value={profile.email} onChange={setField("email")} /></div><small>بسیاری از کاربران ایمیل ندارند؛ ثبت آن اختیاری است و فقط برای اطلاع‌رسانی ایمیلی استفاده می‌شود.</small></label>}
    <label>گذرواژه<div className="input-icon"><LockKeyhole size={18} /><input dir="ltr" name="password" type={showPassword ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder={mode === "login" ? "گذرواژه خود را وارد کنید" : "حداقل ۸ نویسه با حروف بزرگ، کوچک و عدد"} required maxLength={128} value={mode === "login" ? undefined : passwords.password} onChange={mode === "login" ? undefined : setPassword("password")} aria-invalid={inlineField === "password" || undefined} /><button type="button" className="reveal-password" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "پنهان کردن گذرواژه" : "نمایش گذرواژه"}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>{profiled && <small>{PASSWORD_POLICY_HINT}</small>}{inlineField === "password" && <div className="form-error field-error" role="alert">{state.error}</div>}</label>
    {profiled && <label>تکرار گذرواژه<div className="input-icon"><LockKeyhole size={18} /><input dir="ltr" name="confirmation" type={showPassword ? "text" : "password"} autoComplete="new-password" placeholder="گذرواژه را دوباره وارد کنید" required maxLength={128} value={passwords.confirmation} onChange={setPassword("confirmation")} aria-invalid={inlineField === "confirmation" || undefined} /></div>{inlineField === "confirmation" && <div className="form-error field-error" role="alert">{state.error}</div>}</label>}
    {mode === "setup" && <label>کد راه‌اندازی محلی<div className="input-icon"><LockKeyhole size={18} /><input dir="ltr" name="code" type="password" autoComplete="off" placeholder="کد موجود در فایل خصوصی" required maxLength={128} /></div></label>}
    {genericError && <div className="form-error" role="alert">{genericError}</div>}
    <button className="primary-button auth-submit" disabled={pending}>{pending ? <><LoaderCircle size={18} className="spin" /> در حال پردازش...</> : <>{mode === "login" ? "ورود به سامانه" : mode === "register" ? "ایجاد حساب کاربری" : "ایجاد مدیر اولیه"}<ArrowLeft size={18} /></>}</button>
  </form>;
}
