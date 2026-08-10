#!/usr/bin/env bash
set -euo pipefail

db=/root/navigation-release/data/db.json
backup=/root/navigation-release/data/db.json.before-ikumep-resource-migration-20260807.bak
cp -a "$db" "$backup"

before=$(grep -o 'https://5k.ag/dahang/api/v1/assets/' "$db" | wc -l || true)
sed -i 's#https://5k.ag/dahang/api/v1/assets/#https://ikumep.cn/dhang/api/v1/assets/#g' "$db"
node -e 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))' "$db"
after=$(grep -o 'https://5k.ag/dahang/api/v1/assets/' "$db" | wc -l || true)
current=$(grep -o 'https://ikumep.cn/dhang/api/v1/assets/' "$db" | wc -l || true)

printf 'before=%s after=%s current=%s backup=%s\n' "$before" "$after" "$current" "$backup"
