#!/bin/sh
# Regenerates every icon PNG from the art in src/art. Needs node, rsvg-convert and python3 with Pillow.
set -e
cd "$(dirname "$0")/.."
TMP=$(mktemp -d)
npx esbuild tools/make-icons.ts --bundle --platform=node --format=esm --outfile="$TMP/make-icons.mjs" --log-level=warning
node "$TMP/make-icons.mjs" "$TMP"
for s in 180 192 512; do rsvg-convert -w $s -h $s "$TMP/icon.svg" -o "static/icon-$s.png"; done
rsvg-convert -w 512 -h 512 "$TMP/icon-maskable.svg" -o static/icon-512-maskable.png
rsvg-convert -w 1024 -h 1024 "$TMP/icon.svg" -o "$TMP/icon-1024.png"
mkdir -p ../ios/JungleBox/Assets.xcassets/AppIcon.appiconset
# The App Store rejects icons with an alpha channel, so flatten to RGB.
python3 -c "
from PIL import Image
import sys
im = Image.open('$TMP/icon-1024.png').convert('RGB')
im.save('../ios/JungleBox/Assets.xcassets/AppIcon.appiconset/icon-1024.png', optimize=True)
"
# Android: the old square icon at each density, and the adaptive icon's foreground.
RES=../android/app/src/main/res
for pair in mdpi:48 hdpi:72 xhdpi:96 xxhdpi:144 xxxhdpi:192; do
  d=${pair%%:*}; s=${pair##*:}
  mkdir -p "$RES/mipmap-$d"
  rsvg-convert -w $s -h $s "$TMP/icon.svg" -o "$RES/mipmap-$d/ic_launcher.png"
done
rsvg-convert -w 432 -h 432 "$TMP/icon-foreground.svg" -o "$RES/mipmap-xxxhdpi/ic_launcher_foreground.png"
rm -rf "$TMP"
echo "icons written"
