#!/usr/bin/env sh
# 墨炉 POSIX 启动器（macOS / Linux）
# 用法：sh scripts/start.sh        正常启动并打开浏览器
#       sh scripts/start.sh --no-open  只启动服务
#       sh scripts/start.sh --stop     停止由启动器拉起的服务
set -eu
cd "$(dirname "$0")/.."

if ! command -v node >/dev/null 2>&1; then
  echo "需要 Node.js 24 或更高版本：https://nodejs.org/"
  exit 1
fi

NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]")
if [ "$NODE_MAJOR" -lt 24 ]; then
  echo "当前 Node.js $(node -v)，需要 24 或更高版本。"
  exit 1
fi

exec node scripts/desktop.mjs "$@"
