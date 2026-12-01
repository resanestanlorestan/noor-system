import { and, count, eq, isNull } from "drizzle-orm";
import { IdleTimeout } from "@/components/idle-timeout";
import { WorkspaceShell } from "@/components/workspace-shell";
import { db } from "@/db";
import { activists, notifications } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { roleLabels } from "@/lib/constants";
import { faDate } from "@/lib/format";
import { effectivePermissions } from "@/lib/permissions";
import { getContent } from "@/lib/site-content";
import { getSiteSettings } from "@/lib/site-settings";
import { IDLE_TIMEOUT_MS, IDLE_WARNING_MS } from "@/lib/session-timeout";
export const dynamic = "force-dynamic";
export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [unreadRows, grants, photoRows, content, settings] = await Promise.all([
    db.select({ total: count() }).from(notifications).where(and(eq(notifications.userId, user.id), isNull(notifications.readAt))),
    effectivePermissions(user),
    // الحاقیهٔ ۲.۹.۳: تصویر پرسنلیِ پروندهٔ کاربرِ فعال، به‌عنوان آواتار نوار بالا و منو
    db.select({ photoDocumentId: activists.photoDocumentId }).from(activists).where(eq(activists.userId, user.id)).limit(1),
    // الحاقیهٔ ۲.۱۸.۴: متن‌های پوستهٔ سامانه (برند منو، نوار بالا، جست‌وجو) از CMS
    getContent(),
    // الحاقیهٔ ۲.۱۸.۵: لوگوی سایت (null = آیکن پیش‌فرض)
    getSiteSettings(),
  ]);
  const photoDocumentId = photoRows[0]?.photoDocumentId ?? null;
  // الحاقیهٔ ۲.۱۸.۷ — خروج خودکار در صورت عدم فعالیت روی همهٔ بخش‌های نیازمند ورود؛
  // سقف‌ها از lib/session-timeout می‌آیند تا در آینده از تنظیمات داشبورد قابل تغییر باشند
  return <><WorkspaceShell name={user.fullName} role={user.effectiveRole} rolesLabel={[user.customRoleLabel, user.staffRole && user.staffRole !== user.role ? roleLabels[user.staffRole] : null, roleLabels[user.role]].filter(Boolean).join(" · ")} customRoleLabel={user.customRoleLabel} permissions={[...grants]} today={faDate(new Date())} unread={unreadRows[0]?.total ?? 0} photoUrl={photoDocumentId ? `/api/documents/${photoDocumentId}` : null} brandTitle={content.text("shell.brand.title")} brandSubtitle={content.text("shell.brand.subtitle")} topbarTitle={content.text("shell.topbar.title")} searchPlaceholder={content.text("shell.search.placeholder")} logoUrl={settings.logoUrl}>{children}</WorkspaceShell><IdleTimeout idleMs={IDLE_TIMEOUT_MS} warnMs={IDLE_WARNING_MS} /></>;
}
