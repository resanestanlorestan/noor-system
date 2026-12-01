import Link from "next/link";
import { and, desc, eq, or } from "drizzle-orm";
import { notFound } from "next/navigation";
import { alias } from "drizzle-orm/pg-core";
import { ArrowLeft, ArrowRight, CalendarDays, CheckCircle2, Download, FileQuestion, FileText, MapPin, Pencil, Send, ShieldCheck, UserRound } from "lucide-react";
import { db } from "@/db";
import { activistOrganizations, activistSpecialties, activistSpecialtyDetails, activistWritings, activityRecords, certificates, counties, documentRequests, documents, educationalCourses, educationRecords, caseStepDefinitions, expertNotes, formAnswers, formDefinitions, organizations, provinces, specialties, statusHistory, users, workHistory } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { completeness, getCaseForUser, isManager } from "@/lib/data";
import { can } from "@/lib/permissions";
import { DynamicAnswersView } from "@/components/dynamic-fields";
import { type FormAnswers, type FormConfig } from "@/lib/form-config";
import { computeCaseSteps, loadCaseStepFacts } from "@/lib/case-steps";
import { loadCaseFieldMeta } from "@/lib/case-field-meta";
import { loadSpecialtyDetailMeta } from "@/lib/specialty-detail-meta";
import { resolvedCaseField } from "@/lib/case-field-catalog";
import { CaseStepsBar } from "@/components/case-progress";
import { FlashNotice } from "@/components/flash-notice";
import { popFlash } from "@/lib/flash";
import { faDate, faNumber, isoToJalali } from "@/lib/format";
import { documentLinkTargetLabels, listDocumentLinks } from "@/lib/entity-documents";
import { documentRequestStatusLabels, documentTypeLabels, formatSpecialtyDetail, sourceLabels, statusLabels, writingTypeLabels } from "@/lib/constants";
import { assignExpertAction, decisionAction, prepareCaseAction, returnToCompletingAction, submitCaseAction } from "@/app/actions/cases";
import { addWritingAction, deleteWritingAction } from "@/app/actions/records";
import { explainDocumentRequestAction } from "@/app/actions/workflow";
import { StatusBadge } from "@/components/case-table";
import { ConfirmButton, DocumentUpload, PhotoRemove, PhotoUpload } from "@/components/case-controls";
import { ActivityRecordsSection, CertificatesSection, EducationalCoursesSection, OrganizationLinksSection, WorkHistorySection } from "@/components/activity-records";
import { EducationRecordsSection } from "@/components/education-records";
import { WorkflowSections, WorkflowSide, ExpertNotesSection } from "@/components/workflow-panels";

const EDITABLE_DETAIL_STATUSES = ["draft", "completing", "needs_correction"] as const;
type EditableDetailStatus = (typeof EDITABLE_DETAIL_STATUSES)[number];

