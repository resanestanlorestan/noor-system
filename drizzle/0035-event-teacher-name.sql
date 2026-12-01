-- الحاقیهٔ ۲.۳۰.۱ — فیلد «نام استاد» برای رویدادها
-- ستون اختیاری روی جدول events: رویدادهای قبلی NULL می‌مانند و هیچ خطایی
-- ایجاد نمی‌شود؛ در فرم ثبت/ویرایش و نمایش رویداد استفاده می‌شود.
-- همهٔ دستورات Idempotent.
-- بازگشت (DOWN): ALTER TABLE events DROP COLUMN teacher_name;

ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "teacher_name" varchar(120);
