import { headers } from "next/headers";

// ممیزی امنیتی ۲.۳۱.۰ — Host Header Injection (اولویت ۳): لینک‌های حساس
// (بازیابی گذرواژه، تأیید ایمیل، خط WebOTP) هرگز از Host/Host-Forwarded
// غیرمجاز ساخته نمی‌شوند. دامنه‌های مجاز از APP_ALLOWED_HOSTS (کاما جدا) یا
// پیش‌فرض تولید می‌آیند و APP_BASE_URL در صورت تنظیم، مبنا مطلق است.
const DEFAULT_ALLOWED_HOSTS = "pouyafarhadi.ir,www.pouyafarhadi.ir,localhost:3000,127.0.0.1:3000";

function allowedHosts(): string[] {
  return (process.env.APP_ALLOWED_HOSTS || DEFAULT_ALLOWED_HOSTS)
    .split(",").map((entry) => entry.trim().toLowerCase().replace(/\.$/, "")).filter(Boolean);
}

/** مبنا امن برای لینک‌ها، مستقل از درخواست؛ null یعنی تنظیم نشده. */
export function trustedOrigin(): string | null {
  const base = (process.env.APP_BASE_URL || "").trim().replace(/\/+$/, "");
  if (base) return /^https?:\/\//i.test(base) ? base : `https://${base}`;
  const first = allowedHosts().find((entry) => !entry.startsWith("localhost") && !entry.startsWith("127."));
  return first ? `https://${first}` : null;
}

function hostAllowed(host: string, allowed: string[]): boolean {
  const bare = host.toLowerCase().replace(/\.$/, "");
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
