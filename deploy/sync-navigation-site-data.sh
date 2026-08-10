#!/usr/bin/env bash
set -euo pipefail

target="/www/wwwroot/ikumep-site-data"
temporary="${target}/current.json.tmp"
mkdir -p "$target"
curl -kfsS --connect-timeout 5 --max-time 30 \
  --resolve navigation-origin.internal:443:154.91.16.130 \
  "https://navigation-origin.internal/navigation-api/v1/static-site/current.json" \
  -o "$temporary"
jq -e '.categories and .profiles and .popup' "$temporary" >/dev/null
mv "$temporary" "${target}/current.json"
