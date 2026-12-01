"""بررسی ردیف‌های formDefinitions در دیتابیس آزمون."""
import subprocess

sql = """select id, entity_type, entity_id, status, version,
  case when draft_config is null then 'NULL'
       else substring(draft_config::text, 1, 120) end as draft,
  case when published_config is null then 'NULL'
       else substring(published_config::text, 1, 120) end as published
from form_definitions order by id limit 10;"""
out = subprocess.run(
    ["/home/z/my-project/node_modules/@embedded-postgres/linux-x64/native/bin/psql",
     "postgresql://noor:noor_dev_2026@127.0.0.1:5432/noor_feature", "-c", sql],
    capture_output=True, text=True, timeout=30)
print(out.stdout)
print(out.stderr[:500])