export default async function CaseDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string }> }) {
  const user = await requireUser(); const { id } = await params; const query = await searchParams; const flash = popFlash(query.m);
  // الحاقیهٔ ۲.۱۰.۴ — جزئیات پروندهٔ حذف‌شده فقط برای مدیر کل باز می‌شود
  const row = await getCaseForUser(user, id, { allowDeleted: user.effectiveRole === "super_admin" }); if (!row) notFound();
  const { application: app, activist: person } = row;
  // الحاقیهٔ ۲.۱۰.۰: نوار پیشرفت مراحل در بالای صفحهٔ پرونده برای پرونده‌های قابل ویرایش
  const stepPlan = EDITABLE_DETAIL_STATUSES.includes(app.status as EditableDetailStatus) && (await can(user, "cases.edit"))
    ? computeCaseSteps(await loadCaseStepFacts(person, app.status, id))
    : null;
  const activityProvince = alias(provinces, "activity_province"); const activityCounty = alias(counties, "activity_county");
  // الحاقیهٔ ۲.۲۶.۰ — برچسب دکمه‌های کنترل/ارسال از override مدیریت مراحل
  // الحاقیهٔ ۲.۲۸.۰ — جزئیات تخصص‌ها با تنظیمات پویای پنل مدیریت تخصص‌ها
  const [actionMeta, detailMeta] = await Promise.all([loadCaseFieldMeta(), loadSpecialtyDetailMeta()]);
  const readinessLabel = resolvedCaseField(actionMeta, "review.readiness").label;
  const submitLabel = resolvedCaseField(actionMeta, "review.submit").label;
  // برچسب‌های شبکهٔ اطلاعات فردی جزئیات پرونده هم از همان override می‌آیند
  const detailLabels: Record<string, string> = {
    father: resolvedCaseField(actionMeta, "identity.fatherName").label,
    nationalId: resolvedCaseField(actionMeta, "identity.nationalId").label,
    idCard: resolvedCaseField(actionMeta, "identity.idCardNumber").label,
    idIssue: resolvedCaseField(actionMeta, "identity.idIssuePlace").label,
    job: resolvedCaseField(actionMeta, "specialties.job").label,
    birth: resolvedCaseField(actionMeta, "identity.birthDate").label,
    gender: resolvedCaseField(actionMeta, "identity.gender").label,
    phone: resolvedCaseField(actionMeta, "identity.phone").label,
    email: resolvedCaseField(actionMeta, "identity.contactEmail").label,
    city: resolvedCaseField(actionMeta, "location.city").label,
    postal: resolvedCaseField(actionMeta, "location.postalCode").label,
    activityGeo: `${resolvedCaseField(actionMeta, "location.activityProvinceId").label} و ${resolvedCaseField(actionMeta, "location.activityCountyId").label}`,
    activityPlace: resolvedCaseField(actionMeta, "location.activityPlace").label,
    address: resolvedCaseField(actionMeta, "location.address").label,
  };
  const [specs, writingRows, docs, history, province, county, experts, missing, docRequests, activityRecordRows, courseRows, certificateRows, organizationLinkRows, allOrganizations, activityProvinceRow, activityCountyRow, educationRows, workHistoryRows, expertNoteRows] = await Promise.all([
    db.select({ specialtyId: activistSpecialties.specialtyId, title: specialties.title, code: specialties.code, detailValue: activistSpecialtyDetails.detailValue, detailOptions: activistSpecialtyDetails.detailOptions, juzParts: activistSpecialtyDetails.juzParts }).from(activistSpecialties).innerJoin(specialties, eq(activistSpecialties.specialtyId, specialties.id)).leftJoin(activistSpecialtyDetails, and(eq(activistSpecialtyDetails.specialtyId, activistSpecialties.specialtyId), eq(activistSpecialtyDetails.activistId, activistSpecialties.activistId))).where(eq(activistSpecialties.activistId, person.id)),
    db.select().from(activistWritings).where(eq(activistWritings.activistId, person.id)).orderBy(desc(activistWritings.createdAt)),
    db.select().from(documents).where(eq(documents.applicationId, id)).orderBy(desc(documents.createdAt)),
    db.select({ event: statusHistory, actor: users.fullName }).from(statusHistory).innerJoin(users, eq(statusHistory.actorId, users.id)).where(eq(statusHistory.applicationId, id)).orderBy(desc(statusHistory.createdAt)),
    person.provinceId ? db.select().from(provinces).where(eq(provinces.id, person.provinceId)).limit(1) : Promise.resolve([]),
    person.countyId ? db.select().from(counties).where(eq(counties.id, person.countyId)).limit(1) : Promise.resolve([]),
    await can(user, "cases.assign_expert") && app.status === "pending" ? // الحاقیهٔ ۲.۳۰.۰ — فعالِ دارای نقش افزودهٔ «کارشناس بررسی» هم در فهرست ارجاع می‌آید.
    db.select({ id: users.id, fullName: users.fullName, provinceId: users.provinceId, countyId: users.countyId }).from(users).where(and(or(eq(users.role, "reviewer"), eq(users.staffRole, "reviewer")), eq(users.active, true))) : Promise.resolve([]),
    completeness(person, id),
    user.effectiveRole === "specialist" ? Promise.resolve([]) : db.select({ request: documentRequests, requester: users.fullName }).from(documentRequests).innerJoin(users, eq(documentRequests.requestedBy, users.id)).where(eq(documentRequests.applicationId, id)).orderBy(desc(documentRequests.createdAt)),
    db.select().from(activityRecords).where(eq(activityRecords.activistId, person.id)).orderBy(desc(activityRecords.createdAt)),
    db.select().from(educationalCourses).where(eq(educationalCourses.activistId, person.id)).orderBy(desc(educationalCourses.createdAt)),
    db.select().from(certificates).where(eq(certificates.activistId, person.id)).orderBy(desc(certificates.createdAt)),
    db.select({ id: activistOrganizations.id, organizationId: activistOrganizations.organizationId, organizationName: organizations.name, role: activistOrganizations.role, startDate: activistOrganizations.startDate, endDate: activistOrganizations.endDate }).from(activistOrganizations).innerJoin(organizations, eq(activistOrganizations.organizationId, organizations.id)).where(eq(activistOrganizations.activistId, person.id)).orderBy(desc(activistOrganizations.createdAt)),
    db.select().from(organizations).orderBy(organizations.name),
    person.activityProvinceId ? db.select({ name: activityProvince.name }).from(activityProvince).where(eq(activityProvince.id, person.activityProvinceId)).limit(1) : Promise.resolve([]),
    person.activityCountyId ? db.select({ name: activityCounty.name }).from(activityCounty).where(eq(activityCounty.id, person.activityCountyId)).limit(1) : Promise.resolve([]),
    db.select().from(educationRecords).where(eq(educationRecords.activistId, person.id)).orderBy(desc(educationRecords.createdAt)),
    db.select().from(workHistory).where(eq(workHistory.activistId, person.id)).orderBy(desc(workHistory.createdAt)),
    // مرحله هفتم: یادداشت‌های کارشناسی فقط برای کارکنان دارای دسترسی بانک پرونده‌ها.
    await can(user, "cases.view_all") ? db.select({ note: expertNotes, author: users.fullName }).from(expertNotes).innerJoin(users, eq(expertNotes.authorId, users.id)).where(eq(expertNotes.applicationId, id)).orderBy(desc(expertNotes.createdAt)) : Promise.resolve([]),
  ]);
  // الحاقیهٔ ۲.۲۳.۰ — پاسخ‌های فرم پویا؛ با نسخهٔ منتشرشده در لحظهٔ ثبت رندر می‌شود
  const dynAnswerRows = await db.select({ specialtyId: formAnswers.specialtyId, config: formDefinitions.publishedConfig, answers: formAnswers.answers }).from(formAnswers).innerJoin(formDefinitions, eq(formAnswers.definitionId, formDefinitions.id)).where(eq(formAnswers.applicationId, id));
  // الحاقیهٔ ۲.۲۵.۰ — پاسخ‌های فیلدهای سفارشی مراحل ثبت پرونده؛ به نسخهٔ فرمِ
  // لحظهٔ ثبت رندر می‌شود و با ویرایش/حذف بعدی مرحله دست‌نخورده می‌ماند.
  const caseStepAnswerRows = await db.select({ stepTitle: caseStepDefinitions.title, config: formDefinitions.publishedConfig, answers: formAnswers.answers })
    .from(formAnswers)
    .innerJoin(formDefinitions, eq(formAnswers.definitionId, formDefinitions.id))
    .innerJoin(caseStepDefinitions, eq(formDefinitions.entityId, caseStepDefinitions.id))
    .where(and(eq(formAnswers.applicationId, id), eq(formDefinitions.entityType, "case_step")));
  const evidenceDocs = docs.filter((doc) => doc.kind === "evidence");
  // مرحله ششم: نقشهٔ پیوندهای معکوس هر مدرک (چه موجودیت‌هایی به آن اشاره می‌کنند).
  const docLinkIndex = await listDocumentLinks(person.id);
  const openDocRequests = docRequests.filter((item) => item.request.status === "open");
  const canRespondDocs = (await can(user, "cases.edit")) && (person.userId === user.id || app.createdBy === user.id || isManager(user));
  const eligibleExperts = experts.filter((expert) => expert.provinceId === person.provinceId && (!expert.countyId || expert.countyId === person.countyId));
  const editable = ["draft", "completing", "needs_correction"].includes(app.status) && (await can(user, "cases.edit"));
  const assignedReviewer = user.effectiveRole === "reviewer" && app.assignedExpertId === user.id;
  const canReview = (await can(user, "cases.review")) && (isManager(user) || assignedReviewer);
  const canDecide = (await can(user, "cases.decide")) && (isManager(user) || assignedReviewer) && app.createdBy !== user.id;
    return <><div className="ws-breadcrumb"><Link href="/cases">پرونده‌ها</Link><span> / </span><b>جزئیات پرونده</b></div><div className="ws-page-head"><div><div className="ws-eyebrow"><span /> پرونده الکترونیکی</div><h1>{person.firstName} {person.lastName}</h1><p>شناسه پرونده: <span dir="ltr" className="case-id">{id.slice(0, 8)}</span> <span className="dot-divider">•</span> {sourceLabels[app.source]}</p></div><div className="head-actions"><Link href="/cases" className="secondary-button"><ArrowRight size={16} /> بازگشت</Link>{editable && <Link href={`/cases/${id}/edit`} className="secondary-button"><Pencil size={16} /> ویرایش اطلاعات</Link>}{/* الحاقیهٔ ۲.۲۷.۰ — خروجی اکسل کامل همین پرونده */}<a className="secondary-button" href={`/api/cases/${id}/export`}><Download size={16} /> خروجی اکسل</a><Link href={`/cases/${id}/dossier`} className="primary-button"><FileText size={16} /> رزومه رسمی</Link></div></div>
    {flash && <FlashNotice message={flash} />}
    {/* الحاقیهٔ ۲.۱۰.۴ — برای مدیر کل، پروندهٔ حذف‌شده برای بازبینی باز می‌شود */}
    {row.application.deletedAt && <div className="ws-notice">این پرونده از فهرست فعال حذف شده و برای بازبینی مدیر کل نمایش داده می‌شود؛ همهٔ کنش‌های کاری روی آن قفل هستند. از بانک پرونده‌ها می‌توانید آن را بازیابی یا حذف کلی کنید.</div>}
    {stepPlan && <CaseStepsBar steps={stepPlan.steps} caseId={id} completedCount={stepPlan.completedCount} totalCount={stepPlan.totalCount} variant="compact" />}
    <div className="case-detail-grid"><div className="case-detail-main">
      <section className="ws-panel case-identity"><div className="identity-top"><div className="identity-person">{person.photoDocumentId ? <img className="identity-photo" src={`/api/documents/${person.photoDocumentId}`} alt={`تصویر پرسنلی ${person.firstName} ${person.lastName}`} /> : <span><UserRound size={25} /></span>}<div><h2>{person.firstName} {person.lastName}</h2><p>{person.organization || "فعال قرآنی"}</p></div></div><StatusBadge status={app.status} /></div><div className="identity-meta"><span><MapPin size={16} />{province[0]?.name || "استان ثبت نشده"} {county[0] ? `، ${county[0].name}` : ""}</span><span><CalendarDays size={16} /> ثبت: {faDate(app.createdAt)}</span><span><ShieldCheck size={16} /> {sourceLabels[app.source]}</span></div>{editable && <div className="identity-photo-tools">{person.photoDocumentId ? <PhotoRemove caseId={id} /> : null}<PhotoUpload caseId={id} hasPhoto={Boolean(person.photoDocumentId)} /></div>}</section>
      <section className="ws-panel detail-section"><div className="detail-section-head"><div><span>اطلاعات فردی</span><h2>اطلاعات هویتی و تماس</h2></div><UserRound size={19} /></div><div className="detail-data-grid"><div><small>{detailLabels.father}</small><strong>{person.fatherName || "ثبت نشده"}</strong></div><div><small>{detailLabels.nationalId}</small><strong dir="ltr">{person.nationalIdLast4 ? `••••••${person.nationalIdLast4}` : "—"}</strong></div><div><small>{detailLabels.idCard}</small><strong dir="ltr">{person.idCardNumber || "ثبت نشده"}</strong></div><div><small>{detailLabels.idIssue}</small><strong>{person.idIssuePlace || "ثبت نشده"}</strong></div><div><small>{detailLabels.job}</small><strong>{person.job || "ثبت نشده"}</strong></div><div><small>{detailLabels.birth}</small><strong>{person.birthDate ? isoToJalali(person.birthDate).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]) : "ثبت نشده"}</strong></div><div><small>{detailLabels.gender}</small><strong>{person.gender === "male" ? "مرد" : person.gender === "female" ? "زن" : "ثبت نشده"}</strong></div><div><small>{detailLabels.phone}</small><strong>{person.phone || "ثبت نشده"}</strong></div><div><small>{detailLabels.email}</small><strong className="break-text">{person.email || "ثبت نشده"}</strong></div><div><small>{detailLabels.city}</small><strong>{person.city || "ثبت نشده"}</strong></div><div><small>{detailLabels.postal}</small><strong dir="ltr">{person.postalCode || "ثبت نشده"}</strong></div><div><small>{detailLabels.activityGeo}</small><strong>{activityProvinceRow[0] || activityCountyRow[0] ? `${activityProvinceRow[0]?.name || "—"} ${activityCountyRow[0] ? `، ${activityCountyRow[0].name}` : ""}` : person.activityPlace ? "—" : "ثبت نشده"}</strong></div><div><small>{detailLabels.activityPlace}</small><strong>{person.activityPlace || "ثبت نشده"}</strong></div><div className="detail-full"><small>{detailLabels.address}</small><strong>{person.address || "ثبت نشده"}</strong></div></div></section>
      <section className="ws-panel detail-section"><div className="detail-section-head"><div><span>حوزه فعالیت</span><h2>تخصص‌ها</h2></div><CheckCircle2 size={19} /></div><div className="specialty-tags">{specs.length ? specs.map((item) => <span key={item.specialtyId}>{item.title}</span>) : <p>تخصصی ثبت نشده است.</p>}</div>
        {specs.some((item) => formatSpecialtyDetail(item.code, item.detailValue, item.detailOptions, item.juzParts, detailMeta[item.code])) && <ul className="specialty-detail-list">{specs.filter((item) => formatSpecialtyDetail(item.code, item.detailValue, item.detailOptions, item.juzParts, detailMeta[item.code])).map((item) => <li key={item.specialtyId}><strong>{item.title}</strong><span>{formatSpecialtyDetail(item.code, item.detailValue, item.detailOptions, item.juzParts, detailMeta[item.code])}</span></li>)}</ul>}
        {/* الحاقیهٔ ۲.۲۳.۰ — پاسخ‌های فرم پویای هر تخصص؛ به نسخهٔ فرمِ ثبت‌شده رندر می‌شود */}
        {dynAnswerRows.map((row) => { const view = row.specialtyId && row.config ? <DynamicAnswersView config={row.config as FormConfig} answers={(row.answers || {}) as FormAnswers} /> : null; return view ? <div key={`dyn-${row.specialtyId}`} className="dyn-detail-block"><strong>{specs.find((item) => item.specialtyId === row.specialtyId)?.title || "فرم پویا"}</strong>{view}</div> : null; })}
        {person.notes && <div className="history-copy"><div><small>توضیحات تکمیلی</small><p>{person.notes}</p></div></div>}</section>
      {caseStepAnswerRows.length ? <section className="ws-panel detail-section"><div className="detail-section-head"><div><span>فیلدهای سفارشی مراحل</span><h2>پاسخ‌های مراحل ثبت پرونده</h2><p>پاسخ‌های فیلدهای سفارشی که مدیر برای مراحل ثبت پرونده تعریف کرده است؛ هر پاسخ به نسخهٔ فرمِ لحظهٔ ثبت وفادار می‌ماند.</p></div><FileText size={19} /></div>
        {caseStepAnswerRows.map((row, index) => row.config ? <div key={`cstep-${index}`} className="dyn-detail-block"><strong>{row.stepTitle}</strong><DynamicAnswersView config={row.config as FormConfig} answers={(row.answers || {}) as FormAnswers} /></div> : null)}
      </section> : null}
      <section className="ws-panel detail-section"><div className="detail-section-head"><div><span>آثار و تألیفات</span><h2>کتاب‌ها و مقاله‌ها</h2><p>آثار ثبت‌شده برای تخصص مؤلف؛ هر اثر با نام و موضوع.</p></div><FileText size={19} /></div>
        {writingRows.length ? <div className="writing-list">{writingRows.map((item) => <div className="writing-item" key={item.id}><span className={item.workType === "book" ? "writing-kind book" : "writing-kind article"}>{writingTypeLabels[item.workType]}</span><div><strong>{item.title}</strong>{item.topic && <small>موضوع: {item.topic}</small>}</div>{editable && <form action={deleteWritingAction}><input type="hidden" name="caseId" value={id} /><input type="hidden" name="recordId" value={item.id} /><button className="row-remove">حذف</button></form>}</div>)}</div> : <div className="inline-empty">اثری ثبت نشده است.</div>}
        {editable && <form action={addWritingAction} className="writing-add-form"><input type="hidden" name="caseId" value={id} /><div className="writing-add-grid"><label>نوع اثر<select name="workType" required><option value="book">کتاب</option><option value="article">مقاله</option></select></label><label>نام کتاب / مقاله<input name="title" required minLength={2} maxLength={180} placeholder="نام اثر" /></label><label>موضوع<input name="topic" maxLength={180} placeholder="اختیاری" /></label></div><button className="secondary-button">ثبت اثر</button></form>}
      </section>
      <EducationRecordsSection caseId={id} editable={editable} records={educationRows} availableDocuments={evidenceDocs.map((doc) => ({ id: doc.id, title: doc.title }))} />
      <WorkHistorySection caseId={id} editable={editable} records={workHistoryRows} availableDocuments={evidenceDocs.map((doc) => ({ id: doc.id, title: doc.title }))} />
      <ActivityRecordsSection caseId={id} editable={editable} records={activityRecordRows} />
      <EducationalCoursesSection caseId={id} editable={editable} courses={courseRows} availableCertificates={certificateRows.map((certificate) => ({ id: certificate.id, title: certificate.title }))} availableDocuments={evidenceDocs.map((doc) => ({ id: doc.id, title: doc.title }))} />
      <CertificatesSection caseId={id} editable={editable} certificates={certificateRows} availableDocuments={evidenceDocs.map((doc) => ({ id: doc.id, title: doc.title }))} />
      <OrganizationLinksSection caseId={id} editable={editable} links={organizationLinkRows} availableOrganizations={allOrganizations.map((org) => ({ id: org.id, name: org.name }))} />
      <section className="ws-panel detail-section"><div className="detail-section-head"><div><span>مستندات پرونده</span><h2>مدارک و فایل‌ها</h2><p>فایل‌ها فقط پس از کنترل دسترسی قابل دریافت هستند؛ هر مدرک می‌تواند هم‌زمان به سابقه تحصیلی، سابقه شغلی یا گواهینامه‌های پرونده متصل باشد.</p></div><FileText size={19} /></div>{evidenceDocs.length ? <div className="document-list">{evidenceDocs.map((doc) => <div key={doc.id}><span className="file-icon"><FileText size={18} /></span><div><strong>{doc.title}</strong><small>{doc.docType && doc.docType in documentTypeLabels ? `${documentTypeLabels[doc.docType as keyof typeof documentTypeLabels]} · ` : ""}{doc.docNumber ? `شماره ${doc.docNumber} · ` : ""}{doc.originalName} · {faNumber(Math.ceil(doc.size / 1024))} کیلوبایت</small>{(docLinkIndex.get(doc.id)?.length ?? 0) > 0 && <small className="document-links">پیوند با: {docLinkIndex.get(doc.id)!.map((entry) => `${documentLinkTargetLabels[entry.target]} (${entry.title})`).join(" · ")}</small>}</div><a href={`/api/documents/${doc.id}`}><Download size={16} /> دریافت</a></div>)}</div> : <div className="inline-empty">هنوز مدرکی بارگذاری نشده است.</div>}{editable && <DocumentUpload caseId={id} openRequests={openDocRequests.map(({ request }) => ({ id: request.id, title: request.title }))} />}</section>
      {docRequests.length > 0 && <section className="ws-panel detail-section"><div className="detail-section-head"><div><span>مدارک ناقص</span><h2>مدارک درخواستی</h2><p>کارشناس بررسی می‌تواند مدرک مشخصی را درخواست کند؛ بارگذاری یا ثبت توضیح هر دو پاسخ معتبر هستند.</p></div><FileQuestion size={19} /></div><div className="workflow-list">{docRequests.map(({ request, requester }) => <div className="workflow-item" key={request.id}><div className="workflow-item-head"><strong>{request.title}</strong><span className={"doc-request-status doc-request-" + request.status}>{documentRequestStatusLabels[request.status]}</span></div><small>{requester} · {faDate(request.createdAt, true)}</small>{request.note && <p>{request.note}</p>}{request.explanation && <div className="workflow-response"><small>توضیح ثبت‌شده</small><p>{request.explanation}</p></div>}{request.status === "open" && canRespondDocs && editable && <form action={explainDocumentRequestAction} className="workflow-form"><input type="hidden" name="caseId" value={id} /><input type="hidden" name="requestId" value={request.id} /><label>یا در صورت نبود مدرک، توضیح ثبت کنید<textarea name="explanation" minLength={5} maxLength={2000} rows={2} placeholder="دلیل در دسترس نبودن این مدرک را بنویسید" /></label><button className="secondary-button">ثبت توضیح</button></form>}</div>)}</div></section>}
      <WorkflowSections user={user} app={app} person={person} />
      <ExpertNotesSection user={user} appId={id} notes={expertNoteRows} />
      <section className="ws-panel detail-section"><div className="detail-section-head"><div><span>مسیر پرونده</span><h2>تاریخچه وضعیت</h2></div><CalendarDays size={19} /></div><div className="case-timeline">{history.map(({ event, actor }) => <div key={event.id}><span className="timeline-dot" /><div><strong>{event.fromStatus && event.fromStatus !== event.toStatus ? `${statusLabels[event.fromStatus]} ← ` : ""}{statusLabels[event.toStatus]}</strong><small>{actor} · {faDate(event.createdAt, true)}</small>{event.note && <p>{event.note}</p>}</div></div>)}</div></section>
    </div><aside className="case-detail-side"><section className="ws-panel side-action-panel"><div className="detail-section-head"><div><span>گام بعدی</span><h2>وضعیت پرونده</h2></div></div><StatusBadge status={app.status} />{editable && <><p className="side-description">برای ارسال پرونده، موارد زیر باید تکمیل باشند:</p>{missing.length ? <ul className="missing-list">{missing.map((item) => <li key={item}>{item}</li>)}</ul> : <p className="ready-message"><CheckCircle2 size={16} /> پرونده آماده ارسال است.</p>}<form action={prepareCaseAction}><input type="hidden" name="caseId" value={id} /><button className="primary-button full-button"><CheckCircle2 size={16} /> {readinessLabel}</button></form></>}{app.status === "ready" && (await can(user, "cases.submit")) && <><p className="ready-message"><CheckCircle2 size={16} /> اطلاعات کنترل شده و پرونده آماده ارسال است.</p><form action={submitCaseAction}><input type="hidden" name="caseId" value={id} /><ConfirmButton className="primary-button full-button" name="submit" value="yes" confirmText="پرونده برای بررسی ارسال شود؟"><Send size={16} /> {submitLabel}</ConfirmButton></form><form action={returnToCompletingAction} className="return-to-edit"><input type="hidden" name="caseId" value={id} /><button className="secondary-button full-button">بازگشت به تکمیل</button></form></>}{app.status === "pending" && <p className="side-description">پرونده ارسال شده و در انتظار بررسی کارشناس و تصمیم مسئول مجاز است.</p>}{app.status === "specialist_review" && <p className="side-description">پرونده برای بررسی تخصصی ارجاع شده و پس از ثبت نظر به کارتابل بررسی بازمی‌گردد.</p>}{app.status === "approved" && <p className="side-description">پرونده توسط مسئول مجاز تأیید شده است. درخواست اصلاح با حفظ نسخه قبلی امکان‌پذیر است.</p>}{app.status === "rejected" && <p className="side-description">نتیجه و دلیل در تاریخچه پرونده ثبت شده و متقاضی می‌تواند اعتراض ثبت کند.</p>}</section>
      <WorkflowSide user={user} app={app} person={person} />
      {app.status === "pending" && (await can(user, "cases.assign_expert")) && <section className="ws-panel side-action-panel"><div className="detail-section-head"><div><span>گردش کار</span><h2>ارجاع به کارشناس</h2></div></div>{eligibleExperts.length ? <form action={assignExpertAction} className="side-form"><input type="hidden" name="caseId" value={id} /><select name="expertId" defaultValue={app.assignedExpertId || ""} required><option value="">انتخاب کارشناس</option>{eligibleExperts.map((expert) => <option key={expert.id} value={expert.id}>{expert.fullName}</option>)}</select><button className="secondary-button full-button">ثبت ارجاع <ArrowLeft size={15} /></button></form> : <p className="side-description">کارشناس فعالی در محدوده این پرونده ثبت نشده است.</p>}</section>}
      {app.status === "pending" && canReview && <section className="ws-panel side-action-panel"><div className="detail-section-head"><div><span>بررسی پرونده</span><h2>ثبت نتیجه بررسی</h2></div></div><form action={decisionAction} className="side-form"><input type="hidden" name="caseId" value={id} /><label>توضیح یا دلیل تصمیم<textarea name="note" maxLength={2000} rows={4} placeholder="برای نقص یا رد، دلیل را بنویسید" /></label><label>مدارک موردنیاز (اختیاری، هر مورد در یک خط؛ فقط برای درخواست اصلاح)<textarea name="missingDocuments" maxLength={2000} rows={3} placeholder={"مثلاً:\nتصویر کارت ملی\nگواهی دوره تجوید"} /></label><button className="secondary-button full-button" name="decision" value="correction">درخواست اصلاح</button>{canDecide ? <><ConfirmButton className="primary-button full-button" name="decision" value="approve" confirmText="پرونده به صورت نهایی تأیید شود؟">تأیید نهایی</ConfirmButton><ConfirmButton className="danger-button full-button" name="decision" value="reject" confirmText="پرونده با دلیل ثبت‌شده رد شود؟">رد پرونده</ConfirmButton></> : (await can(user, "cases.decide")) && <p className="side-description">ثبت‌کننده پرونده نمی‌تواند تصمیم نهایی همین پرونده را ثبت کند.</p>}</form></section>}
    </aside></div>
  </>;
}
