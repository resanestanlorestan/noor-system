// استاب تشخیصی پیامک ۲.۳۰.۱ — وضعیت پنل پیامکی، قالب کد تأیید و آخرین
// ردیف‌های صندوق خروجی را می‌خواند؛ هیچ رازی چاپ نمی‌شود. از ریشهٔ
// noor-system اجرا می‌شود (با node کشف‌شده از /proc توسط استاب PHP).
const fs = require("fs");
const path = require("path");
let url = process.env.DATABASE_URL || "";
try {
  const env = fs.readFileSync(path.join(__dirname, ".env"), "utf8");
  const m = env.match(/^DATABASE_URL=(.*)$/m);
  if (m) url = m[1].trim().replace(/^["']|["']$/g, "");
} catch (error) { /* تکیه بر متغیر محیطی */ }
if (!/^postgres(ql)?:\/\//i.test(url || "")) { console.error(JSON.stringify({ ok: false, error: "DATABASE_URL_INVALID" })); process.exit(2); }
let Client;
try { Client = require(path.join(__dirname, ".next/standalone/node_modules/pg")).Client; }
catch { Client = require("pg").Client; }
const mask = (v) => (v && v.length > 7 ? v.slice(0, 4) + "***" + v.slice(-3) : v);
(async () => {
  const client = new Client({ connectionString: url });
  await client.connect();
  const out = { ok: true };
  try {
    const s = await client.query("select enabled, provider, username, sender, (secret_cipher is not null and length(secret_cipher) > 0) as has_secret, updated_at from sms_settings where id = 'default'");
    const row = s.rows[0] || null;
    out.sms_settings = row ? { enabled: row.enabled, provider: row.provider || "(empty)", username: row.username || "-", sender: row.sender || "-", has_secret: Boolean(row.has_secret), updated_at: row.updated_at } : "(no row)";
    const t = await client.query("select key, enabled, updated_at from sms_templates where key in ('mobile_verification','password_reset_sms')");
    out.sms_templates = t.rows.map((r) => ({ key: r.key, enabled: r.enabled, updated_at: r.updated_at }));
    if (!t.rows.length) out.sms_templates = "(no mobile_verification template)";
    const ob = await client.query("select created_at, left(recipient,4)||'***'||right(recipient,3) as to, status, left(coalesce(error,''),150) as err, coalesce(category,'-') as cat, coalesce(template_key,'-') as tpl from message_outbox where channel = 'sms' order by created_at desc limit 14");
    out.outbox_last_sms = ob.rows;
    const cnt = await client.query("select status, count(*)::int as n from message_outbox where channel = 'sms' and created_at > now() - interval '48 hours' group by status");
    out.outbox_48h_counts = cnt.rows;
    const pend = await client.query("select count(*)::int as n, max(created_at) as latest from message_outbox where channel = 'sms' and status = 'queued'");
    out.queued_now = pend.rows[0];
  } catch (error) {
    out.ok = false;
    out.error = String(error.message || error).slice(0, 200);
  } finally {
    try { await client.end(); } catch { /* بسته‌شدن بهترین‌تلاشی */ }
  }
  // کلیدهای مرتبط با پیامک در .env — فقط نام‌ها و پر بودن مقدار
  try {
    const env = fs.readFileSync(path.join(__dirname, ".env"), "utf8");
    out.env_sms_keys = env.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => l.split("=")[0]).filter((k) => /^(PAYAMAK_PANEL|KAVENEGAR|SMTP_|APP_ENCRYPTION)/.test(k));
  } catch { out.env_sms_keys = "env unreadable"; }
  console.log(JSON.stringify(out));
})().catch((error) => { console.error(JSON.stringify({ ok: false, error: String(error.message || error).slice(0, 200) })); process.exit(1); });
