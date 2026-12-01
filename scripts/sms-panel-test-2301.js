// آزمون کنترل‌شدهٔ متن پیامک روی پنل پیامک‌پنل — از روی هاست اجرا می‌شود تا
// عامل رد RetStatus=35 (InvalidData) دقیقاً شناسایی شود: علامت @ یا خط دوم یا
// کاراکتر #. شمارهٔ مقصد: همان شمارهٔ آخرین پیامک صندوق (شمارهٔ مدیر).
// هیچ رازی چاپ نمی‌شود؛ فقط کد پاسخ پنل برای هر واریانت.
const fs = require("fs");
const path = require("path");
let url = "";
try {
  const env = fs.readFileSync(path.join(__dirname, ".env"), "utf8");
  const m = env.match(/^DATABASE_URL=(.*)$/m);
  if (m) url = m[1].trim().replace(/^["']|["']$/g, "");
} catch (e) { /* بلاک متغیر محیطی */ }
let Client;
try { Client = require(path.join(__dirname, ".next/standalone/node_modules/pg")).Client; }
catch { Client = require("pg").Client; }
// کلید پنل: رمز دیتابیس با APP_ENCRYPTION_KEY باز می‌شود؛ اگر نبود از .env
function envVal(name) {
  try {
    const env = fs.readFileSync(path.join(__dirname, ".env"), "utf8");
    const m = env.match(new RegExp("^" + name + "=(.*)$", "m"));
    return m ? m[1].trim().replace(/^["']|["']$/g, "") : "";
  } catch { return process.env[name] || ""; }
}
const KEY = envVal("APP_ENCRYPTION_KEY");
async function decrypt(cipher) {
  // همان src/lib/local-secrets.ts: masterKey=hex→32B، encryptionKey=HMAC(masterKey,"sms-panel-secret")،
  // چیدمان base64url = iv(12) + authTag(16) + encrypted
  const crypto = require("crypto");
  const master = Buffer.from(KEY, "hex");
  const enc = crypto.createHmac("sha256", master).update("sms-panel-secret").digest();
  const raw = Buffer.from(cipher, "base64url");
  const d = crypto.createDecipheriv("aes-256-gcm", enc, raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
}
(async () => {
  const client = new Client({ connectionString: url });
  await client.connect();
  const st = await client.query("select username, sender, secret_cipher from sms_settings where id='default'");
  const to = (await client.query("select recipient from message_outbox where channel='sms' order by created_at desc limit 1")).rows[0].recipient;
  await client.end();
  let secret = "";
  try { secret = await decrypt(st.rows[0].secret_cipher); } catch (e) { secret = envVal("PAYAMAK_PANEL_API_KEY"); }
  const username = st.rows[0].username || envVal("PAYAMAK_PANEL_USERNAME");
  const sender = st.rows[0].sender || envVal("PAYAMAK_PANEL_SENDER");
  const send = async (text) => {
    const r = await fetch("https://rest.payamak-panel.com/api/SendSMS/SendSMS", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password: secret, to, from: sender, text, isFlash: false }),
      signal: AbortSignal.timeout(15000),
    });
    const j = await r.json().catch(() => null);
    return { http: r.status, ret: j?.RetStatus, str: j?.StrRetStatus, value: String(j?.Value ?? "") };
  };
  const base = "کد تأیید شما در سامانه جامع فعالان قرآنی: ۴۸۲۹۱۰";
  const variants = [
    ["A_base_persian_only", base],
    ["B_webotp_at_hash", base + "\n@pouyafarhadi.ir #123456"],
    ["C_second_line_no_at", base + "\npouyafarhadi.ir #123456"],
    ["D_second_line_at_no_hash", base + "\n@pouyafarhadi.ir 123456"],
    ["E_at_first_char", base + "\n@ 123456"],
  ];
  const out = { to: to.slice(0, 4) + "***" + to.slice(-3), results: [] };
  for (const [name, text] of variants) {
    try { out.results.push([name, await send(text)]); }
    catch (e) { out.results.push([name, { error: String(e.message || e).slice(0, 100) }]); }
    await new Promise((r) => setTimeout(r, 1200));
  }
  console.log(JSON.stringify(out));
})().catch((e) => { console.error(JSON.stringify({ ok: false, error: String(e.message || e).slice(0, 200) })); process.exit(1); });
