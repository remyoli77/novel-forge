#!/bin/sh
# 在 macOS 上生成 .dmg。Windows 构建机无法运行 hdiutil。
set -eu
cd "$(dirname "$0")/.."
VERSION="$(node -p "require('./package.json').version")"
ZIP="dist/墨炉-macOS-v${VERSION}.zip"
[ -f "$ZIP" ] || node scripts/package-macos.mjs
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/src" "$TMP/dmg"
ditto -x -k "$ZIP" "$TMP/src"
cp -R "$TMP/src/墨炉.app" "$TMP/dmg/"
ln -s /Applications "$TMP/dmg/Applications"
hdiutil create -volname "墨炉" -srcfolder "$TMP/dmg" -ov -format UDZO "dist/墨炉-macOS-v${VERSION}.dmg"
echo "已生成 dist/墨炉-macOS-v${VERSION}.dmg"
