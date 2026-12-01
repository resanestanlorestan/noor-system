// بررسی ردیف‌های formDefinitions در دیتابیس آزمون (psql در بستهٔ embedded نیست)
const { Client } = require("pg");
(async () => {
  const c = new Client({ connectionString: "postgresql://noor:noor_dev_2026@127.0.0.1:5432/noor_feature" });
  await c.connect();
  const { rows } = await c.query(
    `select id, entity_type, entity_id, status, version,
       case when draft_config is null then 'NULL' else substring(draft_config::text, 1, 140) end as draft,
       case when published_config is null then 'NULL' else substring(published_config::text, 1, 140) end as published
     from form_definitions order by id limit 10`);
  for (const r of rows) console.log(JSON.stringify(r));
  await c.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
