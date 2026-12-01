#!/usr/bin/env bash
# استقرار الحاقیهٔ ۲.۲۸.۲ روی تولید — یک‌دستوری پس از ارائهٔ اعتبارنامهٔ cPanel.




set -euo pipefail
cd /home/z/my-project
if [ ! -f scripts/.cp-creds ]; then
  echo "BLOQUED: scripts/.cp-creds نیست؛ سه سطر CP_HOST=…/CP_USER=…/CP_PASS=… را بسازید و دوباره اجرا کنید." >&2
  exit 2
fi
echo "== گام ۱: نقشهٔ md5 فایل‌های واقعی هاست =="
python3 scripts/deploy-2210/md5-host-2320.py
echo "== گام ۲: ساخت پچ md5-محور (فقط تفاوت‌ها) =="
python3 scripts/deploy-2210/build-patch-2320.py
echo "== گام ۳: آپلود قطعه‌ای + اکسترکت + ری‌استارت + سلامت 2.28.2 =="
python3 scripts/deploy-2210/fileman-patch-2320.py
echo "DEPLOY_2320_DONE"
