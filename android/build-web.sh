#!/bin/sh
# Builds the web game and copies it into the Android project, where Gradle
# packs it into the app. Run this before building.
set -e
cd "$(dirname "$0")/../web"
npm ci --no-audit --no-fund
npm run build
rm -rf ../android/app/src/main/assets/play
mkdir -p ../android/app/src/main/assets
cp -R dist/play ../android/app/src/main/assets/play
echo "web bundle copied to android/app/src/main/assets/play"
