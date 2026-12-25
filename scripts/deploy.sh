#!/usr/bin/env bash
# 一键部署晚安故事屋代码到远程 Docker 服务器
# 仅同步源码并重建容器，绝不覆盖服务器 data/ 中的持久化数据库与密钥。
# 用法：在根目录创建 .env.deploy（或通过环境变量传入 DEPLOY_HOST / SITE_URL），然后执行 npm run deploy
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
DEPLOY_DIR="${DEPLOY_DIR:-/opt/goodnight-story-box}"
SITE_URL="${SITE_URL:-}"
CONTAINER="${CONTAINER:-goodnight-story-box}"

if [[ -z "$DEPLOY_HOST" || -z "$SITE_URL" ]]; then
  echo "请先配置 DEPLOY_HOST 和 SITE_URL（可写入 .env.deploy 或通过环境变量传入），例如：" >&2
  echo "  DEPLOY_HOST=root@your-server-ip SITE_URL=https://story.example.com npm run deploy" >&2
  exit 1
fi

echo "==> [1/4] 同步源码到 ${DEPLOY_HOST}:${DEPLOY_DIR}（保护线上 data/ 不被覆盖）"
ssh "$DEPLOY_HOST" "mkdir -p '$DEPLOY_DIR/data'"
rsync -az --delete \
  --exclude '/data' \
  --exclude '/backups' \
  --exclude '/dist' \
  --exclude '/node_modules' \
  --exclude '/my_voice' \
  --exclude '/colab' \
  --exclude '/.git' \
  --exclude '/.env' \
  --exclude '/.env.*' \
  --exclude '/Goodnight.html' \
  --exclude '.DS_Store' \
  ./ "$DEPLOY_HOST:$DEPLOY_DIR/"

echo "==> [2/4] 构建镜像并重启容器 ${CONTAINER}"
ssh "$DEPLOY_HOST" "cd '$DEPLOY_DIR' && docker compose up -d --build --remove-orphans"

echo "==> [3/4] 等待容器健康检查通过"
for i in $(seq 1 30); do
  STATUS="$(ssh "$DEPLOY_HOST" "docker inspect --format '{{.State.Health.Status}}' '$CONTAINER' 2>/dev/null || echo starting")"
  if [[ "$STATUS" == "healthy" ]]; then
    echo "容器状态：healthy"
    break
  fi
  if [[ "$i" == "30" ]]; then
    echo "错误：容器未在预期时间内就绪（当前状态：${STATUS}），最近日志：" >&2
    ssh "$DEPLOY_HOST" "docker logs --tail 40 '$CONTAINER'" >&2
    exit 1
  fi
  sleep 2
done

echo "==> [4/4] 线上冒烟检查 ${SITE_URL}"
if curl -fsSI --max-time 15 "$SITE_URL/" >/dev/null && \
   curl -fsS --max-time 15 "$SITE_URL/api/session" | grep -q '"setup"'; then
  echo "部署完成：${SITE_URL}/ （管理后台：${SITE_URL}/admin）"
else
  echo "警告：容器已启动，但 ${SITE_URL} 冒烟检查未通过，请检查服务器 Nginx 与证书状态。" >&2
  exit 1
fi
