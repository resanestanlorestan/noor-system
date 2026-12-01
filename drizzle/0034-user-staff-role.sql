-- الحاقیهٔ ۲.۳۰.۰ — حساب واحد با چند نقش: «نقش مدیریتی افزوده» (staff_role)
-- هر کاربر علاوه بر نقش پایهٔ حساب (role) می‌تواند یک نقش سازمانی افزوده داشته
-- باشد (province_admin/county_admin/reviewer/specialist). فعالِ ثبت‌نام‌شده با
-- همان شماره موبایل و کد ملی، بدون حساب دوم، نقش مدیریتی می‌گیرد؛ مجوزها از
-- اجتماع دو نقش خوانده می‌شود و محدودهٔ جغرافیایی از نقش افزوده (همان
-- province_id/county_id موجود). NULL یعنی حساب تک‌نقشیِ سابق.
-- همهٔ دستورات Idempotent.
-- بازگشت (DOWN): ALTER TABLE app_users DROP COLUMN staff_role;

ALTER TABLE "app_users" ADD COLUMN IF NOT EXISTS "staff_role" "app_role";
CREATE INDEX IF NOT EXISTS "app_users_staff_role_idx" ON "app_users" ("staff_role");
