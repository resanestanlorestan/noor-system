import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { db } from "@/db";
import { counties, customRoles, provinces, specialties } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { ensureReferenceData } from "@/lib/data";
import { can } from "@/lib/permissions";
import { AttachStaffRoleForm } from "@/components/attach-staff-role-form";

// الحاقیهٔ ۲.۳۰.۰ — افزودن نقش سازمانی به یک حساب موجود (معمولاً فعال قرآنی) با
// همان شماره موبایل و کد ملی؛ بدون حساب دوم و بدون ثبت‌نام مجدد. نقش پایهٔ
// حساب دست‌نخورده می‌ماند و مجوزها از اجتماع دو نقش خوانده می‌شود.
export default async function AttachStaffRolePage() {
  const actor = await requireUser();
  if (!(await can(actor, "users.manage"))) redirect("/dashboard");
  await ensureReferenceData();
  const [p, c, s, roleOptions] = await Promise.all([
    db.select().from(provinces).orderBy(provinces.name),
    db.select().from(counties).orderBy(counties.name),
    db.select().from(specialties).orderBy(specialties.id),
    db.select({ id: customRoles.id, label: customRoles.label, baseRole: customRoles.baseRole }).from(customRoles).orderBy(customRoles.label),
  ]);
  return <><div className="ws-breadcrumb"><Link href="/users">کاربران</Link><span> / </span><b>نقش مدیریتی به حساب موجود</b></div>
    <div className="ws-page-head"><div><div className="ws-eyebrow"><span /> حساب واحد با چند نقش</div><h1>افزودن نقش سازمانی به حساب موجود</h1><p>شماره موبایل حسابِ ثبت‌نام‌شده را وارد کنید؛ نقش سازمانی روی همان حساب اضافه می‌شود و شماره موبایل و کد ملی شخص همچنان یکی است.</p></div><Link className="secondary-button" href="/users"><ArrowRight size={16} /> بازگشت</Link></div>
    <section className="ws-panel detail-section"><AttachStaffRoleForm provinces={actor.effectiveRole === "province_admin" ? p.filter((x) => x.id === actor.provinceId) : p} counties={c} specialties={s} actorRole={actor.effectiveRole} canAssignCustomRole={actor.effectiveRole === "super_admin"} customRoles={roleOptions} /></section>
    <section className="ws-panel"><div className="detail-section-head"><div><span>راهنما</span><h2>این صفحه برای چه کاری است؟</h2></div></div>
      <ul className="side-list">
        <li>اگر شخص از قبل در سامانه ثبت‌نام کرده (نقش «فعال قرآنی»)، نیازی به «ایجاد کاربر» و شماره دوم نیست؛ همین صفحه نقش مدیریتی/کارشناسی را به همان حساب اضافه می‌کند.</li>
        <li>نقش پایهٔ حساب تغییر نمی‌کند؛ پروندهٔ شخصی، کد ملی، گذرواژه و شماره موبایل همان حساب باقی می‌ماند و ورود با همان شماره انجام می‌شود.</li>
        <li>حذف یا تغییر نقش افزوده بعداً از «ویرایش کاربر» همین حساب انجام می‌شود و هیچ داده‌ای از حساب پاک نمی‌شود.</li>
        <li>برای کاربری که اصلاً حساب ندارد، از «ایجاد کاربر» استفاده کنید (همان جریان قبلی).</li>
      </ul>
    </section></>;
}
