#!/bin/sh
# Builds the web game and copies it into the iOS project, where Xcode bundles
# it into the app. Run this before `xcodegen generate` or after changing web/.
set -e
cd "$(dirname "$0")/../web"
npm ci --no-audit --no-fund
npm run build
rm -rf ../ios/JungleBox/web
cp -R dist ../ios/JungleBox/web
echo "web bundle copied to ios/JungleBox/web"
