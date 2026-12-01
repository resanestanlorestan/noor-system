// الحاقیهٔ ۲.۳۰.۰ — اجرای Idempotent مایگریشن 0034 (ستون staff_role برای حساب
// واحد با چند نقش) روی پایگاه دادهٔ هاست. از ریشهٔ noor-system اجرا می‌شود:
// DATABASE_URL از .env خوانده و درایور pg از node_modules traced ران‌تایم
// استقلال بارگذاری می‌شود. خروجی JSON برای گیت استقرار.
const fs = require("fs");
const path = require("path");
let url = process.env.DATABASE_URL || "";
try {
  const env = fs.readFileSync(path.join(__dirname, ".env"), "utf8");
  const m = env.match(/^DATABASE_URL=(.*)$/m);
  if (m) url = m[1].trim().replace(/^["']|["']$/g, "");
} catch (error) { /* .env نبودن = تکیه بر متغیر محیطی */ }
if (!/^postgres(ql)?:\/\//i.test(url || "")) { console.error(JSON.stringify({ ok: false, error: "DATABASE_URL_INVALID" })); process.exit(2); }
let Client;
try { Client = require(path.join(__dirname, ".next/standalone/node_modules/pg")).Client; }
catch { Client = require("pg").Client; }
(async () => {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const sql = fs.readFileSync(path.join(__dirname, "drizzle", "0034-user-staff-role.sql"), "utf8");
    const statements = sql.split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean);
    for (const statement of statements) await client.query(statement);
    const check = await client.query("select (select count(*) from information_schema.columns where table_name='app_users' and column_name='staff_role') as col, (select count(*) from pg_indexes where tablename='app_users' and indexname='app_users_staff_role_idx') as idx, (select count(*) from app_users where staff_role is not null) as hybrids");
    const row = check.rows[0];
    // ستون باید موجود باشد؛ تعداد حساب‌های دوم‌نقشی گیت نیست (صفر = وضعیت آغازین عادی).
    const ok = Number(row.col) === 1 && Number(row.idx) === 1;
    console.log(JSON.stringify({ ok: Boolean(ok), col: Number(row.col), idx: Number(row.idx), hybrids: Number(row.hybrids) }));
    if (!ok) process.exitCode = 1;
  } catch (error) {
    console.error(JSON.stringify({ ok: false, error: String(error.message || error).slice(0, 200) }));
    process.exitCode = 1;
  } finally {
    await client.end();
  }
})().catch((error) => { console.error(JSON.stringify({ ok: false, error: String(error.message || error).slice(0, 200) })); process.exit(1); });
