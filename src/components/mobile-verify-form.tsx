"use client";
// الحاقیهٔ ۲.۲۹.۰ — ورود خودکار کد پیامکی:
// ۱) WebOTP API (اندروید/کروم و مرورگرهای پشتیبانی‌شده): پس از نمایش صفحه
//    گوش می‌شود و با رسیدن پیامکِ حاوی «@دامنه #کد» (متن ارسالی سرور)، کد
//    به‌طور خودکار در فیلد گذاشته و فرم ارسال می‌شود؛ با شروع تایپ دستی،
//    شنونده لغو می‌شود تا هیچ پرکردن ناخواسته‌ای رخ ندهد.
// ۲) iOS/سافاری و سایر مرورگرها: autocomplete="one-time-code" + inputMode
//    کدی بودن، پیشنهاد کد را بالای کیبورد می‌آورد (یک لمس).
// ۳) «این شماره شما نیست؟» نشست معلق را باطل می‌کند و فرم تازهٔ ثبت‌نام می‌دهد.
import { useActionState, useEffect, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, LoaderCircle, RotateCcw, ShieldCheck, XCircle } from "lucide-react";
import { cancelPendingRegistrationAction, resendRegistrationMobileAction, verifyRegistrationMobileAction } from "@/app/actions/mobile-verification";
import { initialActionState } from "@/lib/action-state";

/** Second step of public registration: confirm the SMS OTP sent to the mobile. */
export function MobileVerifyForm({ token, maskedMobile }: { token: string; maskedMobile: string }) {
  const [state, action, pending] = useActionState(verifyRegistrationMobileAction, { token });
  const [resendState, resendAction, resending] = useActionState(resendRegistrationMobileAction, { token });
  const [cancelState, cancelAction, cancelling] = useActionState(cancelPendingRegistrationAction, initialActionState);
  const [wait, setWait] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);
  const filledRef = useRef(false);
  // Countdown starts from the submit handler (not an effect) so setState is
  // never called synchronously inside an effect (react-hooks/set-state-in-effect).
  const startCooldown = () => {
    setWait(60);
    const timer = setInterval(() => setWait((value) => (value > 0 ? value - 1 : 0)), 1000);
    setTimeout(() => clearInterval(timer), 61_000);
  };
  // WebOTP: گوش دادن به پیامک با فرمت «@دامنه #کد»؛ خروج تمیز در unmount و
  // تایپ دستی. هر خطا (عدم پشتیبانی، لغو، رد کاربر) بی‌صدا نادیده گرفته می‌شود.
  useEffect(() => {
    if (!("OTPCredential" in window)) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 120_000);
    navigator.credentials
      .get({ otp: { transport: ["sms"] }, signal: controller.signal, mediation: "optional" } as CredentialRequestOptions)
      .then((credential) => {
        const code = (credential as { code?: string }).code;
        const input = codeRef.current;
        if (!code || !input || filledRef.current) return;
        filledRef.current = true;
        input.value = code.replace(/\D/g, "").slice(0, 6);
        input.form?.requestSubmit();
      })
      .catch(() => { /* تایپ دستی کاربر، لغو شنونده یا مرورگر بدون پشتیبانی */ });
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, []);
  return <>
    <form action={action} className="auth-form">
      <input type="hidden" name="token" value={token} />
      <label>کد تأیید پیامک‌شده به <span dir="ltr">{maskedMobile}</span><div className="input-icon"><ShieldCheck size={18} /><input ref={codeRef} dir="ltr" name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9۰-۹]*" placeholder="------" required maxLength={6} autoFocus onInput={() => { filledRef.current = true; }} /></div><small>کد ۶ رقمی را وارد کنید؛ تا ۱۰ دقیقه اعتبار دارد. در مرورگرهای پشتیبانی‌شده، کد از پیامک به‌طور خودکار وارد می‌شود.</small></label>
      {state.error && <div className="form-error" role="alert">{state.error}</div>}
      <button className="primary-button auth-submit" disabled={pending}>{pending ? <><LoaderCircle size={18} className="spin" /> در حال بررسی...</> : <>تأیید و فعال‌سازی حساب<ArrowLeft size={18} /></>}</button>
    </form>
    <form action={(formData) => { startCooldown(); resendAction(formData); }} className="auth-form">
      <input type="hidden" name="token" value={token} />
      {resendState.success && <div className="form-success" role="status"><CheckCircle2 size={14} /> {resendState.success}</div>}
      {resendState.error && <div className="form-error" role="alert">{resendState.error}</div>}
      <button type="submit" className="text-link" disabled={resending || wait > 0}>
        {resending ? <><LoaderCircle size={15} className="spin" /> در حال ارسال...</>
          : wait > 0 ? <><RotateCcw size={15} /> ارسال دوباره کد تا {wait.toLocaleString("fa-IR")} ثانیه دیگر</>
            : <><RotateCcw size={15} /> ارسال دوباره کد تأیید</>}
      </button>
    </form>
    <form action={cancelAction} className="auth-form">
      <input type="hidden" name="token" value={token} />
      {cancelState.error && <div className="form-error" role="alert">{cancelState.error}</div>}
      <button type="submit" className="text-link" disabled={cancelling}>
        {cancelling ? <><LoaderCircle size={15} className="spin" /> در حال لغو...</> : <><XCircle size={15} /> این شماره شما نیست؟ ثبت‌نام با شمارهٔ دیگر</>}
      </button>
    </form>
  </>;
}
