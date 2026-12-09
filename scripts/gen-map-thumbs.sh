#!/usr/bin/env bash
# v0.38: build 160x90 map thumbnails from the generated battle backgrounds.
# The world map shows each POI as a rectangular image tile; the full 2048x820
# PNGs are far too heavy to draw 60 at once, the JPEG tiles total ~120 KB.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
src="$root/client/assets/battle-bg"
out="$root/client/assets/map-thumbs"

if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "ffmpeg is required" >&2
  exit 1
fi

mkdir -p "$out"
count=0
for file in "$src"/*.png; do
  [ -e "$file" ] || continue
  id="$(basename "$file" .png)"
  ffmpeg -loglevel error -y -i "$file" \
    -vf "scale=160:90:force_original_aspect_ratio=increase,crop=160:90" \
    -q:v 4 "$out/$id.jpg"
  count=$((count + 1))
done
echo "map thumbs: $count files in client/assets/map-thumbs"
