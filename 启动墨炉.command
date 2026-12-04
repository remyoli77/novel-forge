#!/bin/sh
# macOS 双击启动：首次使用前在终端执行 chmod +x 启动墨炉.command
cd "$(dirname "$0")"
exec sh scripts/start.sh
