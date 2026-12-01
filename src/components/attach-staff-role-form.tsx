"use client";
// الحاقیهٔ ۲.۳۰.۰ — تخصیص نقش سازمانی به یک حساب موجود (معمولاً فعال قرآنی
// ثبت‌نام‌شده) با همان شماره موبایل، بدون حساب دوم و بدون ثبت‌نام مجدد.
// اکشن سمت سرور (attachStaffRoleAction) وجود حساب را با شماره پیدا و اعتبارسنجی
// می‌کند؛ این فرم فقط نقش، محدودهٔ جغرافیایی، نقش سفارشی و حوزه‌های تخصصی می‌گیرد.
import { useActionState, useState } from "react";
import { LoaderCircle, UserPlus } from "lucide-react";
import { attachStaffRoleAction } from "@/app/actions/management";
import { initialActionState } from "@/lib/action-state";
import { roleLabels, type UserRole } from "@/lib/constants";
type Province = { id: number; name: string };
type County = { id: number; name: string; provinceId: number };
type Specialty = { id: number; title: string };
type CustomRoleOption = { id: string; label: string; baseRole: UserRole };

export function AttachStaffRoleForm({ provinces, counties, specialties, actorRole, canAssignCustomRole, customRoles }: { provinces: Province[]; counties: County[]; specialties: Specialty[]; actorRole: UserRole; canAssignCustomRole: boolean; customRoles?: CustomRoleOption[] }) {
  const [state, action, pending] = useActionState(attachStaffRoleAction, initialActionState);
  const [phone, setPhone] = useState("");
  const [selectedRole, setSelectedRole] = useState("");
  const [province, setProvince] = useState(String(actorRole === "province_admin" ? "" : ""));
  const [county, setCounty] = useState("");
  const [customRoleId, setCustomRoleId] = useState("");
  const [selectedSpecialties, setSelectedSpecialties] = useState<Set<number>>(new Set());
  const allowed: UserRole[] = actorRole === "super_admin" ? ["province_admin", "county_admin", "reviewer", "specialist"] : ["county_admin", "reviewer", "specialist"];
  const toggleSpecialty = (id: number) => setSelectedSpecialties((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  return <form action={action} className="management-form"><div className="form-grid">
    <label className="full-field">شماره موبایل حساب موجود<input type="tel" name="phone" value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" required maxLength={20} placeholder="09123456789" /><small>حساب فعالِ ثبت‌نام‌شده با این شماره پیدا می‌شود و نقش سازمانی روی «همان حساب» اضافه می‌شود — نه حساب جدید. ورود همچنان با همین شماره انجام می‌شود.</small></label>
    <label>نقش سازمانی افزوده<select name="role" required value={selectedRole} onChange={(event) => setSelectedRole(event.target.value)}><option value="">انتخاب نقش</option>{allowed.map((item) => <option value={item} key={item}>{roleLabels[item]}</option>)}</select><small>مجوزهای این نقش به مجوزهای فعالِ همان حساب اضافه می‌شود؛ نقش پایهٔ فعال حفظ می‌شود.</small></label>
    {canAssignCustomRole && customRoles ? <label>نقش سفارشی (اختیاری)<select name="customRoleId" value={customRoleId} onChange={(event) => setCustomRoleId(event.target.value)}><option value="">بدون نقش سفارشی — مجوزهای نقش بالا</option>{customRoles.map((item) => <option value={item.id} key={item.id}>{item.label} (مبنای محدوده: {roleLabels[item.baseRole]})</option>)}</select><small>با انتخاب نقش سفارشی، مجوزهای سمت سازمانی از فهرست نقش سفارشی خوانده می‌شود.</small></label> : null}
    <label>استان<select name="provinceId" value={province} onChange={(event) => { setProvince(event.target.value); setCounty(""); }} required><option value="">انتخاب استان</option>{provinces.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
    <label>شهرستان<select name="countyId" value={county} onChange={(event) => setCounty(event.target.value)}><option value="">همه شهرستان‌های استان</option>{counties.filter((item) => String(item.provinceId) === province).map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
    {selectedRole === "specialist" && <label className="full-field">حوزه‌های تخصصی کارشناس<div className="specialty-grid">{specialties.map((item) => <label key={item.id}><input type="checkbox" name="specialtyIds" value={item.id} checked={selectedSpecialties.has(item.id)} onChange={() => toggleSpecialty(item.id)} /><span>{item.title}</span></label>)}</div><small>کارشناس فقط ارجاع‌های حوزه‌های انتخابی و محدودهٔ مجاز خود را می‌بیند.</small></label>}
  </div>{state.error && <div className="form-error" role="alert">{state.error}</div>}<button className="primary-button" disabled={pending}>{pending ? <LoaderCircle className="spin" size={16} /> : <UserPlus size={16} />} افزودن نقش به حساب موجود</button></form>;
}
