#!/usr/bin/env bash
set -euo pipefail

release="$1"
archive="/root/navigation-api-${release}.tgz"
source_dir="/root/navigation-api-${release}"
env_file="/root/navigation-api-${release}.env"
image="5k-navigation-api:${release}"
canary="navigation-api-canary-${release}"
backup="5k-navigation-api-backup-${release}"

mkdir -p "$source_dir"
tar -xzf "$archive" -C "$source_dir"
docker build -t "$image" "$source_dir"
docker inspect 5k-navigation-api | jq -r '.[0].Config.Env[]' > "$env_file"

docker run -d --name "$canary" --env-file "$env_file" -e PORT=4021 \
  -p 127.0.0.1:4021:4021 -v /root/navigation-release/data:/app/data "$image" >/dev/null
sleep 3
test "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4021/api/v1/site)" = 200
docker rm -f "$canary" >/dev/null

docker stop 5k-navigation-api >/dev/null
docker rename 5k-navigation-api "$backup"
docker run -d --name 5k-navigation-api --restart unless-stopped --env-file "$env_file" \
  -p 127.0.0.1:4020:4020 -v /root/navigation-release/data:/app/data "$image" >/dev/null
sleep 3
if [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4020/api/v1/site)" != 200 ]; then
  docker rm -f 5k-navigation-api >/dev/null || true
  docker rename "$backup" 5k-navigation-api
  docker start 5k-navigation-api >/dev/null
  echo "Health check failed; previous API restored" >&2
  exit 1
fi

echo "DEPLOYED:${release}"
