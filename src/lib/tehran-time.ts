// ماژول مشترک زمان تهران — بدون "use client" تا کامپوننت‌های سرور هم بتوانند
// آن را فرا بخوانند (الحاقیهٔ ۲.۳۰.۱: اصلاح خطای client-reference در صفحهٔ
// رویدادها هنگام رندر فرم ویرایش رویداد پیش‌رو).
/** Tehran-local wire value («YYYY-MM-DDTHH:mm») produced from a Date. */
export function tehranLocalInput(value: Date): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(value).replace(" ", "T");
}
