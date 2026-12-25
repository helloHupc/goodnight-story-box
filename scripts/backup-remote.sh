#!/usr/bin/env bash
# 从线上容器安全热备份 SQLite 数据库到本地 backups/ 目录（使用 SQLite 在线备份 API，不中断服务）。
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

if [[ -f ".env.deploy" ]]; then
  set -a
  # shellcheck disable=SC1091
  source ".env.deploy"
  set +a
fi

DEPLOY_HOST="${DEPLOY_HOST:-}"
CONTAINER="${CONTAINER:-goodnight-story-box}"
if [[ -z "$DEPLOY_HOST" ]]; then
  echo "请先配置 DEPLOY_HOST（可写入 .env.deploy 或通过环境变量传入），例如：" >&2
  echo "  DEPLOY_HOST=root@your-server-ip npm run backup-remote" >&2
  exit 1
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="backups/remote-library-${STAMP}.sqlite"

mkdir -p backups
chmod 700 backups

echo "==> 正在从线上容器 ${CONTAINER} 热备份数据库…"
ssh "$DEPLOY_HOST" "docker exec '$CONTAINER' node -e \"import { backup } from 'node:sqlite'; import { openLibrary } from './server/library.mjs'; const db = openLibrary(); await backup(db, '/tmp/backup.sqlite'); db.close();\""
ssh "$DEPLOY_HOST" "docker cp '$CONTAINER':/tmp/backup.sqlite - | tar -xOf - backup.sqlite" > "$OUT"
ssh "$DEPLOY_HOST" "docker exec '$CONTAINER' rm -f /tmp/backup.sqlite"
chmod 600 "$OUT"

echo "线上数据库已备份到：$(pwd)/$OUT ($(du -h "$OUT" | awk '{print $1}'))"
