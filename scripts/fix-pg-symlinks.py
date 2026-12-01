#!/usr/bin/env python3
# بازسازی symlinkهای کتابخانهٔ @embedded-postgres/linux-x64 از pg-symlinks.json —
# نصب مجدد node_modules آن‌ها را می‌ریزد و embedded-postgres بدونشان استارت نمی‌خورد.
import json, os
PKG = "/home/z/my-project/node_modules/@embedded-postgres/linux-x64"
manifest = os.path.join(PKG, "native", "pg-symlinks.json")
data = json.load(open(manifest))
made = 0
for entry in data:
    link = os.path.join(PKG, entry["target"])
    if os.path.lexists(link):
        continue
    rel = os.path.relpath(entry["source"], os.path.dirname(entry["target"]))
    os.symlink(rel, link)
    made += 1
print(f"symlinks made: {made} of {len(data)}")
